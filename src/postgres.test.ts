import { test } from "node:test";
import assert from "node:assert/strict";
import { config, transact } from "./postgres.js";
import { localDatabase } from "./database.js";
test("remote database requires verified TLS and rejects URL overrides", () => {
  assert.deepEqual(config("postgresql://example.org/db").ssl, {
    rejectUnauthorized: true,
  });
  assert.throws(() => config("postgres://example.org/db?sslmode=disable"));
  assert.throws(() => config("https://example.org"));
});
test("explicit transaction helper commits or rolls back on one embedded session", async (t) => {
  const db = await localDatabase();
  t.after(() => db.close());
  await transact(db, (tx) => tx.query("update matches set seed=88"));
  await assert.rejects(
    transact(db, async (tx) => {
      await tx.query("update matches set seed=1");
      throw Error("fixture");
    }),
  );
  assert.equal(
    (await db.query<{ seed: number }>("select seed::int as seed from matches"))
      .rows[0]?.seed,
    88,
  );
});
