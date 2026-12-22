import { z } from "zod";
import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
  createHmac,
} from "node:crypto";
import type { Database } from "./db.js";
const endpoint = z
  .string()
  .max(2048)
  .regex(
    /^https:\/\/(?:fcm\.googleapis\.com\/(?:fcm|wp)\/send|updates\.push\.services\.mozilla\.com\/wpush\/v2|web\.push\.apple\.com)\/[a-zA-Z0-9_:-]{20,}$/,
  );
const subscription = z.strictObject({
  endpoint,
  expirationTime: z.number().nullable().optional(),
  keys: z.strictObject({
    auth: z.string().regex(/^[a-zA-Z0-9_-]{22}$/),
    p256dh: z.string().regex(/^B[a-zA-Z0-9_-]{86}$/),
  }),
});
type Subscription = z.infer<typeof subscription>;
export function pushConfig() {
  const key = process.env.PUSH_STORAGE_HEX,
    publicKey = process.env.VAPID_PUBLIC_KEY;
  if (!key && !publicKey) return null;
  if (
    !key ||
    !publicKey ||
    !/^B[a-zA-Z0-9_-]{86}$/.test(publicKey) ||
    !/^[a-f0-9]{64}$/i.test(key) ||
    key.toLowerCase() === process.env.JWT_SECRET_HEX?.toLowerCase()
  )
    throw Error("Invalid push configuration");
  return { key: Buffer.from(key, "hex"), publicKey };
}
function seal(key: Buffer, sub: Subscription, id: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(id));
  const data = Buffer.concat([
    cipher.update(JSON.stringify(sub)),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
function open(key: Buffer, encoded: string, id: string) {
  const data = Buffer.from(encoded, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(data.subarray(12, 28));
  return subscription.parse(
    JSON.parse(
      Buffer.concat([
        cipher.update(data.subarray(28)),
        cipher.final(),
      ]).toString(),
    ),
  );
}
export async function registerPush(
  db: Database,
  key: Buffer,
  owner: string,
  body: unknown,
  remove: boolean,
) {
  const parsed = subscription.safeParse(body);
  if (!parsed.success) return 422;
  const sub = parsed.data;
  const id = createHmac("sha256", key).update(sub.endpoint).digest("hex");
  if (remove) {
    await db.query("delete from push_subscriptions where id=$1 and owner=$2", [
      id,
      owner,
    ]);
    return 204;
  }
  if (sub.expirationTime != null && sub.expirationTime <= Date.now())
    return 422;
  return db.transaction(async (tx) => {
    await tx.query("select id from users where id=$1 for update", [owner]);
    const n = await tx.query(
      "select id from push_subscriptions where owner=$1 and id<>$2",
      [owner, id],
    );
    if (n.rows.length >= 4) return 429;
    const r = await tx.query(
      "insert into push_subscriptions(id,owner,sealed) values($1,$2,$3) on conflict(id) do update set sealed=excluded.sealed where push_subscriptions.owner=excluded.owner returning id",
      [id, owner, seal(key, sub, id)],
    );
    return r.rows.length ? 201 : 409;
  });
}
type Sender = (sub: Subscription, payload: string) => Promise<void>;
export async function sendOne(db: Database, key: Buffer, send: Sender) {
  await db.query(
    `delete from push_deliveries where (subscription,match_id,seq) in (select subscription,match_id,seq from push_deliveries where expires_at<=statement_timestamp() order by expires_at limit 256 for update skip locked)`,
  );
  await db.query(`insert into push_deliveries(subscription,match_id,seq,expires_at)
select s.id,b.match_id,b.seq,b.created_at+interval '1 minute' from balls b join push_subscriptions s on s.created_at<=b.created_at
where b.match_id='demo' and b.payload->>'value'='wicket' and b.created_at>statement_timestamp()-interval '1 minute' on conflict do nothing`);
  const claim =
    await db.query(`with next_job as (select subscription,match_id,seq from push_deliveries where claimed_at is null and attempts<2 and (retry_after is null or retry_after<=clock_timestamp()) and expires_at>clock_timestamp() order by expires_at limit 1 for update skip locked)
update push_deliveries d set claimed_at=clock_timestamp(),attempts=d.attempts+1 from next_job j,push_subscriptions s
where d.subscription=j.subscription and d.seq=j.seq and d.match_id=j.match_id and s.id=d.subscription
returning d.seq::float8 as seq,d.match_id,d.attempts,s.id,s.sealed`);
  if (!claim.rows.length) return false;
  const job = z
    .object({
      seq: z.int().positive(),
      match_id: z.literal("demo"),
      id: z.string(),
      sealed: z.string(),
      attempts: z.int().min(1).max(2),
    })
    .parse(claim.rows[0]);
  let status = "failed";
  try {
    const sub = open(key, job.sealed, job.id);
    if (sub.expirationTime != null && sub.expirationTime <= Date.now()) {
      await db.query(
        "delete from push_subscriptions where id=$1 and sealed=$2",
        [job.id, job.sealed],
      );
      return true;
    }
    await send(
      sub,
      JSON.stringify({ type: "wicket", seq: job.seq, matchId: "demo" }),
    );
    status = "sent";
  } catch (e) {
    // Retry an explicit temporary refusal once. A timeout may mean delivery
    // succeeded. Never repeat an ambiguous send or override Retry-After.
    if (
      job.attempts === 1 &&
      e &&
      typeof e === "object" &&
      "statusCode" in e &&
      e.statusCode === 503 &&
      !(
        "headers" in e &&
        e.headers &&
        typeof e.headers === "object" &&
        Object.keys(e.headers).some(
          (name) => name.toLowerCase() === "retry-after",
        )
      )
    ) {
      const queued = await db.query(
        "update push_deliveries set claimed_at=null,retry_after=clock_timestamp()+interval '10 seconds' where subscription=$1 and match_id='demo' and seq=$2 and expires_at>clock_timestamp()+interval '15 seconds' and exists(select 1 from push_subscriptions where id=$1 and sealed=$3) returning seq",
        [job.id, job.seq, job.sealed],
      );
      if (queued.rows.length) return true;
    }
    if (
      e &&
      typeof e === "object" &&
      "statusCode" in e &&
      (e.statusCode === 404 || e.statusCode === 410)
    )
      await db.query(
        "delete from push_subscriptions where id=$1 and sealed=$2",
        [job.id, job.sealed],
      );
  }
  await db.query(
    "update push_deliveries set status=$3 where subscription=$1 and match_id='demo' and seq=$2 and exists (select 1 from push_subscriptions where id=$1 and sealed=$4)",
    [job.id, job.seq, status, job.sealed],
  );
  return true;
}
