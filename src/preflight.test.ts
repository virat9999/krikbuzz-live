import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
test("preflight reports independent failures without printing URLs or secret values", () => {
  const key = randomBytes(32).toString("hex");
  const result = spawnSync(
    process.execPath,
    ["scripts/preflight.mjs", "postgres", "origin", "model"],
    {
      encoding: "utf8",
      env: {
        PUBLIC_ORIGIN: "https://example.org",
        JWT_SECRET_HEX: key,
        DATABASE_URL: "invalid://fixture-private-value",
        SystemRoot: process.env.SystemRoot,
      },
      timeout: 10000,
    },
  );
  assert.equal(result.status, 1);
  assert.match(result.stdout, /origin PASS/);
  assert.match(result.stderr, /postgres FAILED/);
  assert.match(result.stderr, /model MISSING/);
  for (const sensitive of [key, "fixture-private-value"])
    assert(!(result.stdout + result.stderr).includes(sensitive));
});
