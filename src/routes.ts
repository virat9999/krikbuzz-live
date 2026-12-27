import { accounts, cookieOptions, sessionCookieName } from "./accounts.js";
import { pushConfig, registerPush } from "./push.js";
import { form } from "./form.js";
import {
  classifier,
  configuredModel,
  geminiModel,
  groqModel,
  groqModelWithMeta,
  localModel,
  type Generate,
} from "./model.js";
import { createQuotaAwareGroq, deriveQuotaBudget } from "./quota.js";
import { consumeDailyQuota, consumeMinuteQuota } from "./limits.js";
import { z } from "zod";
import { askMatch } from "./ask.js";
import { history } from "./history.js";
import { chat } from "./chat.js";
import express from "express";
import type { Database } from "./db.js";
import { identity } from "./auth.js";
import { maySimulate } from "./identity.js";
import { predict } from "./predictions.js";
import { snapshot, writeBall } from "./store.js";
export function mutations(app: express.Express, db: Database) {
  const auth = identity(db);
  app.get("/api/matches/demo/predictions/me", (req, res, next) => {
    auth
      .current(req.headers.authorization, req.headers.cookie)
      .then(async (user) => {
        if (!user) {
          res.status(401).json({ error: "Sign in required" });
          return;
        }
        res.json(await form(db, user.id));
      })
      .catch(next);
  });
  const rawGenerate = configuredModel();
  // Isolate interactive Ask/Moderation budget (120 RPD reserve) and shared RPM (12) when Gemini is active.
  const interactiveDailyLimit = Number(
    process.env.KRIK_AI_INTERACTIVE_DAILY_LIMIT || 120,
  );
  const rpmLimit = Number(process.env.KRIK_AI_RPM_LIMIT || 12);
  const groqInteractiveBudget = deriveQuotaBudget();
  const generate: Generate | undefined =
    rawGenerate && process.env.GEMINI_API_KEY
      ? async (system, input, schema, maxTokens) => {
          const rpmOk = await consumeMinuteQuota(db, "gemini-rpm", rpmLimit);
          if (!rpmOk) throw Error("Interactive AI RPM limit reached");
          const rpdOk = await consumeDailyQuota(
            db,
            "interactive",
            interactiveDailyLimit,
          );
          if (!rpdOk) throw Error("Interactive AI daily reserve exhausted");
          return rawGenerate(system, input, schema, maxTokens);
        }
      : process.env.GROQ_API_KEY
        ? createQuotaAwareGroq(
            db,
            [
              process.env.GROQ_MODEL_PRIMARY || "openai/gpt-oss-20b",
              process.env.GROQ_MODEL_FALLBACK || "openai/gpt-oss-120b",
            ].map((name) => ({
              name,
              fn: groqModelWithMeta(process.env.GROQ_API_KEY!, name),
            })),
            "interactive",
            groqInteractiveBudget,
          )
        : rawGenerate;
  // Bind chat moderation strictly to ONE reviewed model (never a fallback chain),
  // matching configuredModel() precedence so unreviewed fallbacks cannot approve messages.
  const reviewedChatModel = process.env.KRIK_REVIEWED_CHAT_MODEL;
  let moderationModelName: string | undefined;
  let moderationRaw: Generate | undefined;
  if (process.env.GEMINI_API_KEY) {
    moderationModelName = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    moderationRaw = geminiModel(
      process.env.GEMINI_API_KEY,
      moderationModelName,
    );
  } else if (process.env.GROQ_API_KEY) {
    moderationModelName =
      process.env.GROQ_MODEL_PRIMARY || "openai/gpt-oss-20b";
    moderationRaw = groqModel(process.env.GROQ_API_KEY, moderationModelName);
  } else if (process.env.OLLAMA_MODEL && process.env.KRIK_LOCAL_AI === "1") {
    moderationModelName = process.env.OLLAMA_MODEL;
    moderationRaw = localModel(moderationModelName);
  }
  const moderationGenerate: Generate | undefined =
    moderationRaw && process.env.GEMINI_API_KEY
      ? async (system, input, schema, maxTokens) => {
          const rpmOk = await consumeMinuteQuota(db, "gemini-rpm", rpmLimit);
          if (!rpmOk) throw Error("Interactive AI RPM limit reached");
          const rpdOk = await consumeDailyQuota(
            db,
            "interactive",
            interactiveDailyLimit,
          );
          if (!rpdOk) throw Error("Interactive AI daily reserve exhausted");
          return moderationRaw(system, input, schema, maxTokens);
        }
      : moderationRaw;
  const moderate =
    moderationGenerate &&
    (process.env.NODE_ENV !== "production" ||
      (Boolean(reviewedChatModel) && reviewedChatModel === moderationModelName))
      ? classifier(moderationGenerate)
      : undefined;
  app.use("/api", express.json({ limit: "8kb", inflate: false }));
  accounts(app, db, auth);
  app.post("/api/auth/revoke", (req, res, next) => {
    auth
      .current(req.headers.authorization, req.headers.cookie)
      .then(async (user) => {
        if (!user) {
          res.status(401).json({ error: "Sign in required" });
          return;
        }
        // A stale revocation must never invalidate a later session generation.
        const updated = await db.query(
          "update users set token_version=token_version+1 where id=$1 and token_version=$2 returning id",
          [user.id, user.version],
        );
        if (updated.rows.length) {
          await db.query("delete from browser_sessions where user_id=$1", [
            user.id,
          ]);
        }
        res.clearCookie(sessionCookieName, cookieOptions());
        res.status(204).end();
      })
      .catch(next);
  });
  const push = pushConfig();
  app.get("/api/push/key", (_, res) => {
    res.json({ publicKey: push?.publicKey ?? null });
  });
  const subscription: express.RequestHandler = (req, res, next) => {
    res.set("Cache-Control", "no-store");
    auth
      .current(req.headers.authorization, req.headers.cookie)
      .then(async (user) => {
        if (!user) {
          res.status(401).json({ error: "Sign in required" });
          return;
        }
        if (!push) {
          res.status(503).json({ error: "Push disabled" });
          return;
        }
        const status = await registerPush(
          db,
          push.key,
          user.id,
          req.body,
          req.method === "DELETE",
        );
        if (status === 204) res.status(204).end();
        else if (status === 201) res.status(201).json({ subscribed: true });
        else res.status(status).json({ error: "Subscription rejected" });
      })
      .catch(next);
  };
  app.post("/api/push/subscription", subscription);
  app.delete("/api/push/subscription", subscription);
  app.post(
    "/api/matches/demo/ask",
    (req, res, next) => {
      auth
        .allowed("ask:" + (req.ip ?? "local"), 20)
        .then((ok) => {
          if (!ok) {
            res.status(429).json({ error: "Rate limited" });
            return;
          }
          next();
        })
        .catch(next);
    },
    (req, res, next) => {
      const parsed = z
        .strictObject({
          question: z.string().trim().min(1).max(240),
          seq: z.int().nonnegative().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(422).json({ error: "Invalid question" });
        return;
      }
      snapshot(db)
        .then(async (head) => {
          const seq = parsed.data.seq ?? head.seq;
          if (seq > head.seq) {
            res.status(422).json({ error: "Future sequence" });
            return;
          }
          res.json(
            await askMatch(
              parsed.data.question,
              seq ? await history(db, seq) : null,
              generate,
            ),
          );
        })
        .catch(next);
    },
  );
  app.post(["/api/auth/signup", "/api/auth/login"], (req, res, next) => {
    res.set("Cache-Control", "no-store");
    auth
      .authenticate(
        req.path.toLowerCase().replace(/\/$/, "").endsWith("signup"),
        req.body,
        req.ip ?? "unknown",
      )
      .then((value) => {
        if (typeof value === "number") {
          res.status(value).json({
            error:
              value === 401
                ? "Invalid credentials"
                : value === 409
                  ? "Email unavailable"
                  : value === 429
                    ? "Rate limited"
                    : "Invalid input",
          });
          return;
        }
        res.json(value);
      })
      .catch(next);
  });
  app.post(
    [
      "/api/matches/demo/predictions",
      "/api/matches/demo/simulate",
      "/api/matches/demo/chat",
    ],
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      auth
        .current(req.headers.authorization, req.headers.cookie)
        .then(async (user) => {
          if (!user) {
            res.status(401).json({ error: "Sign in required" });
            return;
          }
          if (/\/chat\/?$/i.test(req.path)) {
            const outcome = await chat(db, user.id, req.body, moderate);
            if (typeof outcome === "number") {
              res.status(outcome).json({
                error:
                  outcome === 503
                    ? "Moderation unavailable"
                    : outcome === 429
                      ? "Slow down"
                      : "Message rejected",
              });
              return;
            }
            res.status(201).json(outcome);
            return;
          }
          if (req.path.toLowerCase().replace(/\/$/, "").endsWith("simulate")) {
            if (!maySimulate(user.role)) {
              res.status(403).json({ error: "Admin required" });
              return;
            }
            const ball = await writeBall(db, (await snapshot(db)).seq);
            if (!ball) {
              res.status(409).json({ error: "Delivery not due" });
              return;
            }
            res.json(ball);
            return;
          }
          const status = await predict(db, user.id, req.body);
          res.status(status).json(
            status === 201
              ? { state: "pending" }
              : {
                  error:
                    status === 409
                      ? "Closed or duplicate pick"
                      : "Invalid prediction",
                },
          );
        })
        .catch(next);
    },
  );
  return { postingEnabled: Boolean(moderate) };
}
