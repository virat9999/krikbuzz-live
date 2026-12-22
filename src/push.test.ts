import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { pushConfig, registerPush, sendOne } from "./push.js";
import { localDatabase } from "./database.js";
import { writeBall } from "./store.js";
import { generate } from "./cricket.js";
test("fixture push: endpoint restrictions, deduplication, revocation and expiration", async (t) => {
  const db = await localDatabase();
  t.after(() => db.close());
  const owner = (
    await db.query<{ id: string }>(
      "insert into users(email,display_name,password_hash) values ('fan@example.org','Fan','$argon2id$fixture') returning id",
    )
  ).rows[0]!.id;
  const key = randomBytes(32);
  const sub = {
    endpoint: "https://fcm.googleapis.com/fcm/send/" + "a".repeat(50),
    keys: { p256dh: "B" + "b".repeat(86), auth: "x".repeat(22) },
  };
  for (const url of [
    "https://localhost/private",
    "https://fcm.googleapis.com.evil.example/fcm/send/abc",
    sub.endpoint + "?key=something",
  ])
    assert.equal(
      await registerPush(db, key, owner, { ...sub, endpoint: url }, false),
      422,
    );
  for (let i = 0; i < 2; i++)
    assert.equal(await registerPush(db, key, owner, sub, false), 201);
  assert(
    !JSON.stringify(
      (await db.query("select * from push_subscriptions")).rows,
    ).includes(sub.endpoint),
  );
  let seed = 0;
  while (generate(seed, false).value !== "wicket") seed++;
  async function wicket(seq: number) {
    await db.query("update matches set seed=$1,next_due_at=now()", [seed]);
    await writeBall(db, seq);
  }
  await wicket(0);
  const sent: string[] = [];
  const sender = async (_: unknown, payload: string) => {
    sent.push(payload);
  };
  await Promise.all([sendOne(db, key, sender), sendOne(db, key, sender)]);
  assert.equal(sent.length, 1);
  assert.equal(JSON.parse(sent[0]!).seq, 1);
  await wicket(1);
  await registerPush(db, key, owner, sub, true);
  assert(!(await sendOne(db, key, sender)));
  await registerPush(db, key, owner, sub, false);
  await wicket(2);
  await sendOne(db, key, async () => {
    await registerPush(db, key, owner, sub, false);
    throw { statusCode: 410 };
  });
  assert.equal(
    (await db.query("select id from push_subscriptions")).rows.length,
    1,
  );
  await db.query("update balls set created_at=now()-interval '2 minutes'");
  await db.query(
    "update push_deliveries set expires_at=now()-interval '1 minute'",
  );
  assert.equal(await sendOne(db, key, sender), false);
  assert.equal(
    (await db.query("select seq from push_deliveries")).rows.length,
    0,
  );
  await wicket(3);
  const refused = async () => {
    throw { statusCode: 503 };
  };
  assert(await sendOne(db, key, refused));
  assert.equal(await sendOne(db, key, sender), false);
  await db.exec("update push_deliveries set retry_after=now()");
  assert(await sendOne(db, key, sender));
  assert.equal(sent.length, 2);
  assert.equal(await sendOne(db, key, sender), false);
  await wicket(4);
  await sendOne(db, key, refused);
  await db.exec("update push_deliveries set retry_after=now()");
  await sendOne(db, key, refused);
  await db.exec("update push_deliveries set retry_after=now()");
  assert.equal(await sendOne(db, key, sender), false);
  await wicket(5);
  await sendOne(db, key, async () => {
    throw { statusCode: 410 };
  });
  assert.equal(
    (await db.query("select * from push_subscriptions")).rows.length,
    0,
  );
});

test("push and JWT secrets must be different bytes", () => {
  const original = process.env;
  try {
    process.env = {
      ...original,
      PUSH_STORAGE_HEX: "ab".repeat(32),
      JWT_SECRET_HEX: "AB".repeat(32),
      VAPID_PUBLIC_KEY: "B" + "a".repeat(86),
    };
    assert.throws(() => pushConfig(), /Invalid push configuration/);
  } finally {
    process.env = original;
  }
});
