import { test } from "node:test";
import assert from "node:assert/strict";
import { localDatabase } from "./database.js";
import {
  claimInitialVisitorBurst,
  createQuotaAwareGroq,
  deriveQuotaBudget,
  parseGroqDurationMs,
  readModelUsage,
  readPresenceSession,
  reconcileModelQuota,
  reserveModelQuota,
  updateHubPresence,
  VISITOR_GRACE_MS,
} from "./quota.js";
import { adaptiveGroqStep } from "./commentary.js";
import { snapshot, writeBall } from "./store.js";
import { AuthError } from "./model.js";

async function seedBalls(
  db: Awaited<ReturnType<typeof localDatabase>>,
  n: number,
) {
  for (let i = 0; i < n; i++) {
    await db.exec(
      "update matches set next_due_at=clock_timestamp()-interval '1 second' where id='demo'",
    );
    await writeBall(db, (await snapshot(db)).seq);
  }
}

test("deriveQuotaBudget enforces exact 70/20/10 split, 20% idle cap, and 90% minute ceilings", () => {
  const b = deriveQuotaBudget();
  assert.deepEqual(b.effective, {
    rpm: 10,
    rpd: 100,
    tpm: 8000,
    tpd: 200000,
  });
  assert.equal(b.minuteRpm, 9);
  assert.equal(b.minuteTpm, 7200);
  assert.equal(b.commentaryRpd, 70);
  assert.equal(b.commentaryTpd, 140000);
  assert.equal(b.idleRpd, 14);
  assert.equal(b.idleTpd, 28000);
  assert.equal(b.interactiveRpd, 20);
  assert.equal(b.interactiveTpd, 40000);
  assert.equal(b.safetyRpd, 10);
  assert.equal(b.safetyTpd, 20000);
  // Stricter overrides always win and round down.
  const s = deriveQuotaBudget({ rpm: 5, rpd: 50, tpm: 4000, tpd: 100000 });
  assert.equal(s.minuteRpm, 4);
  assert.equal(s.minuteTpm, 3600);
  assert.equal(s.commentaryRpd, 35);
  assert.equal(s.idleRpd, 7);
  assert.equal(s.interactiveRpd, 10);
  assert.equal(s.safetyRpd, 5);
  // Parse Groq reset strings.
  assert.equal(parseGroqDurationMs("14m24s"), 864000);
  assert.equal(parseGroqDurationMs("2.355s"), 2355);
  assert.equal(parseGroqDurationMs("1h2m3s"), 3723000);
  assert.equal(parseGroqDurationMs("500ms"), 500);
});

test("presence lifecycle: 0->1 starts once, multi-visitor shares, reconnect within 60s reuses, >=60s returns idle", async (t) => {
  const db = await localDatabase();
  t.after(() => db.close());
  const t0 = 1_700_000_000_000;
  // Zero visitors -> idle
  let s = await readPresenceSession(db, VISITOR_GRACE_MS, t0);
  assert.equal(s.state, "idle");
  assert.equal(s.totalVisitors, 0);

  // First visitor on hub-1 -> active new session
  s = await updateHubPresence(db, "hub-1", 1, t0 + 1000);
  assert.equal(s.state, "active");
  assert.equal(s.totalVisitors, 1);
  assert.equal(s.initialDone, false);
  const firstSession = s.sessionId;
  assert.equal(await claimInitialVisitorBurst(db, firstSession), true);
  // Duplicate claim in same session denied
  assert.equal(await claimInitialVisitorBurst(db, firstSession), false);

  // Second visitor on hub-2 -> same session, aggregated count 2
  s = await updateHubPresence(db, "hub-2", 1, t0 + 2000);
  assert.equal(s.state, "active");
  assert.equal(s.totalVisitors, 2);
  assert.equal(s.sessionId, firstSession);
  assert.equal(s.initialDone, true);

  // Both disconnect -> enters 60s grace period
  await updateHubPresence(db, "hub-1", 0, t0 + 5000);
  s = await updateHubPresence(db, "hub-2", 0, t0 + 5000);
  assert.equal(s.state, "grace");
  assert.equal(s.totalVisitors, 0);
  assert.equal(s.sessionId, firstSession);

  // Reconnect at +30s (< 60s grace) -> continues SAME session (no duplicate initial burst)
  s = await updateHubPresence(db, "hub-1", 1, t0 + 35_000);
  assert.equal(s.state, "active");
  assert.equal(s.sessionId, firstSession);
  assert.equal(s.initialDone, true);

  // Disconnect again, wait full 60s -> returns to idle
  await updateHubPresence(db, "hub-1", 0, t0 + 40_000);
  s = await readPresenceSession(db, VISITOR_GRACE_MS, t0 + 99_999);
  assert.equal(s.state, "grace");
  s = await readPresenceSession(db, VISITOR_GRACE_MS, t0 + 100_000);
  assert.equal(s.state, "idle");
});

