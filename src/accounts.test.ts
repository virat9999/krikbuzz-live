import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createHash, randomBytes } from "node:crypto";
import express from "express";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { accounts, googleClaims } from "./accounts.js";
import { identity } from "./auth.js";
import { localDatabase } from "./database.js";
import { secure } from "./security.js";

const CLIENT_ID = "test-google-client.apps.googleusercontent.com";
const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");

function extractCookie(response: Response, name: string) {
  const all = response.headers.getSetCookie();
  const match = all
    .map((line) => line.match(new RegExp("^" + name + "=([^;]+)")))
    .find(Boolean);
  return match ? name + "=" + match[1] : "";
}

test("googleClaims validates signature, issuer, audience, nonce, expiry and email_verified", async () => {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = await exportJWK(publicKey);
  jwk.kid = "test-key-1";
  jwk.use = "sig";
  jwk.alg = "RS256";
  const keys = createLocalJWKSet({ keys: [jwk] });
  const sign = (
    overrides: Record<string, unknown> = {},
    exp: string | number = "5m",
    iatOffset = 0,
  ) =>
    new SignJWT({
      sub: "google-sub-123",
      email: "Fan@Example.org",
      email_verified: true,
      nonce: "expected-nonce",
      name: "Test Fan",
      ...overrides,
    })
      .setProtectedHeader({ alg: "RS256", kid: "test-key-1" })
      .setIssuer("https://accounts.google.com")
      .setAudience(CLIENT_ID)
      .setIssuedAt(Math.floor(Date.now() / 1000) + iatOffset)
      .setExpirationTime(exp)
      .sign(privateKey);

  const valid = await sign();
  const ok = await googleClaims(valid, CLIENT_ID, "expected-nonce", keys);
  assert.equal(ok.sub, "google-sub-123");
  assert.equal(ok.email, "fan@example.org");
  assert.equal(ok.email_verified, true);

  await assert.rejects(() =>
    googleClaims(valid, "wrong-client", "expected-nonce", keys),
  );
  await assert.rejects(() =>
    googleClaims(valid, CLIENT_ID, "wrong-nonce", keys),
  );
  const unverified = await sign({ email_verified: false });
  await assert.rejects(() =>
    googleClaims(unverified, CLIENT_ID, "expected-nonce", keys),
  );
  const expired = await sign({}, Math.floor(Date.now() / 1000) - 60);
  await assert.rejects(() =>
    googleClaims(expired, CLIENT_ID, "expected-nonce", keys),
  );
  const stale = await sign({}, "5m", -700);
  await assert.rejects(() =>
    googleClaims(stale, CLIENT_ID, "expected-nonce", keys),
  );
  const wrongIssuer = await new SignJWT({
    sub: "s",
    email: "a@b.com",
    email_verified: true,
    nonce: "expected-nonce",
  })
    .setProtectedHeader({ alg: "RS256", kid: "test-key-1" })
    .setIssuer("https://evil.example")
    .setAudience(CLIENT_ID)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
  await assert.rejects(() =>
    googleClaims(wrongIssuer, CLIENT_ID, "expected-nonce", keys),
  );
});

