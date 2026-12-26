import type { Express, Request, Response } from "express";
import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";
import type { Database } from "./db.js";
import { identity, profile, fields, hash } from "./auth.js";
import { signup } from "./identity.js";

const googleKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const random = () => randomBytes(32).toString("hex");
export const sessionCookieName = "krik_session";
const nonceCookieName = "krik_nonce";

export function cookieOptions() {
  return {
    httpOnly: true,
    secure:
      process.env.NODE_ENV === "production" || !!process.env.PUBLIC_ORIGIN,
    sameSite: "lax" as const,
    path: "/",
  };
}

export async function googleClaims(
  token: string,
  client: string,
  nonce: string,
  keys: JWTVerifyGetKey = googleKeys,
) {
  const { payload } = await jwtVerify(token, keys, {
    issuer: ["accounts.google.com", "https://accounts.google.com"],
    audience: client,
    algorithms: ["RS256"],
    requiredClaims: ["sub", "exp", "iat"],
    maxTokenAge: "10m",
  });
  return z
    .object({
      sub: z.string().min(1).max(255),
      email: z.email().max(254).toLowerCase(),
      email_verified: z.literal(true),
      nonce: z.literal(nonce),
      azp: z.literal(client).optional(),
      name: z.string().optional(),
    })
    .parse(payload);
}

export type AccountsConfig = {
  googleClientId?: string;
  googleKeys?: JWTVerifyGetKey;
  mailOrigin?: string;
  resendApiKey?: string;
  brevoApiKey?: string;
  mailFrom?: string;
  mailFetch?: typeof fetch;
};

type AccountDetails = {
  verified_at: string | Date | null;
  google_subject: string | null;
  password_hash: string | null;
};

const themeIdSchema = z.enum([
  "midnight-teal",
  "arctic-blue",
  "royal-amethyst",
  "solar-amber",
  "pearl-light",
]);

const notifyPrefsSchema = z.object({
  four: z.boolean().default(true),
  six: z.boolean().default(true),
  wicket: z.boolean().default(true),
  fifty: z.boolean().default(true),
  century: z.boolean().default(true),
  hatTrick: z.boolean().default(true),
  innings: z.boolean().default(true),
  match: z.boolean().default(true),
  settlement: z.boolean().default(true),
  sound: z.boolean().default(false),
});

