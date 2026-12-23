import { test } from "node:test";
import { once } from "node:events";
import assert from "node:assert/strict";
import { randomBytes, createECDH } from "node:crypto";
import {
  generateRequestDetails,
  generateVAPIDKeys,
  setVapidDetails,
} from "web-push";
import { localDatabase } from "../dist/database.js";
import { createApp } from "../dist/app.js";
import { sendOne } from "../dist/push.js";
import { generate } from "../dist/cricket.js";
import { writeBall } from "../dist/store.js";
import { execFileSync } from "node:child_process";

test("push preflight validates disposable VAPID keys without sending", () => {
  const keys = generateVAPIDKeys();
  const result = execFileSync(
    process.execPath,
    ["scripts/preflight.mjs", "push"],
    {
      encoding: "utf8",
      timeout: 12000,
      env: {
        SystemRoot: process.env.SystemRoot,
        VAPID_PUBLIC_KEY: keys.publicKey,
        VAPID_PRIVATE_KEY: keys.privateKey,
        VAPID_CONTACT: "mailto:test@example.org",
        PUSH_STORAGE_HEX: randomBytes(32).toString("hex"),
      },
    },
  );
  assert.equal(result.trim(), "push PASS");
});

test("wicket subscription HTTP lifecycle and Web Push encoding without provider delivery", async (t) => {
  const vapid = generateVAPIDKeys();
  const key = randomBytes(32);
  process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
  process.env.PUSH_STORAGE_HEX = key.toString("hex");
  setVapidDetails(
    "mailto:local@example.org",
    vapid.publicKey,
    vapid.privateKey,
  );
  const db = await localDatabase();
  const server = createApp(db).listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    await db.close();
  });
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/api/";
  const headers = { "Content-Type": "application/json" };
  const registration = await fetch(base + "auth/signup", {
    method: "POST",
    headers,
    body: JSON.stringify({
      email: "local@example.org",
      name: "Local",
      password: randomBytes(20).toString("hex"),
    }),
  });
  assert(registration.ok);
  const { token } = await registration.json();
  const subscription = {
    endpoint:
      "https://fcm.googleapis.com/fcm/send/" + randomBytes(30).toString("hex"),
    expirationTime: null,
    keys: {
      auth: randomBytes(16).toString("base64url"),
      p256dh: createECDH("prime256v1").generateKeys().toString("base64url"),
    },
  };
  async function update(method, body = subscription) {
    const r = await fetch(base + "push/subscription", {
      method,
      headers,
      body: JSON.stringify(body),
    });
    await r.arrayBuffer();
    return r.status;
  }
  assert.equal(await update("POST"), 401);
  headers.Authorization = "Bearer " + token;
  assert.equal(
    await update("POST", { ...subscription, expirationTime: Date.now() - 1 }),
    422,
  );
  assert.equal(await update("POST"), 201);
  let seed = 0;
  while (generate(seed, false).value !== "wicket") seed++;
  await db.query("update matches set seed=$1,next_due_at=now()", [seed]);
  await writeBall(db, 0);
  let request;
  await sendOne(db, key, async (sub, payload) => {
    assert.deepEqual(JSON.parse(payload), {
      type: "wicket",
      matchId: "demo",
      seq: 1,
    });
    request = generateRequestDetails(sub, payload, { TTL: 60, timeout: 5000 });
  });
  assert(request);
  assert.equal(request.method, "POST");
  assert.equal(request.headers.TTL, 60);
  assert.equal(request.headers["Content-Encoding"], "aes128gcm");
  assert.match(request.headers.Authorization, /^vapid /);
  assert(!request.body.includes("wicket"));
  assert.equal(await update("DELETE"), 204);
  assert.equal(
    (await db.query("select id from push_subscriptions")).rows.length,
    0,
  );
});
