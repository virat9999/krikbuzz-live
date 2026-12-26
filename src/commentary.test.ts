import { queueReport } from "./queue.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { localDatabase } from "./database.js";
import { writeBall } from "./store.js";
import { createApp } from "./app.js";
import { once } from "node:events";
import { processOne, describe, validateCommentaryLine } from "./commentary.js";
test("commentary fixture rejects invention, stale lease and wrong sequence without holding score", async (t) => {
  const db = await localDatabase();
  t.after(() => db.close());
  const ball = await writeBall(db, 0);
  const valid = {
    seq: 1,
    line: "Bowler 1 keeps it tight and Batter 1 defends for a dot ball.",
  };
  assert.equal(
    validateCommentaryLine(valid.line, {
      seq: 1,
      batter: 0,
      bowler: 0,
      value: 0,
    }),
    true,
  );
  assert.equal(
    validateCommentaryLine("Batter 2 hits Bowler 1 for a dot ball.", {
      seq: 1,
      batter: 0,
      bowler: 0,
      value: 0,
    }),
    false,
  );
  assert.equal(
    validateCommentaryLine(
      "Batter 1 hits Bowler 1 for a dot ball at 145 kph.",
      { seq: 1, batter: 0, bowler: 0, value: 0 },
    ),
    false,
  );
  assert.equal(
    validateCommentaryLine(
      "Batter 1 faces Bowler 1 for a dot ball https://spam.invalid",
      { seq: 1, batter: 0, bowler: 0, value: 0 },
    ),
    false,
  );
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
  const server = createApp(db).listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  const base =
    "http://127.0.0.1:" + address.port + "/api/matches/demo/commentary";
  const response = await fetch(base + "?ids=2,1");
  assert.deepEqual((await response.json()).lines, [
    { seq: 1, line: valid.line, pending: false },
    { seq: 2, line: null, pending: true },
  ]);
  assert.equal((await (await fetch(base + "/1")).json()).line, valid.line);
  for (const query of [
    "?ids=0",
    "?ids=01",
    "?ids=1,1",
    "/1,2",
    "?ids=" + Array.from({ length: 33 }, (_, i) => i + 1).join(","),
  ])
    assert.equal((await fetch(base + query)).status, 422);
  assert.equal((await fetch(base + "?ids=1,3")).status, 404);
  await db.exec("update commentary_jobs set attempts=5,lease=null");
  assert.equal((await (await fetch(base + "/2")).json()).pending, false);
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

test("a model outage backs off without losing a committed delivery", async (t) => {
  const db = await localDatabase();
  t.after(() => db.close());
  await writeBall(db, 0);
  const down = async () => {
    throw Error("unavailable");
  };
  assert.equal(await processOne(db, down), "rejected");
  assert.equal(await processOne(db, down), "idle");
  assert.equal((await db.query("select seq from commentary")).rows.length, 0);
  await db.exec("update commentary_jobs set available_at=now()");
  assert.equal(
    await processOne(db, async () => ({
      seq: 1,
      line: "Bowler 1 to Batter 1, a dot ball.",
    })),
    "stored",
  );
  assert.equal(await processOne(db, down), "idle");
});