export function accounts(
  app: Express,
  db: Database,
  auth: ReturnType<typeof identity>,
  config: AccountsConfig = {},
) {
  const options = cookieOptions();
  const client = config.googleClientId ?? process.env.GOOGLE_CLIENT_ID;
  const keys = config.googleKeys ?? googleKeys;
  const resendApiKey = config.resendApiKey ?? process.env.RESEND_API_KEY;
  const brevoApiKey = config.brevoApiKey ?? process.env.BREVO_API_KEY;
  const mailFrom = config.mailFrom ?? process.env.MAIL_FROM;
  const mailOrigin = config.mailOrigin ?? process.env.PUBLIC_ORIGIN;
  const mailFetch = config.mailFetch ?? fetch;
  const mailProvider =
    process.env.MAIL_PROVIDER === "brevo"
      ? brevoApiKey
        ? "brevo"
        : null
      : resendApiKey
        ? "resend"
        : brevoApiKey
          ? "brevo"
          : null;
  const mailReady = Boolean(mailProvider && mailFrom && mailOrigin);
  const current = (req: Request) =>
    auth.current(req.headers.authorization, req.headers.cookie);

  async function publicUser(row: unknown) {
    const user = profile.parse(row);
    const meta = (
      await db.query<AccountDetails>(
        "select verified_at,google_subject,password_hash from users where id=$1",
        [user.id],
      )
    ).rows[0];
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      verified: Boolean(meta?.verified_at),
      authProvider: meta?.google_subject ? "google" : "password",
      hasPassword: Boolean(meta?.password_hash),
    };
  }

  async function start(res: Response, row: unknown) {
    const user = profile.parse(row);
    const token = random();
    await db.query("delete from browser_sessions where expires<=now()");
    await db.query(
      "insert into browser_sessions(digest,user_id,version,expires) values($1,$2,$3,now()+interval '7 days')",
      [digest(token), user.id, user.version],
    );
    const safeUser = await publicUser(user);
    res
      .cookie(sessionCookieName, token, { ...options, maxAge: 604800000 })
      .json({ user: safeUser });
  }

  app.use("/api", (req, res, next) => {
    const unsafe = !["GET", "HEAD", "OPTIONS"].includes(req.method);
    const cookieAuth =
      req.headers.cookie?.includes(sessionCookieName + "=") ||
      req.headers.cookie?.includes(nonceCookieName + "=");
    if (
      unsafe &&
      !req.headers.origin &&
      (cookieAuth || req.path.startsWith("/auth/browser"))
    ) {
      res.status(403).json({ error: "Origin header required" });
      return;
    }
    next();
  });

  app.get("/api/auth/browser/preferences", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    current(req)
      .then(async (user) => {
        if (!user) {
          res.status(401).json({ error: "Sign in required." });
          return;
        }
        const row = (
          await db.query<{ theme: string; notify_prefs: unknown }>(
            "select theme,notify_prefs from user_preferences where user_id=$1",
            [user.id],
          )
        ).rows[0];
        res.json({
          theme: row?.theme ?? "midnight-teal",
          notifyPrefs: notifyPrefsSchema.parse(row?.notify_prefs ?? {}),
        });
      })
      .catch(next);
  });

  app.post("/api/auth/browser/preferences", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    current(req)
      .then(async (user) => {
        if (!user) {
          res.status(401).json({ error: "Sign in required." });
          return;
        }
        const parsed = z
          .object({
            theme: themeIdSchema.optional(),
            notifyPrefs: notifyPrefsSchema.optional(),
          })
          .safeParse(req.body);
        if (!parsed.success) {
          res.status(422).json({ error: "Invalid preferences." });
          return;
        }
        const existing = (
          await db.query<{ theme: string; notify_prefs: unknown }>(
            "select theme,notify_prefs from user_preferences where user_id=$1",
            [user.id],
          )
        ).rows[0];
        const nextTheme =
          parsed.data.theme ?? existing?.theme ?? "midnight-teal";
        const nextNotify =
          parsed.data.notifyPrefs ??
          notifyPrefsSchema.parse(existing?.notify_prefs ?? {});
        await db.query(
          `insert into user_preferences(user_id,theme,notify_prefs,updated_at)
           values($1,$2,$3,now())
           on conflict(user_id) do update set theme=$2,notify_prefs=$3,updated_at=now()`,
          [user.id, nextTheme, JSON.stringify(nextNotify)],
        );
        res.json({ theme: nextTheme, notifyPrefs: nextNotify });
      })
      .catch(next);
  });

  app.get("/api/auth/browser", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    current(req)
      .then(async (user) => {
        res.json({
          user: user ? await publicUser(user) : null,
          client: client ?? null,
          mail: mailReady,
        });
      })
      .catch(next);
  });

  app.post("/api/auth/browser/:action", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    async function handle() {
      const action = req.params.action;
      const ip = req.ip ?? "unknown";
      if (!(await auth.allowed("browser:" + ip, 30))) {
        return res
          .status(429)
          .json({ error: "Too many requests. Try again in a minute." });
      }
      if (action === "logout") {
        const key = req.headers.cookie?.match(
          /(?:^|; )krik_session=([a-f0-9]{64})(?:;|$)/,
        )?.[1];
        if (key) {
          await db.query("delete from browser_sessions where digest=$1", [
            digest(key),
          ]);
        }
        return res.clearCookie(sessionCookieName, options).sendStatus(204);
      }
      if (action === "login" || action === "signup") {
        const result = await auth.authenticate(
          action === "signup",
          req.body,
          ip,
        );
        if (typeof result === "number") {
          const status = result === 409 ? 401 : result;
          return res.status(status).json({
            error:
              status === 429
                ? "Too many attempts. Try again in a minute."
                : status === 422
                  ? "Check your name, email, and password (12+ characters)."
                  : "Sign-in could not be completed. Check your details.",
          });
        }
        const verified = await auth.current("Bearer " + result.token);
        if (!verified) {
          return res.status(401).json({ error: "Session unavailable." });
        }
        return start(res, verified);
      }
      if (action === "name") {
        const user = await current(req);
        if (!user) return res.status(401).json({ error: "Sign in required." });
        const name = signup.shape.name.safeParse(req.body?.name);
        if (!name.success) {
          return res
            .status(422)
            .json({ error: "Display name must be 1–48 characters." });
        }
        await db.query(
          "update users set display_name=$1 where id=$2 and token_version=$3",
          [name.data, user.id, user.version],
        );
        return res.status(204).end();
      }
      if (action === "nonce") {
        if (!client) {
          return res
            .status(503)
            .json({ error: "Google Sign-In is not configured." });
        }
        const nonce = random();
        await db.query("delete from identity_actions where expires<=now()");
        await db.query(
          "insert into identity_actions(digest,purpose,expires) values($1,'google',now()+interval '5 minutes')",
          [digest(nonce)],
        );
        return res
          .cookie(nonceCookieName, nonce, { ...options, maxAge: 300000 })
          .json({ nonce });
      }
      if (action === "google") {
        if (!client) {
          return res
            .status(503)
            .json({ error: "Google Sign-In is not configured." });
        }
        const nonce = req.headers.cookie?.match(
          /(?:^|; )krik_nonce=([a-f0-9]{64})(?:;|$)/,
        )?.[1];
        if (!nonce || typeof req.body?.credential !== "string") {
          return res
            .status(401)
            .json({ error: "Missing or expired Google sign-in session." });
        }
        const claims = await googleClaims(
          req.body.credential,
          client,
          nonce,
          keys,
        ).catch(() => null);
        if (!claims) {
          return res
            .status(401)
            .json({ error: "Google identity token could not be verified." });
        }
        const used = await db.query(
          "delete from identity_actions where digest=$1 and purpose='google' and expires>now() returning digest",
          [digest(nonce)],
        );
        res.clearCookie(nonceCookieName, options);
        if (!used.rows.length) {
          return res
            .status(401)
            .json({ error: "Google sign-in challenge expired or reused." });
        }
        // Match existing Google accounts strictly by stable provider subject.
        // Do not auto-link to an existing password account sharing the email.
        const existing = (
          await db.query(
            "select " + fields + " from users where google_subject=$1",
            [claims.sub],
          )
        ).rows[0];
        if (existing) return start(res, existing);
        const name = signup.shape.name.safeParse(claims.name);
        const inserted = (
          await db.query(
            "insert into users(email,display_name,google_subject,verified_at) values($1,$2,$3,now()) on conflict do nothing returning " +
              fields,
            [
              claims.email,
              name.success ? name.data : "Cricket fan",
              claims.sub,
            ],
          )
        ).rows[0];
        if (!inserted) {
          return res.status(409).json({
            error:
              "An account with this email already exists. Sign in with your password instead.",
          });
        }
        return start(res, inserted);
      }
      if (action === "reset" || action === "verify") {
        const key = z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .safeParse(req.body?.key);
        if (!key.success) {
          return res
            .status(422)
            .json({ error: "Invalid or expired recovery link." });
        }
        let password = "";
        if (action === "reset") {
          const parsed = signup.shape.password.safeParse(req.body?.password);
          if (!parsed.success) {
            return res
              .status(422)
              .json({ error: "Password must be 12–128 characters." });
          }
          password = await hash(parsed.data, randomBytes(16));
        }
        const ok = await db.transaction(async (tx) => {
          const link = (
            await tx.query<{ user_id: string; version: number }>(
              "delete from identity_actions where digest=$1 and purpose=$2 and expires>clock_timestamp() returning user_id,version",
              [digest(key.data), action],
            )
          ).rows[0];
          if (!link) return false;
          const result = await tx.query(
            "update users set " +
              (action === "reset"
                ? "password_hash=$3,token_version=token_version+1"
                : "verified_at=now()") +
              " where id=$1 and token_version=$2 returning id",
            [
              link.user_id,
              link.version,
              ...(action === "reset" ? [password] : []),
            ],
          );
          if (action === "reset" && result.rows.length) {
            await tx.query("delete from browser_sessions where user_id=$1", [
              link.user_id,
            ]);
          }
          return Boolean(result.rows.length);
        });
        if (!ok) {
          return res
            .status(422)
            .json({ error: "Invalid, expired, or already used link." });
        }
        if (action === "reset") res.clearCookie(sessionCookieName, options);
        return res.status(204).end();
      }
      if (action === "forgot" || action === "send") {
        if (!mailReady || !mailProvider || !mailOrigin || !mailFrom) {
          return res
            .status(503)
            .json({ error: "Email delivery is not configured." });
        }
        const user = action === "send" ? await current(req) : null;
        if (action === "send" && !user) {
          return res.status(401).json({ error: "Sign in required." });
        }
        const address = signup.shape.email.safeParse(
          user?.email ?? req.body?.email,
        );
        if (!address.success) {
          return res
            .status(422)
            .json({ error: "Enter a valid email address." });
        }
        if (!(await auth.allowed("links:" + address.data, 3))) {
          return res
            .status(429)
            .json({ error: "Too many email requests. Try again shortly." });
        }
        const purpose = user ? "verify" : "reset";
        const key = random();
        const row = await db.query(
          "insert into identity_actions select $1,$2,id,token_version,now()+interval '20 minutes' from users where email=$3 and " +
            (user ? "verified_at is null" : "password_hash is not null") +
            " returning digest",
          [digest(key), purpose, address.data],
        );
        res.status(202).json({ status: "accepted" });
        if (row.rows.length) {
          const subject = user
            ? "Verify your Krikbuzz Live email"
            : "Reset your Krikbuzz Live password";
          const text =
            (user
              ? "Verify your email for Krikbuzz Live: "
              : "Reset your password for Krikbuzz Live: ") +
            mailOrigin +
            "/#" +
            purpose +
            "=" +
            key +
            "\n\nThis single-use link expires in 20 minutes.";
          const result = (
            mailProvider === "brevo"
              ? mailFetch("https://api.brevo.com/v3/smtp/email", {
                  method: "POST",
                  redirect: "error",
                  signal: AbortSignal.timeout(8000),
                  headers: {
                    "Content-Type": "application/json",
                    "api-key": brevoApiKey ?? "",
                  },
                  body: JSON.stringify({
                    sender: { email: mailFrom, name: "Krikbuzz Live" },
                    to: [{ email: address.data }],
                    subject,
                    textContent: text,
                  }),
                })
              : mailFetch("https://api.resend.com/emails", {
                  method: "POST",
                  redirect: "error",
                  signal: AbortSignal.timeout(8000),
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer " + (resendApiKey ?? ""),
                  },
                  body: JSON.stringify({
                    from: mailFrom,
                    to: [address.data],
                    subject,
                    text,
                  }),
                })
          ).catch(() => null);
          const sent = await result;
          if (!sent?.ok) console.error("Account email delivery failed");
        }
        return;
      }
      return res.status(404).json({ error: "Unknown account action." });
    }
    handle().catch(next);
  });
}
