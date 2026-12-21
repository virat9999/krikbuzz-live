import { history } from "./history.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { localDatabase } from "./database.js";
import { writeBall, page, snapshot } from "./store.js";
test("atomic queue, competing ticks and disk reopen", async (t) => {
  const path = mkdtempSync(join(tmpdir(), "krik-"));
  let db = await localDatabase(path);
  t.after(async () => {
    await db.close();
    rmSync(path, { recursive: true, force: true });
  });
  await db.exec("alter table commentary_jobs add constraint fail check(seq<1)");
  await assert.rejects(writeBall(db, 0), { code: "23514" });
  assert.equal((await snapshot(db)).seq, 0);
  assert.deepEqual(await page(db, 0, 1), []);
  await db.exec("alter table commentary_jobs drop constraint fail");
  const attempts = await Promise.all([writeBall(db, 0), writeBall(db, 0)]);
  assert.equal(attempts.filter(Boolean).length, 1);
  assert.equal(await writeBall(db, 1), null);
  await db.exec("update matches set next_due_at=now()");
  assert.equal(await writeBall(db, 0), null);
  await writeBall(db, 1);
  const last = await snapshot(db);
  assert.deepEqual((await history(db, 2))?.score, last.score);
  assert.equal((await history(db, 1))?.plays.length, 1);
  await db.close();
  db = await localDatabase(path);
  assert.deepEqual(await snapshot(db), last);
  assert.deepEqual(
    (await page(db, 0, 2)).map((b) => b.seq),
    [1, 2],
  );
  for (const table of ["outbox", "commentary_jobs"])
    assert.equal((await db.query("select seq from " + table)).rows.length, 2);
});