test("atomic request/token quota boundaries, interactive isolation, idle pacing, and concurrent dispatch", async (t) => {
  const db = await localDatabase();
  t.after(() => db.close());
  const budget = deriveQuotaBudget({
    rpm: 10,
    rpd: 10,
    tpm: 8000,
    tpd: 10000,
  });
  // 10 RPD => commentary=7, idle=1, interactive=2, safety=1
  assert.equal(budget.commentaryRpd, 7);
  assert.equal(budget.idleRpd, 1);
  assert.equal(budget.interactiveRpd, 2);
  assert.equal(budget.safetyRpd, 1);
  const now = 1_700_000_000_000;

  // Concurrent 10 commentary-active reservations -> strictly 7 admitted (never borrows interactive/safety)
  const race = await Promise.all(
    Array.from({ length: 10 }, () =>
      reserveModelQuota(db, {
        model: "openai/gpt-oss-20b",
        pool: "commentary-active",
        estimatedTokens: 500,
        budget,
        now,
      }),
    ),
  );
  assert.equal(race.filter((r) => r.ok).length, 7);
  assert.equal(race.filter((r) => !r.ok).length, 3);

  // Interactive reserve (2 req / 2000 tok) remains untouched and usable!
  const i1 = await reserveModelQuota(db, {
    model: "openai/gpt-oss-20b",
    pool: "interactive",
    estimatedTokens: 500,
    budget,
    now,
  });
  assert.equal(i1.ok, true);
  // Token boundary: 2000 interactive TPD - 500 = 1500 left, so 1600 denied
  const iTooBig = await reserveModelQuota(db, {
    model: "openai/gpt-oss-20b",
    pool: "interactive",
    estimatedTokens: 1600,
    budget,
    now,
  });
  assert.equal(iTooBig.ok, false);
  if (!iTooBig.ok) assert.equal(iTooBig.reason, "pool_tpd");

  // Reconcile actual tokens downward (500 -> 200) and record provider remaining <= safety
  if (i1.ok) {
    await reconcileModelQuota(
      db,
      i1,
      {
        kind: "ok",
        actualTokens: 200,
        headers: {
          remainingRequests: 1, // <= safetyRpd (1)
          resetRequestsMs: 60_000,
        },
      },
      now,
    );
  }
  const usage = await readModelUsage(db, "openai/gpt-oss-20b", budget, now);
  assert.equal(usage.interTok, 200);
  // Authoritative provider remaining header now blocks next request
  const blocked = await reserveModelQuota(db, {
    model: "openai/gpt-oss-20b",
    pool: "interactive",
    estimatedTokens: 100,
    budget,
    now,
  });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.equal(blocked.reason, "provider_remaining");

  // Idle pacing on fresh model
  const idle1 = await reserveModelQuota(db, {
    model: "openai/gpt-oss-120b",
    pool: "commentary-idle",
    estimatedTokens: 500,
    budget: deriveQuotaBudget(),
    now,
  });
  assert.equal(idle1.ok, true);
  const idleSoon = await reserveModelQuota(db, {
    model: "openai/gpt-oss-120b",
    pool: "commentary-idle",
    estimatedTokens: 500,
    budget: deriveQuotaBudget(),
    now: now + 60_000,
  });
  assert.equal(idleSoon.ok, false);
  if (!idleSoon.ok) assert.equal(idleSoon.reason, "idle_pacing");
});

