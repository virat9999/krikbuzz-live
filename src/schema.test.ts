import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { signup, maySimulate } from "./identity.js";
test("registration rejects role injection and normalizes identity", () => {
  const fan = {
    email: " Fan@Example.org ",
    name: "Rao",
    password: "only-a-test-value",
  };
  assert.equal(signup.safeParse({ ...fan, role: "admin" }).success, false);
  assert.equal(signup.parse(fan).email, "fan@example.org");
  assert(!maySimulate("fan"));
  assert(!maySimulate(undefined));
  assert(maySimulate("admin"));
});
test("fresh embedded SQL schema seeds demo and enforces user constraints", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(readFileSync("sql/0001_core.sql", "utf8"));
  assert.deepEqual((await db.query("select id from matches")).rows, [
    { id: "demo" },
  ]);
  const insert =
    "insert into users(email,display_name,password_hash) values ('fan@example.org','Rao','$argon2id$fixture') returning role";
  assert.deepEqual((await db.query(insert)).rows, [{ role: "fan" }]);
  await assert.rejects(db.query(insert), { code: "23505" });
  await assert.rejects(db.query("update users set role='owner'"), {
    code: "23514",
  });
});
