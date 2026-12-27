import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "./app.js";
import { localDatabase } from "./database.js";
test("public registration, login and current role authorization", async (t) => {
  const db = await localDatabase();
  const server = createApp(db).listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    await db.close();
  });
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  function post(path: string, body: unknown, token = "") {
    return fetch(
      "http://127.0.0.1:" +
        (typeof address === "object" && address?.port) +
        "/api/" +
        path,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(body),
      },
    );
  }
  const creds = { email: "Fan@example.org", password: "an-example-passphrase" };
  const fan = { ...creds, name: "Fan" };
  const signup = "auth/signup",
    login = "auth/login",
    admin = "matches/demo/simulate",
    pick = "matches/demo/predictions";
  assert.equal((await post(signup, { ...fan, role: "admin" })).status, 422);
  assert.equal(
    (await post(signup, { ...fan, name: "x".repeat(9000) })).status,
    413,
  );
  for (const path of [
    ".env",
    "AGENTS.md",
    "PROGRESS.md",
    "REQUIREMENTS.md",
    ".git/config",
    "src/server.ts",
    "scripts/offline.mjs",
    "web/fixture.ts",
  ]) {
    assert.equal(
      (await fetch("http://127.0.0.1:" + address.port + "/" + path)).status,
      404,
    );
  }
  const blocked = await fetch(
    "http://127.0.0.1:" + address.port + "/api/auth/signup",
    { method: "POST", headers: { "Sec-Fetch-Site": "cross-site" } },
  );
  assert.equal(blocked.status, 403);
  assert.equal(blocked.headers.get("cache-control"), "no-store");
  const created = await (await post(signup, fan)).json();
  assert.equal(created.user.role, "fan");
  assert(!("password_hash" in created.user));
  assert.equal((await post(signup, fan)).status, 409);
  assert.equal(
    (await post(login, { ...creds, password: "an-incorrect-password" })).status,
    401,
  );
  const { token } = await (await post(login, creds)).json();
  assert.equal((await post(admin, {}, token + "x")).status, 401);
  assert.equal((await post(admin, {}, token)).status, 403);
  assert.equal(
    (await post(pick, { innings: 1, over: 1, bucket: "11+" }, token)).status,
    201,
  );
  assert.equal(
    (await post("matches/demo/chat", { text: "Good over" }, token)).status,
    503,
  );
  assert.equal(
    (await post("matches/demo/chat", { text: "idiot" }, token)).status,
    422,
  );
  assert.equal(
    (await post("matches/demo/ask", { question: "sixes" })).status,
    200,
  );
  assert.equal(
    (await post("matches/demo/ask", { question: "sixes", seq: 99 })).status,
    422,
  );
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 16 * 60000 });
  try {
    assert.equal((await post(admin, {}, token)).status, 401);
  } finally {
    t.mock.timers.reset();
  }
  await db.exec("update users set role='admin',token_version=1");
  assert.equal((await post(admin, {}, token)).status, 401);
  const elevated = await (await post(login, creds)).json();
  assert.equal((await post(admin, {}, elevated.token)).status, 200);
  const sibling = await (await post(login, creds)).json();
  assert.equal((await post("auth/revoke", {})).status, 401);
  assert.equal((await post("auth/revoke", {}, elevated.token)).status, 204);
  assert.equal((await post(admin, {}, sibling.token)).status, 401);
  assert.equal((await post("auth/revoke", {}, elevated.token)).status, 401);
});

test("production commentary does not enable posting without matching review", async (t) => {
  const original = process.env;
  t.after(() => {
    process.env = original;
  });
  const db = await localDatabase();
  t.after(() => db.close());
  const { mutations } = await import("./routes.js");
  const { default: express } = await import("express");
  const { randomBytes } = await import("node:crypto");
  process.env = {
    ...original,
    NODE_ENV: "production",
    JWT_SECRET_HEX: randomBytes(32).toString("hex"),
    KRIK_LOCAL_AI: "1",
    OLLAMA_MODEL: "candidate:1",
  };
  delete process.env.KRIK_REVIEWED_CHAT_MODEL;
  assert.equal(mutations(express(), db).postingEnabled, false);
  process.env.KRIK_REVIEWED_CHAT_MODEL = "candidate:1";
  assert.equal(mutations(express(), db).postingEnabled, true);
  process.env.OLLAMA_MODEL = "candidate:2";
  assert.equal(mutations(express(), db).postingEnabled, false);
  delete process.env.OLLAMA_MODEL;
  assert.equal(mutations(express(), db).postingEnabled, false);
  process.env.GEMINI_API_KEY = "test-key-not-used";
  delete process.env.KRIK_REVIEWED_CHAT_MODEL;
  assert.equal(mutations(express(), db).postingEnabled, false);
  process.env.KRIK_REVIEWED_CHAT_MODEL = "";
  assert.equal(mutations(express(), db).postingEnabled, false);
  process.env.KRIK_REVIEWED_CHAT_MODEL = "other-model";
  assert.equal(mutations(express(), db).postingEnabled, false);
  process.env.KRIK_REVIEWED_CHAT_MODEL = "gemini-3.5-flash-lite";
  assert.equal(mutations(express(), db).postingEnabled, true);
  // Precedence matches configuredModel(): Gemini wins over OLLAMA_MODEL.
  process.env.OLLAMA_MODEL = "candidate:1";
  process.env.KRIK_REVIEWED_CHAT_MODEL = "candidate:1";
  assert.equal(mutations(express(), db).postingEnabled, false);
  // Unreviewed Groq fallback cannot authorize chat when Gemini is primary.
  process.env.GROQ_API_KEY = "test-groq-not-used";
  process.env.KRIK_REVIEWED_CHAT_MODEL = "openai/gpt-oss-20b";
  assert.equal(mutations(express(), db).postingEnabled, false);
  // Groq-only mode binds strictly to GROQ_MODEL_PRIMARY (or default 20b).
  delete process.env.GEMINI_API_KEY;
  delete process.env.OLLAMA_MODEL;
  delete process.env.KRIK_REVIEWED_CHAT_MODEL;
  assert.equal(mutations(express(), db).postingEnabled, false);
  process.env.KRIK_REVIEWED_CHAT_MODEL = "openai/gpt-oss-120b";
  assert.equal(mutations(express(), db).postingEnabled, false);
  process.env.KRIK_REVIEWED_CHAT_MODEL = "openai/gpt-oss-20b";
  assert.equal(mutations(express(), db).postingEnabled, true);
});