test("browser sessions, CSRF origin check, Google subject binding and single-use tokens", async (t) => {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = await exportJWK(publicKey);
  jwk.kid = "k1";
  jwk.use = "sig";
  jwk.alg = "RS256";
  const keys = createLocalJWKSet({ keys: [jwk] });

  const db = await localDatabase();
  const app = express();
  secure(app);
  app.use("/api", express.json({ limit: "8kb", inflate: false }));
  const auth = identity(db);
  accounts(app, db, auth, { googleClientId: CLIENT_ID, googleKeys: keys });
  app.post("/api/auth/revoke", (req, res, next) => {
    auth
      .current(req.headers.authorization, req.headers.cookie)
      .then(async (user) => {
        if (!user) return res.sendStatus(401);
        await db.query(
          "update users set token_version=token_version+1 where id=$1 and token_version=$2",
          [user.id, user.version],
        );
        await db.query("delete from browser_sessions where user_id=$1", [
          user.id,
        ]);
        res.clearCookie("krik_session", { path: "/" }).sendStatus(204);
      })
      .catch(next);
  });

  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    await db.close();
  });
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  const base = "http://127.0.0.1:" + address.port;
  const origin = base;

  const post = (
    path: string,
    body: unknown,
    opts: { cookie?: string; origin?: string | null } = {},
  ) =>
    fetch(base + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(opts.origin === null ? {} : { Origin: opts.origin ?? origin }),
        ...(opts.cookie ? { Cookie: opts.cookie } : {}),
      },
      body: JSON.stringify(body),
    });

  // Missing Origin on browser auth mutations must be rejected
  assert.equal(
    (await post("/api/auth/browser/login", {}, { origin: null })).status,
    403,
  );

  // Unconfigured mail returns 503
  assert.equal(
    (await post("/api/auth/browser/forgot", { email: "nobody@example.org" }))
      .status,
    503,
  );

  // Signup creates HttpOnly cookie session without exposing secrets
  const signupRes = await post("/api/auth/browser/signup", {
    name: "Priya",
    email: "priya@example.org",
    password: "a-very-safe-passphrase",
  });
  assert.equal(signupRes.status, 200);
  const setCookie = signupRes.headers.getSetCookie()[0] ?? "";
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  const sessionCookie = extractCookie(signupRes, "krik_session");
  assert(sessionCookie.startsWith("krik_session="));
  const signupJson = await signupRes.json();
  assert.equal(signupJson.user.role, "fan");
  assert.equal(signupJson.user.verified, false);
  assert.equal(signupJson.user.authProvider, "password");
  assert(!("token" in signupJson));
  assert(!("password_hash" in signupJson.user));

  // Duplicate signup hides account existence with 401
  assert.equal(
    (
      await post("/api/auth/browser/signup", {
        name: "Priya 2",
        email: "priya@example.org",
        password: "another-safe-passphrase",
      })
    ).status,
    401,
  );

  // Session persists across GET /api/auth/browser
  const me = await (
    await fetch(base + "/api/auth/browser", {
      headers: { Cookie: sessionCookie },
    })
  ).json();
  assert.equal(me.user.email, "priya@example.org");
  assert.equal(me.client, CLIENT_ID);
  assert.equal(me.mail, false);

  // Cookie mutation without Origin is blocked
  assert.equal(
    (
      await post(
        "/api/auth/browser/name",
        { name: "Blocked" },
        { cookie: sessionCookie, origin: null },
      )
    ).status,
    403,
  );

  // Display name update works
  assert.equal(
    (
      await post(
        "/api/auth/browser/name",
        { name: "Priya K" },
        { cookie: sessionCookie },
      )
    ).status,
    204,
  );

  // Single-use email verification token
  const verifyToken = randomBytes(32).toString("hex");
  await db.query(
    "insert into identity_actions(digest,purpose,user_id,version,expires) values($1,'verify',$2,0,now()+interval '20 minutes')",
    [sha256(verifyToken), signupJson.user.id],
  );
  assert.equal(
    (await post("/api/auth/browser/verify", { key: verifyToken })).status,
    204,
  );
  // Replay must fail
  assert.equal(
    (await post("/api/auth/browser/verify", { key: verifyToken })).status,
    422,
  );
  const afterVerify = await (
    await fetch(base + "/api/auth/browser", {
      headers: { Cookie: sessionCookie },
    })
  ).json();
  assert.equal(afterVerify.user.verified, true);
  assert.equal(afterVerify.user.name, "Priya K");

  // Single-use password reset revokes existing browser sessions
  const resetToken = randomBytes(32).toString("hex");
  await db.query(
    "insert into identity_actions(digest,purpose,user_id,version,expires) values($1,'reset',$2,0,now()+interval '20 minutes')",
    [sha256(resetToken), signupJson.user.id],
  );
  assert.equal(
    (
      await post("/api/auth/browser/reset", {
        key: resetToken,
        password: "short",
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await post("/api/auth/browser/reset", {
        key: resetToken,
        password: "brand-new-strong-password",
      })
    ).status,
    204,
  );
  // Old session must now be invalid
  const revokedMe = await (
    await fetch(base + "/api/auth/browser", {
      headers: { Cookie: sessionCookie },
    })
  ).json();
  assert.equal(revokedMe.user, null);
  // Reset token cannot be reused
  assert.equal(
    (
      await post("/api/auth/browser/reset", {
        key: resetToken,
        password: "another-strong-password",
      })
    ).status,
    422,
  );

  // Google Sign-In: refusing auto-link to existing password account email
  const signGoogle = (sub: string, email: string, nonce: string) =>
    new SignJWT({
      sub,
      email,
      email_verified: true,
      nonce,
      name: "Google Fan",
    })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer("https://accounts.google.com")
      .setAudience(CLIENT_ID)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);

  const n1Res = await post("/api/auth/browser/nonce", {});
  assert.equal(n1Res.status, 200);
  const { nonce: n1 } = await n1Res.json();
  const n1Cookie = extractCookie(n1Res, "krik_nonce");
  const conflictRes = await post(
    "/api/auth/browser/google",
    { credential: await signGoogle("sub-conflict", "priya@example.org", n1) },
    { cookie: n1Cookie },
  );
  assert.equal(conflictRes.status, 409);

  // Nonce cannot be reused
  const reuseRes = await post(
    "/api/auth/browser/google",
    { credential: await signGoogle("sub-new", "google@example.org", n1) },
    { cookie: n1Cookie },
  );
  assert.equal(reuseRes.status, 401);

  // Fresh nonce creates Google user, identified by stable sub even if email changes
  const n2Res = await post("/api/auth/browser/nonce", {});
  const { nonce: n2 } = await n2Res.json();
  const gRes = await post(
    "/api/auth/browser/google",
    { credential: await signGoogle("sub-stable-99", "g1@example.org", n2) },
    { cookie: extractCookie(n2Res, "krik_nonce") },
  );
  assert.equal(gRes.status, 200);
  const gUser = (await gRes.json()).user;
  assert.equal(gUser.role, "fan");
  assert.equal(gUser.verified, true);
  assert.equal(gUser.authProvider, "google");
  assert.equal(gUser.hasPassword, false);

  const n3Res = await post("/api/auth/browser/nonce", {});
  const { nonce: n3 } = await n3Res.json();
  const g2Res = await post(
    "/api/auth/browser/google",
    { credential: await signGoogle("sub-stable-99", "g2@example.org", n3) },
    { cookie: extractCookie(n3Res, "krik_nonce") },
  );
  assert.equal(g2Res.status, 200);
  assert.equal((await g2Res.json()).user.id, gUser.id);
});
