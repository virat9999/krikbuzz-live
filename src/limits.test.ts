import { test } from "node:test";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { localDatabase } from "./database.js";
import { limiter } from "./limits.js";
test("two limiter instances share a rolling budget without storing raw subjects", async (t) => {
  const db = await localDatabase();
  t.after(() => db.close());
  const key = randomBytes(32),
    a = limiter(db, key),
    b = limiter(db, key);
  const subject = "mail:guest@example.org";
  const results = await Promise.all(
    Array.from({ length: 12 }, (_, i) => (i % 2 ? a : b)(subject, 10)),
  );
  assert.equal(results.filter(Boolean).length, 10);
  assert(
    !JSON.stringify(
      (await db.query("select * from request_budgets")).rows,
    ).includes(subject),
  );
  await db.exec(
    "update request_budgets set hits=array[now()-interval '61 seconds',now()]",
  );
  assert(await a(subject, 2));
  assert(!(await b(subject, 2)));
});
