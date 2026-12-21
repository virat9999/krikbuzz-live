import { form } from "./form.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { award, predict, leaderboard } from "./predictions.js";
import { localDatabase } from "./database.js";
import { writeBall } from "./store.js";
test("bucket edges and distance", () => {
  assert.deepEqual(
    [5, 6, 10, 11].map((n) => award("0-5", n)),
    [10, 3, 3, 0],
  );
  assert.deepEqual(
    [5, 6, 10, 11].map((n) => award("11+", n)),
    [0, 3, 3, 10],
  );
});
test("one pick, first wide locks, six legal dots settle once", async (t) => {
  const db = await localDatabase();
  t.after(() => db.close());
  const user = (
    await db.query<{ id: string }>(
      "insert into users(email,display_name,password_hash) values('a@example.org','A','$argon2id$fixture') returning id",
    )
  ).rows[0]!.id;
  const body = { innings: 1, over: 1, bucket: "0-5" };
  assert.equal(await predict(db, user, { ...body, game: 7 }), 409);
  assert.equal(await predict(db, user, { ...body, bucket: "0–5" }), 422);
  assert.deepEqual(
    (
      await Promise.all([predict(db, user, body), predict(db, user, body)])
    ).sort(),
    [201, 409],
  );
  assert.deepEqual((await form(db, user)).community, []);
  await db.exec("update matches set seed=1620");
  assert.equal((await writeBall(db, 0))?.value, "wide");
  assert.deepEqual((await db.query("select state from predictions")).rows, [
    { state: "locked" },
  ]);
  assert.equal(await predict(db, user, body), 409);
  for (let i = 1; i <= 6; i++) {
    await db.exec("update matches set seed=42,next_due_at=now()");
    if (i === 6) {
      await db.exec(
        "alter table commentary_jobs add constraint injected check(seq<7)",
      );
      await assert.rejects(writeBall(db, i), { code: "23514" });
      assert.deepEqual(await leaderboard(db), []);
      await db.exec("alter table commentary_jobs drop constraint injected");
    }
    assert.equal((await writeBall(db, i))?.value, 0);
  }
  assert.equal(await writeBall(db, 6), null);
  assert.deepEqual(await leaderboard(db), [{ name: "A", points: 10, rank: 1 }]);
  const stats = await form(db, user);
  assert.equal(stats.streak, 1);
  assert.equal(stats.rank, 1);
  assert.equal(stats.accuracy, 100);
  assert.equal(stats.community.length, 1);
});