test("createQuotaAwareGroq handles 429 cooldown, 401 auth cooldown, and malformed output without retry storm", async (t) => {
  const db = await localDatabase();
  t.after(() => db.close());
  let calls = 0;
  const gen = createQuotaAwareGroq(
    db,
    [
      {
        name: "openai/gpt-oss-20b",
        fn: async () => {
          calls++;
          const err = new Error("Groq quota exhausted") as Error & {
            providerHeaders?: { retryAfterMs?: number };
          };
          err.name = "RateLimitError";
          err.providerHeaders = { retryAfterMs: 30_000 };
          throw err;
        },
      },
      {
        name: "openai/gpt-oss-120b",
        fn: async () => {
          calls++;
          throw new AuthError("Groq authentication failed (401)");
        },
      },
    ],
    "interactive",
  );
  await assert.rejects(gen("sys", { q: 1 }, { type: "object" }, 512));
  assert.equal(calls, 2);
  // Second attempt immediately sees BOTH cooldowns -> 0 upstream calls (no retry storm!)
  await assert.rejects(gen("sys", { q: 1 }, { type: "object" }, 512));
  assert.equal(calls, 2);
});

test("adaptiveGroqStep runs initial up-to-3 recent-delivery burst once, reuses commentary, and preserves jobs on quota denial", async (t) => {
  const db = await localDatabase();
  t.after(() => db.close());
  await seedBalls(db, 6);
  const t0 = 1_700_000_000_000;
  await updateHubPresence(db, "hub-a", 1, t0);

  let seenSeqs: number[] = [];
  const res1 = await adaptiveGroqStep(
    db,
    () => async (_sys, input) => {
      const { deliveries } = input as {
        deliveries: {
          seq: number;
          batter: string;
          bowler: string;
          fact: string;
        }[];
      };
      seenSeqs = deliveries.map((d) => d.seq);
      return {
        items: deliveries.map((d) => ({
          seq: d.seq,
          line: `${d.batter} faces ${d.bowler}: ${d.fact}.`,
        })),
      };
    },
    { now: t0 + 100 },
  );
  assert.equal(res1, "stored");
  // Prioritized 3 MOST RECENT deliveries (4, 5, 6)
  assert.deepEqual(
    seenSeqs.sort((a, b) => a - b),
    [4, 5, 6],
  );

  // Quota denial leaves remaining older jobs (1, 2, 3) with attempts=0 (never abandoned!)
  const resQuota = await adaptiveGroqStep(
    db,
    () => async () => {
      throw Error("Groq quota denied (idle_pacing)");
    },
    { batchSize: 3, waitMs: 1000, now: t0 + 200 },
  );
  assert.equal(resQuota, "quota");
  const left = await db.query<{ seq: number; attempts: number }>(
    "select seq::int as seq, attempts from commentary_jobs order by seq",
  );
  assert.deepEqual(
    left.rows.map((r) => [r.seq, r.attempts]),
    [
      [1, 0],
      [2, 0],
      [3, 0],
    ],
  );

  // Invalid/malformed LLM response stores zero fabricated commentary
  const beforeC = Number(
    (await db.query<{ c: number }>("select count(*)::int as c from commentary"))
      .rows[0]!.c,
  );
  const resBad = await adaptiveGroqStep(
    db,
    () => async () => ({ garbage: true }),
    { batchSize: 3, waitMs: 1000, now: t0 + 300 },
  );
  assert.equal(resBad, "rejected");
  const afterC = Number(
    (await db.query<{ c: number }>("select count(*)::int as c from commentary"))
      .rows[0]!.c,
  );
  assert.equal(afterC, beforeC);
});
