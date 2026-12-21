import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { app } from "./app.js";
test("health and missing route over HTTP", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  const base = "http://127.0.0.1:" + address.port;
  const health = await fetch(base + "/api/health");
  assert.equal(health.status, 200);
  assert.equal(await health.text(), '{"status":"ok"}');
  assert.match(
    health.headers.get("content-security-policy") ?? "",
    /object-src 'none'/,
  );
  assert.equal((await fetch(base + "/api/ready")).status, 503);
  assert.equal(
    (
      await fetch(base + "/api/health", {
        headers: { Origin: "http://other.invalid" },
      })
    ).status,
    403,
  );
  const missing = await fetch(base + "/missing");
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: "Not found" });
});
