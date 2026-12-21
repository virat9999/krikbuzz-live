import { queueReport } from "./queue.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { localDatabase } from "./database.js";
import { writeBall } from "./store.js";
import { processOne, describe } from "./commentary.js";
test("commentary fixture rejects invention, stale lease and wrong sequence without holding score", async (t) => {
  const db = await localDatabase();
  t.after(() => db.close());
  const ball = await writeBall(db, 0);
  const valid = { seq: 1, line: "Bowler 1 to Batter 1, a dot ball." };
  await assert.rejects(describe(ball, async () => ({ ...valid, seq: 2 })));
  assert.equal(
    await processOne(db, async () => ({ seq: 1, line: "A massive six!" })),
    "rejected",
  );
  await db.exec("update commentary_jobs set available_at=now()");
  assert.equal(
    await processOne(db, async () => {
      await db.exec(
        "update matches set next_due_at=now();update commentary_jobs set available_at=now()",
      );
      assert.equal((await writeBall(db, 1))?.seq, 2);
      return valid;
    }),
    "stale",
  );
  assert.equal(await processOne(db, async () => valid), "stored");
  assert.deepEqual((await db.query("select line from commentary")).rows, [
    { line: valid.line },
  ]);
});

test("queue exposes exhausted attempts without counting a live final lease as failed", async (t) => {
  const db = await localDatabase();
  t.after(() => db.close());
  const empty = await queueReport(db);
  assert.equal(empty.samples, 0);
  assert.equal(empty.p95_ms, null);
  await writeBall(db, 0);
  assert.equal((await queueReport(db)).waiting, 1);
  await db.exec(
    "update commentary_jobs set attempts=5,lease=gen_random_uuid(),available_at=now()+interval '30 seconds'",
  );
  const active = await queueReport(db);
  assert.equal(active.active, 1);
  assert.equal(active.exhausted, 0);
  await db.exec(
    "update commentary_jobs set available_at=now()-interval '1 second'",
  );
  const stale = await queueReport(db);
  assert.equal(stale.exhausted, 1);
  assert.equal(stale.first_exhausted, 1);
  await db.exec(
    "delete from commentary_jobs;insert into commentary(match_id,seq,line,created_at) select match_id,seq,'fixture',created_at+interval '125 milliseconds' from balls",
  );
  const done = await queueReport(db);
  assert.equal(done.samples, 1);
  assert.equal(done.p95_ms, 125);
  assert.equal(done.max_ms, 125);
  assert.equal(done.oldest_seconds, null);
});
