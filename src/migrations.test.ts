import { test } from "node:test";
import assert from "node:assert/strict";
import { migrationPlan, versions } from "./migrations.js";
import { localDatabase } from "./database.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("both journals require an exact prefix of the ordered SQL files", () => {
  const rows = migrationPlan([]).map(({ version, hash }) => ({
    version,
    checksum: hash,
  }));
  assert.equal(migrationPlan(rows).length, 0);
  assert.equal(migrationPlan(rows.slice(0, 1)).length, versions.length - 1);
  for (const invalid of [
    rows.slice(1),
    [...rows, rows[0]],
    [{ ...rows[0], checksum: "changed" }],
    [{ version: "unknown", checksum: "unknown" }],
  ])
    assert.throws(() => migrationPlan(invalid));
});
test("legacy journal upgrades once and corrupted checksums block reopening", async (t) => {
  const path = await mkdtemp(join(tmpdir(), "krik-migrations-"));
  t.after(() => rm(path, { recursive: true, force: true }));
  let db = await localDatabase(path);
  await db.exec("alter table local_versions drop column checksum");
  await db.close();
  db = await localDatabase(path);
  assert.equal(
    (await db.query("select checksum from local_versions")).rows.length,
    versions.length,
  );
  await db.exec("update local_versions set checksum='changed'");
  await db.close();
  await assert.rejects(localDatabase(path), /Incompatible migration history/);
});
