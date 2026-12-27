import { computeAnalytics } from "./analytics.js";
import { createProviderAdapter } from "./provider.js";
import { access } from "node:fs/promises";
import { secure } from "./security.js";
import { messages } from "./chat.js";
import { history } from "./history.js";
import { mutations } from "./routes.js";
import { leaderboard } from "./predictions.js";
import express from "express";
import type { Database } from "./db.js";
import { once } from "node:events";
import { page, snapshot } from "./store.js";
export function cursor(url: URL, high: number) {
  const values = url.searchParams.getAll("since");
  if (!values.length) return 0;
  const raw = values[0]!;
  if (values.length !== 1 || !/^(0|[1-9]\d*)$/.test(raw) || Number(raw) > high)
    return null;
  return Number(raw);
}
export function createApp(db?: Database) {
  const app = express();
  app.disable("x-powered-by");
  secure(app);
  app.get("/api/health", (_, res) => {
    res.json({ status: "ok" });
  });
  app.get("/api/ready", async (_, res) => {
    try {
      if (!db) throw Error("Missing database");
      const status = await db.query(
        "select next_due_at>clock_timestamp()-interval '5 seconds' as fresh from matches where id='demo'",
      );
      if (status.rows[0]?.fresh !== true) throw Error("Stalled simulator");
      res.json({ status: "ready" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });
  if (db) {
    const { postingEnabled } = mutations(app, db);
    const provider = createProviderAdapter(db);
    app.get("/api/fixtures", (_req, res, next) => {
      Promise.all([provider.getFixtures(), snapshot(db)])
        .then(([real, demo]) => {
          const teams =
            demo.score.innings === 2
              ? ["Deccan Hawks", "Coastal Kings"]
              : ["Coastal Kings", "Deccan Hawks"];
          res.json({
            provider: real,
            simulated: [
              {
                id: "demo",
                name: teams[0] + " vs " + teams[1],
                teams,
                competition: "Krikbuzz Simulated T20",
                format: "T20",
                venue: "Krikbuzz Virtual Oval",
                status:
                  demo.score.innings === 1
                    ? "1st innings · " +
                      demo.score.runs +
                      "/" +
                      demo.score.wickets
                    : "2nd innings · Target " + demo.score.target,
                state: "live",
                scores: [
                  {
                    inning: teams[0] + " Innings " + demo.score.innings,
                    r: demo.score.runs,
                    w: demo.score.wickets,
                    o: Number(
                      Math.floor(demo.score.legal / 6) +
                        "." +
                        (demo.score.legal % 6),
                    ),
                  },
                ],
                startTime: null,
                source: "simulated",
                freshnessAt: new Date().toISOString(),
                detail: "Game " + demo.score.game + " · seq #" + demo.seq,
              },
            ],
          });
        })
        .catch(next);
    });
    app.get("/api/matches/demo/results", (_req, res, next) => {
      db.query(
        'select game,source,team_a as "teamA",team_b as "teamB",competition,venue,format,innings1_score as "innings1Score",innings2_score as "innings2Score",outcome,margin,completed_at as "completedAt",final_seq::float8 as seq from match_results where match_id=\'demo\' order by game desc limit 30',
      )
        .then((r) => res.json({ results: r.rows }))
        .catch(next);
    });
    app.get("/api/matches/demo/analytics", (req, res, next) => {
      snapshot(db)
        .then(async (head) => {
          const requested = req.query.seq;
          const seq = requested === undefined ? head.seq : Number(requested);
          if (
            !Number.isSafeInteger(seq) ||
            seq < 0 ||
            seq > head.seq ||
            (requested !== undefined && String(seq) !== String(requested))
          ) {
            res.status(422).json({ error: "Invalid sequence" });
            return;
          }
          if (seq === 0) {
            res.json({
              seq: 0,
              game: head.score.game,
              innings: head.score.innings,
              ...computeAnalytics(head.score, []),
            });
            return;
          }
          const h = await history(db, seq);
          if (!h) {
            res.status(404).json({ error: "Unknown delivery" });
            return;
          }
          res.json({
            seq: h.seq,
            game: h.score.game,
            innings: h.score.innings,
            ...computeAnalytics(h.score, h.plays),
          });
        })
        .catch(next);
    });
    app.get("/api/matches/demo/summaries", (_, res, next) => {
      db.query(
        "select game,innings,final_seq::float8 as seq,highlights from innings_summaries where match_id='demo' and highlights is not null order by game desc,innings desc limit 10",
      )
        .then((r) => res.json({ summaries: r.rows }))
        .catch(next);
    });
    const configured = Boolean(
      (process.env.OLLAMA_MODEL && process.env.KRIK_LOCAL_AI === "1") ||
        process.env.GEMINI_API_KEY ||
        process.env.GROQ_API_KEY,
    );
    app.get("/api/matches/demo/chat", (req, res, next) => {
      const before = req.query.before;
      if (
        before !== undefined &&
        (typeof before !== "string" ||
          !/^[1-9][0-9]{0,18}$/.test(before) ||
          BigInt(before) > 9223372036854775807n)
      ) {
        res.status(422).json({ error: "Invalid message cursor" });
        return;
      }
      messages(db, undefined, before)
        .then((items) =>
          res.json({ messages: items, configured: postingEnabled }),
        )
        .catch(next);
    });
    app.get("/api/matches/demo/commentary/:seq?", (req, res, next) => {
      const raw = req.params.seq ?? req.query.ids;
      const ids = typeof raw === "string" ? raw.split(",") : [];
      if (
        !ids.length ||
        ids.length > 32 ||
        (req.params.seq && ids.length !== 1) ||
        ids.some(
          (x) =>
            !Number.isSafeInteger(Number(x)) ||
            Number(x) < 1 ||
            String(Number(x)) !== x,
        ) ||
        new Set(ids).size !== ids.length
      ) {
        res.status(422).json({ error: "Invalid sequence" });
        return;
      }
      db.query(
        `select b.seq::float8 as seq,c.line,
          (j.seq is not null and (j.attempts<5 or (j.lease is not null and j.available_at>statement_timestamp()))) as pending
          from balls b left join commentary c using(match_id,seq)
          left join commentary_jobs j using(match_id,seq)
          where b.match_id='demo' and b.seq=any($1::bigint[]) order by b.seq`,
        [ids.map(Number)],
      )
        .then((r) => {
          if (r.rows.length !== ids.length)
            res.status(404).json({ error: "Unknown delivery" });
          else if (req.params.seq) res.json({ ...r.rows[0], configured });
          else res.json({ lines: r.rows, configured });
        })
        .catch(next);
    });
    app.get("/api/matches/demo/history/:seq", (req, res, next) => {
      const id = Number(req.params.seq);
      if (
        !Number.isSafeInteger(id) ||
        id < 1 ||
        String(id) !== req.params.seq
      ) {
        res.status(422).json({ error: "Invalid sequence" });
        return;
      }
      history(db, id)
        .then((h) => {
          if (h) res.json(h);
          else res.status(404).json({ error: "Unknown delivery" });
        })
        .catch(next);
    });
    app.get("/api/matches/demo/leaderboard", (_, res, next) => {
      leaderboard(db)
        .then((rows) => res.json({ leaderboard: rows }))
        .catch(next);
    });
    app.get("/api/matches", (_req, res, next) => {
      snapshot(db)
        .then((state) => res.json({ matches: [state] }))
        .catch(next);
    });
    app.get("/api/matches/demo/snapshot", (_req, res, next) => {
      snapshot(db)
        .then((state) => res.json(state))
        .catch(next);
    });
    app.get("/api/matches/demo/balls", (req, res, next) => {
      async function replay() {
        const { seq } = await snapshot(db!);
        let since = cursor(new URL(req.originalUrl, "http://localhost"), seq);
        if (since === null) {
          res.status(422).json({ error: "Invalid cursor" });
          return;
        }
        res.type("json").write('{"balls":[');
        let first = true;
        while (since < seq && !res.destroyed) {
          const rows = await page(db!, since, seq);
          if (!rows.length) throw Error("Missing committed ball");
          const part =
            (first ? "" : ",") + rows.map((b) => JSON.stringify(b)).join(",");
          first = false;
          since += rows.length;
          if (!res.write(part))
            await once(res, "drain", { signal: AbortSignal.timeout(10000) });
        }
        res.end("]}");
      }
      replay().catch(next);
    });
    // Only prebuilt public bundles have alternate representations.
    app.get(/^\/assets\/[a-zA-Z0-9_-]+\.(js|css)$/, (req, res, next) => {
      res.vary("Accept-Encoding");
      const encoding = req.acceptsEncodings("br", "gzip", "identity");
      if (!encoding) return res.sendStatus(406);
      if (encoding === "identity") return next();
      const file = "dist/web" + req.path + (encoding === "br" ? ".br" : ".gz");
      access(file).then(
        () => {
          res.type(req.path.endsWith(".js") ? "js" : "css");
          res.set("Content-Encoding", encoding);
          res.sendFile(file, { root: process.cwd(), acceptRanges: false });
        },
        () => next(),
      );
    });
    app.use(express.static("dist/web", { index: "index.html" }));
    // Serve SPA shell only for approved client routes; unknown/private paths remain 404.
    app.get(
      /^\/(?:live|upcoming|results|analytics|catch-up|time-machine|pulse|ask|predictions|leaderboard|fan-zone|profile|login|register|signup|forgot-password|match\/[a-zA-Z0-9_-]+)\/?$/,
      (_req, res) => {
        res.sendFile("dist/web/index.html", { root: process.cwd() });
      },
    );
  }
  app.use((_, res) => {
    res.status(404).json({ error: "Not found" });
  });
  const failure: express.ErrorRequestHandler = (_error, _req, res, _next) => {
    if (res.headersSent) return _next(_error);
    if (_error instanceof URIError) {
      res.status(400).json({ error: "Malformed URL" });
      return;
    }
    if ([400, 413, 415].includes(_error?.status)) {
      res.status(_error.status).json({ error: "Invalid request body" });
      return;
    }
    res.status(500).json({ error: "Server error" });
  };
  app.use(failure);
  return app;
}
export const app = createApp();
