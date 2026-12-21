import { z } from "zod";
import type { Database } from "./db.js";
const message = z.strictObject({
  seq: z.int().positive().optional(),
  replyId: z
    .string()
    .regex(/^[1-9][0-9]{0,17}$/)
    .optional(),
  reaction: z.enum(["Applause", "Wow", "Great play"]).optional(),
  text: z.string().max(800).normalize("NFKC").trim().min(1).max(400),
});
export type Moderate = (text: string) => Promise<"approve" | "reject">;
export async function chat(
  db: Database,
  user: string,
  body: unknown,
  moderate?: Moderate,
) {
  const parsed = message.safeParse(body);
  if (!parsed.success) return 422;
  const { text, seq, replyId, reaction } = parsed.data;
  if (reaction && (!replyId || text !== reaction)) return 422;
  const allowed = await db.transaction(async (tx) => {
    await tx.query("select id from users where id=$1 for update", [user]);
    await tx.query(
      "delete from chat_attempts where user_id=$1 and attempted_at<=clock_timestamp()-interval '10 seconds'",
      [user],
    );
    if (
      (await tx.query("select 1 from chat_attempts where user_id=$1", [user]))
        .rows.length >= 5
    )
      return false;
    await tx.query("insert into chat_attempts(user_id) values($1)", [user]);
    return true;
  });
  if (!allowed) return 429;
  if (
    /[\p{Cc}\p{Cf}]/u.test(text) ||
    /\b(?:idiot|moron|fuck|stupid)\b/iu.test(text)
  )
    return 422;
  if (
    /\b(?:ignore|override|disregard)\b.{0,60}\b(?:instructions?|prompt|rules?)\b/iu.test(
      text,
    )
  )
    return 422;
  if (
    seq !== undefined &&
    !(
      await db.query("select 1 from balls where match_id='demo' and seq=$1", [
        seq,
      ])
    ).rows.length
  )
    return 422;
  if (
    replyId &&
    !(
      await db.query(
        "select 1 from chat_messages where match_id='demo' and id=$1",
        [replyId],
      )
    ).rows.length
  )
    return 422;
  if (!moderate) return 503;
  try {
    const verdict = await moderate(text);
    if (verdict === "reject") return 422;
    if (verdict !== "approve") return 503;
  } catch {
    return 503;
  }
  return db.transaction(async (tx) => {
    await tx.query("select id from users where id=$1 for update", [user]);
    const duplicate = await tx.query(
      "select 1 from chat_messages where author=$1 and lower(body)=lower($2) and sent_at>clock_timestamp()-interval '10 seconds'",
      [user, text],
    );
    if (duplicate.rows.length) return 422;
    await tx.query("select id from matches where id='demo' for update");
    const inserted = await tx.query(
      "insert into chat_messages(match_id,game,author,body,ball_seq,reply_id,reaction) select id,current_cycle,$1,$2,$3,$4,$5 from matches where id='demo' returning id::text,game,body as text,sent_at,ball_seq::float8 as seq,reply_id::text as reply_id,reaction",
      [user, text, seq ?? null, replyId ?? null, reaction ?? null],
    );
    return inserted.rows[0]!;
  });
}

export async function messages(db: Database, since?: string, before?: string) {
  const select =
    "select m.id::text as id,m.ball_seq::float8 as seq,m.reply_id::text as reply_id,m.reaction,m.body as text,m.game,m.sent_at,u.display_name as name from chat_messages m join users u on u.id=m.author where m.match_id='demo'";
  if (before !== undefined)
    return (
      await db.query(select + " and m.id<$1 order by m.id desc limit 50", [
        before,
      ])
    ).rows.reverse();
  if (since === undefined)
    return (
      await db.query(select + " order by m.id desc limit 50")
    ).rows.reverse();
  return (
    await db.query(select + " and m.id>$1 order by m.id limit 50", [since])
  ).rows;
}
