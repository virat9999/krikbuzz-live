import { randomUUID } from "node:crypto";
import type { Database, Queryable } from "./db.js";
import type { Generate } from "./model.js";

export interface ModelLimits {
  rpm: number;
  rpd: number;
  tpm: number;
  tpd: number;
}

export interface QuotaBudget {
  effective: ModelLimits;
  minuteRpm: number;
  minuteTpm: number;
  commentaryRpd: number;
  commentaryTpd: number;
  idleRpd: number;
  idleTpd: number;
  idleMinGapMs: number;
  interactiveRpd: number;
  interactiveTpd: number;
  safetyRpd: number;
  safetyTpd: number;
}

export type QuotaPool = "commentary-active" | "commentary-idle" | "interactive";

export interface QuotaReservation {
  ok: true;
  id: string;
  model: string;
  pool: QuotaPool;
  estimatedTokens: number;
  tsMs: number;
}

export interface QuotaDenial {
  ok: false;
  reason:
    | "auth_cooldown"
    | "rate_cooldown"
    | "rpm"
    | "tpm"
    | "rpd"
    | "tpd"
    | "pool_rpd"
    | "pool_tpd"
    | "idle_rpd"
    | "idle_tpd"
    | "idle_pacing"
    | "provider_remaining";
  retryAfterMs?: number;
}

export interface ProviderHeaders {
  remainingRequests?: number;
  remainingTokens?: number;
  resetRequestsMs?: number;
  resetTokensMs?: number;
  retryAfterMs?: number;
}

export interface PresenceSession {
  state: "idle" | "active" | "grace";
  sessionId: string;
  totalVisitors: number;
  zeroSinceMs: number;
  initialDone: boolean;
}

// Official Groq free-tier reference limits for openai/gpt-oss-20b and openai/gpt-oss-120b.
export const GROQ_REFERENCE_LIMITS: ModelLimits = {
  rpm: 10,
  rpd: 100,
  tpm: 8000,
  tpd: 200000,
};

export const VISITOR_GRACE_MS = 60_000;
export const HUB_PRESENCE_TTL_MS = 15_000;
const DAY_MS = 86_400_000;
const MIN_MS = 60_000;
const AUTH_COOLDOWN_MS = 3_600_000;

function safeModelKey(model: string): string {
  return model.replace(/[^a-zA-Z0-9._-]/g, "_");
}

/**
 * Derive exact 70/20/10 daily allocations (rounded down), 20% idle sub-budget,
 * and 90% operational minute ceilings using the lower of reference and override limits.
 */
export function deriveQuotaBudget(
  override?: Partial<ModelLimits>,
): QuotaBudget {
  const effective: ModelLimits = {
    rpm: Math.max(
      1,
      Math.floor(
        Math.min(GROQ_REFERENCE_LIMITS.rpm, override?.rpm ?? Infinity),
      ),
    ),
    rpd: Math.max(
      1,
      Math.floor(
        Math.min(GROQ_REFERENCE_LIMITS.rpd, override?.rpd ?? Infinity),
      ),
    ),
    tpm: Math.max(
      512,
      Math.floor(
        Math.min(GROQ_REFERENCE_LIMITS.tpm, override?.tpm ?? Infinity),
      ),
    ),
    tpd: Math.max(
      512,
      Math.floor(
        Math.min(GROQ_REFERENCE_LIMITS.tpd, override?.tpd ?? Infinity),
      ),
    ),
  };
  const commentaryRpd = Math.floor(effective.rpd * 0.7);
  const commentaryTpd = Math.floor(effective.tpd * 0.7);
  const interactiveRpd = Math.floor(effective.rpd * 0.2);
  const interactiveTpd = Math.floor(effective.tpd * 0.2);
  const idleRpd = Math.floor(commentaryRpd * 0.2);
  const idleTpd = Math.floor(commentaryTpd * 0.2);
  return {
    effective,
    minuteRpm: Math.max(1, Math.floor(effective.rpm * 0.9)),
    minuteTpm: Math.max(512, Math.floor(effective.tpm * 0.9)),
    commentaryRpd,
    commentaryTpd,
    idleRpd,
    idleTpd,
    idleMinGapMs: idleRpd > 0 ? Math.ceil(DAY_MS / idleRpd) : DAY_MS,
    interactiveRpd,
    interactiveTpd,
    safetyRpd: effective.rpd - commentaryRpd - interactiveRpd,
    safetyTpd: effective.tpd - commentaryTpd - interactiveTpd,
  };
}

/**
 * Parse Groq rate-limit reset strings such as "14m24s", "2.355s", "1h2m3s", or "500ms".
 */
export function parseGroqDurationMs(raw?: string | null): number | undefined {
  if (!raw) return undefined;
  const s = raw.trim();
  if (!s) return undefined;
  const asNum = Number(s);
  if (Number.isFinite(asNum) && asNum >= 0) {
    return Math.min(DAY_MS, Math.ceil(asNum * 1000));
  }
  let total = 0;
  let matched = false;
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/gi)) {
    matched = true;
    const val = Number(m[1]);
    const unit = m[2]!.toLowerCase();
    if (unit === "ms") total += val;
    else if (unit === "s") total += val * 1000;
    else if (unit === "m") total += val * 60_000;
    else if (unit === "h") total += val * 3_600_000;
  }
  if (!matched || !Number.isFinite(total)) return undefined;
  return Math.min(DAY_MS, Math.ceil(total));
}

export function extractProviderHeaders(
  headers: Headers | Record<string, string | undefined>,
): ProviderHeaders {
  const get = (k: string): string | undefined => {
    if (headers instanceof Headers) return headers.get(k) ?? undefined;
    const found = Object.entries(headers).find(
      ([hk]) => hk.toLowerCase() === k.toLowerCase(),
    );
    return found?.[1];
  };
  const num = (v?: string) => {
    if (v === undefined) return undefined;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined;
  };
  const retryRaw = get("retry-after");
  let retryAfterMs = parseGroqDurationMs(retryRaw);
  if (retryAfterMs === undefined && retryRaw) {
    const dt = Date.parse(retryRaw);
    if (Number.isFinite(dt)) {
      retryAfterMs = Math.min(DAY_MS, Math.max(0, dt - Date.now()));
    }
  }
  return {
    remainingRequests: num(get("x-ratelimit-remaining-requests")),
    remainingTokens: num(get("x-ratelimit-remaining-tokens")),
    resetRequestsMs: parseGroqDurationMs(get("x-ratelimit-reset-requests")),
    resetTokensMs: parseGroqDurationMs(get("x-ratelimit-reset-tokens")),
    retryAfterMs,
  };
}

/**
 * Conservative pre-dispatch token estimate.
 * Groq counts reasoning tokens inside completion_tokens <= max_tokens.
 */
export function estimateTokens(
  system: string,
  input: unknown,
  maxOutputTokens: number,
): number {
  const promptChars = system.length + JSON.stringify(input).length;
  return (
    Math.ceil(promptChars / 3) + Math.max(512, Math.min(4096, maxOutputTokens))
  );
}

async function lockKey(tx: Queryable, key: string, ttlSeconds: number) {
  await tx.query(
    "insert into request_budgets(subject,expires_at) values($1,clock_timestamp()+$2 * interval '1 second') on conflict(subject) do update set expires_at=clock_timestamp()+$2 * interval '1 second'",
    [key, ttlSeconds],
  );
  await tx.query(
    "select subject from request_budgets where subject=$1 for update",
    [key],
  );
}

function parseEntry(subject: string): {
  model: string;
  pool: QuotaPool;
  tsMs: number;
  tokens: number;
  id: string;
} | null {
  const parts = subject.split(":");
  if (parts.length !== 6 || parts[0] !== "ai-tok") return null;
  const [, model, pool, tsRaw, tokRaw, id] = parts;
  if (
    pool !== "commentary-active" &&
    pool !== "commentary-idle" &&
    pool !== "interactive"
  )
    return null;
  const tsMs = Number(tsRaw);
  const tokens = Number(tokRaw);
  if (!Number.isFinite(tsMs) || !Number.isFinite(tokens) || !id || !model)
    return null;
  return { model, pool, tsMs, tokens, id };
}

/**
 * Atomically check cooldowns, provider-reported limits, rolling RPM/TPM/RPD/TPD,
 * exact 70/20/10 pools, and idle 20% + pacing rules before inserting a durable reservation.
 */
export async function reserveModelQuota(
  db: Database,
  opts: {
    model: string;
    pool: QuotaPool;
    estimatedTokens: number;
    budget?: QuotaBudget;
    now?: number;
  },
): Promise<QuotaReservation | QuotaDenial> {
  const modelKey = safeModelKey(opts.model);
  const budget = opts.budget ?? deriveQuotaBudget();
  const now = opts.now ?? Date.now();
  const est = Math.max(1, Math.ceil(opts.estimatedTokens));

  return db.transaction(async (tx) => {
    await lockKey(tx, `ai-lock:${modelKey}`, 3600);

    // Prune expired AI rows for this model.
    await tx.query(
      "delete from request_budgets where expires_at<=clock_timestamp() and (subject like $1 or subject like $2 or subject like $3)",
      [`ai-tok:${modelKey}:%`, `ai-cd:${modelKey}:%`, `ai-hdr:${modelKey}:%`],
    );

    // Check active auth or 429 cooldowns.
    const cdRows = await tx.query<{ subject: string }>(
      "select subject from request_budgets where subject like $1",
      [`ai-cd:${modelKey}:%`],
    );
    for (const r of cdRows.rows) {
      const parts = r.subject.split(":");
      const kind = parts[2];
      const untilMs = Number(parts[3]);
      if (Number.isFinite(untilMs) && untilMs > now) {
        return {
          ok: false,
          reason: kind === "auth" ? "auth_cooldown" : "rate_cooldown",
          retryAfterMs: untilMs - now,
        };
      }
    }

    // Read active durable reservations in the rolling 24h window.
    const tokRows = await tx.query<{ subject: string }>(
      "select subject from request_budgets where subject like $1",
      [`ai-tok:${modelKey}:%`],
    );
    let dayReq = 0,
      dayTok = 0,
      minReq = 0,
      minTok = 0;
    let commReq = 0,
      commTok = 0,
      idleReq = 0,
      idleTok = 0,
      lastIdleMs = 0;
    let interReq = 0,
      interTok = 0;
    for (const r of tokRows.rows) {
      const e = parseEntry(r.subject);
      if (!e || now - e.tsMs >= DAY_MS) continue;
      dayReq++;
      dayTok += e.tokens;
      if (now - e.tsMs < MIN_MS) {
        minReq++;
        minTok += e.tokens;
      }
      if (e.pool === "commentary-active") {
        commReq++;
        commTok += e.tokens;
      } else if (e.pool === "commentary-idle") {
        commReq++;
        commTok += e.tokens;
        idleReq++;
        idleTok += e.tokens;
        if (e.tsMs > lastIdleMs) lastIdleMs = e.tsMs;
      } else {
        interReq++;
        interTok += e.tokens;
      }
    }

    // Enforce operational 90% minute ceilings.
    if (minReq + 1 > budget.minuteRpm)
      return { ok: false, reason: "rpm", retryAfterMs: 10_000 };
    if (minTok + est > budget.minuteTpm)
      return { ok: false, reason: "tpm", retryAfterMs: 15_000 };

    // Enforce total usable daily cap (90%: never touch 10% safety headroom).
    const maxUsableRpd = budget.commentaryRpd + budget.interactiveRpd;
    const maxUsableTpd = budget.commentaryTpd + budget.interactiveTpd;
    if (dayReq + 1 > maxUsableRpd)
      return { ok: false, reason: "rpd", retryAfterMs: 60_000 };
    if (dayTok + est > maxUsableTpd)
      return { ok: false, reason: "tpd", retryAfterMs: 60_000 };

    // Enforce strict 70/20 pool isolation and idle 20% + pacing sub-budget.
    if (opts.pool === "interactive") {
      if (interReq + 1 > budget.interactiveRpd)
        return { ok: false, reason: "pool_rpd", retryAfterMs: 60_000 };
      if (interTok + est > budget.interactiveTpd)
        return { ok: false, reason: "pool_tpd", retryAfterMs: 60_000 };
    } else {
      if (commReq + 1 > budget.commentaryRpd)
        return { ok: false, reason: "pool_rpd", retryAfterMs: 60_000 };
      if (commTok + est > budget.commentaryTpd)
        return { ok: false, reason: "pool_tpd", retryAfterMs: 60_000 };
      if (opts.pool === "commentary-idle") {
        if (idleReq + 1 > budget.idleRpd)
          return { ok: false, reason: "idle_rpd", retryAfterMs: 60_000 };
        if (idleTok + est > budget.idleTpd)
          return { ok: false, reason: "idle_tpd", retryAfterMs: 60_000 };
        if (lastIdleMs > 0 && now - lastIdleMs < budget.idleMinGapMs) {
          return {
            ok: false,
            reason: "idle_pacing",
            retryAfterMs: budget.idleMinGapMs - (now - lastIdleMs),
          };
        }
      }
    }

    // Authoritative provider remaining headers (min of local vs provider).
    const hdrRows = await tx.query<{ subject: string }>(
      "select subject from request_budgets where subject like $1",
      [`ai-hdr:${modelKey}:%`],
    );
    for (const r of hdrRows.rows) {
      const parts = r.subject.split(":");
      const remReq = Number(parts[2]);
      const remTok = Number(parts[3]);
      const reqResetAt = Number(parts[4]);
      const tokResetAt = Number(parts[5]);
      // Reserve safety headroom (10%) even when reading provider remaining.
      if (
        Number.isFinite(remReq) &&
        Number.isFinite(reqResetAt) &&
        reqResetAt > now &&
        remReq <= budget.safetyRpd
      ) {
        return {
          ok: false,
          reason: "provider_remaining",
          retryAfterMs: Math.min(300_000, reqResetAt - now),
        };
      }
      if (
        Number.isFinite(remTok) &&
        Number.isFinite(tokResetAt) &&
        tokResetAt > now &&
        remTok < est
      ) {
        return {
          ok: false,
          reason: "provider_remaining",
          retryAfterMs: Math.min(60_000, tokResetAt - now),
        };
      }
    }

    const id = randomUUID().replace(/-/g, "").slice(0, 16);
    const subject = `ai-tok:${modelKey}:${opts.pool}:${now}:${est}:${id}`;
    await tx.query(
      "insert into request_budgets(subject,expires_at) values($1,clock_timestamp()+interval '24 hours')",
      [subject],
    );
    return {
      ok: true,
      id,
      model: opts.model,
      pool: opts.pool,
      estimatedTokens: est,
      tsMs: now,
    };
  });
}

export async function reconcileModelQuota(
  db: Database,
  reservation: QuotaReservation,
  outcome:
    | { kind: "ok"; actualTokens?: number; headers?: ProviderHeaders }
    | { kind: "rate_limited"; headers?: ProviderHeaders }
    | { kind: "auth_error" }
    | { kind: "error" },
  now = Date.now(),
): Promise<void> {
  const modelKey = safeModelKey(reservation.model);
  await db.transaction(async (tx) => {
    await lockKey(tx, `ai-lock:${modelKey}`, 3600);
    if (outcome.kind === "ok") {
      if (
        outcome.actualTokens !== undefined &&
        Number.isFinite(outcome.actualTokens) &&
        outcome.actualTokens >= 0
      ) {
        const actual = Math.ceil(outcome.actualTokens);
        const oldSubject = `ai-tok:${modelKey}:${reservation.pool}:${reservation.tsMs}:${reservation.estimatedTokens}:${reservation.id}`;
        const newSubject = `ai-tok:${modelKey}:${reservation.pool}:${reservation.tsMs}:${actual}:${reservation.id}`;
        await tx.query(
          "update request_budgets set subject=$2 where subject=$1",
          [oldSubject, newSubject],
        );
      }
      if (outcome.headers) {
        const h = outcome.headers;
        const reqResetAt = now + (h.resetRequestsMs ?? 60_000);
        const tokResetAt = now + (h.resetTokensMs ?? 60_000);
        await tx.query("delete from request_budgets where subject like $1", [
          `ai-hdr:${modelKey}:%`,
        ]);
        const hdrSub = `ai-hdr:${modelKey}:${h.remainingRequests ?? -1}:${h.remainingTokens ?? -1}:${reqResetAt}:${tokResetAt}`;
        await tx.query(
          "insert into request_budgets(subject,expires_at) values($1,clock_timestamp()+interval '24 hours') on conflict do nothing",
          [hdrSub],
        );
      }
    } else if (outcome.kind === "rate_limited") {
      const waitMs = Math.max(
        10_000,
        outcome.headers?.retryAfterMs ??
          outcome.headers?.resetTokensMs ??
          outcome.headers?.resetRequestsMs ??
          60_000,
      );
      const untilMs = now + Math.min(DAY_MS, waitMs);
      await tx.query("delete from request_budgets where subject like $1", [
        `ai-cd:${modelKey}:rate:%`,
      ]);
      await tx.query(
        "insert into request_budgets(subject,expires_at) values($1,clock_timestamp()+$2 * interval '1 second') on conflict do nothing",
        [`ai-cd:${modelKey}:rate:${untilMs}`, Math.ceil(waitMs / 1000) + 5],
      );
    } else if (outcome.kind === "auth_error") {
      const untilMs = now + AUTH_COOLDOWN_MS;
      await tx.query("delete from request_budgets where subject like $1", [
        `ai-cd:${modelKey}:auth:%`,
      ]);
      await tx.query(
        "insert into request_budgets(subject,expires_at) values($1,clock_timestamp()+interval '1 hour') on conflict do nothing",
        [`ai-cd:${modelKey}:auth:${untilMs}`],
      );
    }
    // outcome.kind === "error" leaves the conservative reservation intact.
  });
}

/**
 * Snapshot current durable usage for a model (used for batch sizing and observability).
 */
export async function readModelUsage(
  db: Database,
  model: string,
  budget = deriveQuotaBudget(),
  now = Date.now(),
) {
  const modelKey = safeModelKey(model);
  const rows = await db.query<{ subject: string }>(
    "select subject from request_budgets where subject like $1 or subject like $2",
    [`ai-tok:${modelKey}:%`, `ai-hdr:${modelKey}:%`],
  );
  let dayReq = 0,
    dayTok = 0,
    commReq = 0,
    commTok = 0,
    idleReq = 0,
    idleTok = 0,
    interReq = 0,
    interTok = 0,
    minTok = 0;
  let lastIdleMs = 0;
  for (const r of rows.rows) {
    const e = parseEntry(r.subject);
    if (!e || now - e.tsMs >= DAY_MS) continue;
    dayReq++;
    dayTok += e.tokens;
    if (now - e.tsMs < MIN_MS) minTok += e.tokens;
    if (e.pool === "commentary-active") {
      commReq++;
      commTok += e.tokens;
    } else if (e.pool === "commentary-idle") {
      commReq++;
      commTok += e.tokens;
      idleReq++;
      idleTok += e.tokens;
      if (e.tsMs > lastIdleMs) lastIdleMs = e.tsMs;
    } else {
      interReq++;
      interTok += e.tokens;
    }
  }
  return {
    dayReq,
    dayTok,
    commReq,
    commTok,
    idleReq,
    idleTok,
    interReq,
    interTok,
    minTok,
    lastIdleMs,
    remainingMinuteTok: Math.max(0, budget.minuteTpm - minTok),
    remainingCommentaryTok: Math.max(0, budget.commentaryTpd - commTok),
    remainingIdleTok: Math.max(0, budget.idleTpd - idleTok),
    remainingInteractiveTok: Math.max(0, budget.interactiveTpd - interTok),
  };
}

/**
 * Publish one hub's valid accepted demo WebSocket peer count.
 */
export async function updateHubPresence(
  db: Database,
  instanceId: string,
  validDemoPeers: number,
  now = Date.now(),
): Promise<PresenceSession> {
  const safeId = instanceId.replace(/[^a-zA-Z0-9-]/g, "");
  const count = Math.max(0, Math.floor(validDemoPeers));
  await db.transaction(async (tx) => {
    await lockKey(tx, "ai-lock:presence", 3600);
    await tx.query("delete from request_budgets where subject like $1", [
      `ai-hub:${safeId}:%`,
    ]);
    if (count > 0) {
      await tx.query(
        "insert into request_budgets(subject,expires_at) values($1,clock_timestamp()+$2 * interval '1 second')",
        [
          `ai-hub:${safeId}:${count}`,
          Math.ceil(HUB_PRESENCE_TTL_MS / 1000) + 1,
        ],
      );
    }
  });
  return readPresenceSession(db, VISITOR_GRACE_MS, now);
}

export async function clearHubPresence(
  db: Database,
  instanceId: string,
): Promise<void> {
  const safeId = instanceId.replace(/[^a-zA-Z0-9-]/g, "");
  await db.query("delete from request_budgets where subject like $1", [
    `ai-hub:${safeId}:%`,
  ]);
}

function parseSession(
  subject: string,
): Omit<PresenceSession, "totalVisitors"> | null {
  const parts = subject.split(":");
  if (parts.length !== 6 || parts[0] !== "ai-session" || parts[1] !== "demo")
    return null;
  const [, , state, sessionId, zeroRaw, initRaw] = parts;
  if (state !== "idle" && state !== "active" && state !== "grace") return null;
  const zeroSinceMs = Number(zeroRaw);
  const initialDone = initRaw === "1";
  if (!sessionId || !Number.isFinite(zeroSinceMs)) return null;
  return { state, sessionId, zeroSinceMs, initialDone };
}

/**
 * Aggregate live valid demo WS counts across all active hubs and manage the
 * global visitor-priority session with exact 60-second disconnect grace period.
 */
export async function readPresenceSession(
  db: Database,
  graceMs = VISITOR_GRACE_MS,
  now = Date.now(),
): Promise<PresenceSession> {
  return db.transaction(async (tx) => {
    await lockKey(tx, "ai-lock:presence", 3600);
    await tx.query(
      "delete from request_budgets where expires_at<=clock_timestamp() and subject like 'ai-hub:%'",
    );
    const hubs = await tx.query<{ subject: string }>(
      "select subject from request_budgets where subject like 'ai-hub:%'",
    );
    let totalVisitors = 0;
    for (const r of hubs.rows) {
      const n = Number(r.subject.split(":")[2]);
      if (Number.isFinite(n) && n > 0) totalVisitors += n;
    }

    const sRows = await tx.query<{ subject: string }>(
      "select subject from request_budgets where subject like 'ai-session:demo:%'",
    );
    const cur = sRows.rows[0] ? parseSession(sRows.rows[0].subject) : null;

    let next: Omit<PresenceSession, "totalVisitors">;
    if (totalVisitors > 0) {
      if (!cur || cur.state === "idle") {
        // 0 -> >=1 transition: start a brand-new global visitor-priority session.
        next = {
          state: "active",
          sessionId: randomUUID().replace(/-/g, "").slice(0, 12),
          zeroSinceMs: 0,
          initialDone: false,
        };
      } else {
        // Already active or reconnected within 60s grace: continue the SAME session.
        next = { ...cur, state: "active", zeroSinceMs: 0 };
      }
    } else if (!cur || cur.state === "idle") {
      next = {
        state: "idle",
        sessionId: cur?.sessionId ?? "none",
        zeroSinceMs: 0,
        initialDone: false,
      };
    } else if (cur.state === "active") {
      // First instant count dropped to zero: start 60-second grace period.
      next = { ...cur, state: "grace", zeroSinceMs: now };
    } else if (now - cur.zeroSinceMs >= graceMs) {
      // Zero continuously for >= 60s: return to idle processing.
      next = {
        state: "idle",
        sessionId: "none",
        zeroSinceMs: 0,
        initialDone: false,
      };
    } else {
      next = cur;
    }

    const nextSub = `ai-session:demo:${next.state}:${next.sessionId}:${next.zeroSinceMs}:${next.initialDone ? 1 : 0}`;
    if (sRows.rows[0]?.subject !== nextSub) {
      await tx.query(
        "delete from request_budgets where subject like 'ai-session:demo:%'",
      );
      await tx.query(
        "insert into request_budgets(subject,expires_at) values($1,clock_timestamp()+interval '24 hours')",
        [nextSub],
      );
    }
    return { ...next, totalVisitors };
  });
}

/**
 * Atomically claim the single initial up-to-3-delivery priority burst
 * for a global visitor-priority session. Never runs twice per session.
 */
export async function claimInitialVisitorBurst(
  db: Database,
  sessionId: string,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lockKey(tx, "ai-lock:presence", 3600);
    const sRows = await tx.query<{ subject: string }>(
      "select subject from request_budgets where subject like 'ai-session:demo:%'",
    );
    const cur = sRows.rows[0] ? parseSession(sRows.rows[0].subject) : null;
    if (
      !cur ||
      cur.state === "idle" ||
      cur.sessionId !== sessionId ||
      cur.initialDone
    )
      return false;
    const nextSub = `ai-session:demo:${cur.state}:${cur.sessionId}:${cur.zeroSinceMs}:1`;
    await tx.query(
      "delete from request_budgets where subject like 'ai-session:demo:%'",
    );
    await tx.query(
      "insert into request_budgets(subject,expires_at) values($1,clock_timestamp()+interval '24 hours')",
      [nextSub],
    );
    return true;
  });
}

/**
 * Build a quota-aware Generate wrapper over ordered Groq models (primary -> fallback)
 * that reserves durably before dispatch, reconciles actual tokens/headers after,
 * handles 401/403/429 without retry storms, and never borrows from reserved pools.
 */
export function createQuotaAwareGroq(
  db: Database,
  models: {
    name: string;
    fn: (
      sys: string,
      input: unknown,
      schema: unknown,
      maxTokens: number,
    ) => Promise<{
      data: unknown;
      totalTokens?: number;
      headers?: ProviderHeaders;
    }>;
  }[],
  pool: QuotaPool,
  budget?: QuotaBudget,
): Generate {
  return async (system, input, schema, maxTokens = 512) => {
    const cappedMax = Math.min(4096, Math.max(512, maxTokens));
    const est = estimateTokens(system, input, cappedMax);
    let lastError: unknown = Error("Groq quota unavailable");
    for (const m of models) {
      const res = await reserveModelQuota(db, {
        model: m.name,
        pool,
        estimatedTokens: est,
        budget,
      });
      if (!res.ok) {
        lastError = Error(`Groq quota denied (${res.reason})`);
        continue;
      }
      try {
        const out = await m.fn(system, input, schema, cappedMax);
        await reconcileModelQuota(db, res, {
          kind: "ok",
          actualTokens: out.totalTokens,
          headers: out.headers,
        });
        return out.data;
      } catch (err) {
        const msg = String((err as Error)?.message ?? err);
        const name = (err as Error)?.name ?? "";
        const errHeaders = (err as { providerHeaders?: ProviderHeaders })
          ?.providerHeaders;
        if (name === "AuthError" || /auth|401|403/i.test(msg)) {
          await reconcileModelQuota(db, res, { kind: "auth_error" });
        } else if (name === "RateLimitError" || /429|quota/i.test(msg)) {
          await reconcileModelQuota(db, res, {
            kind: "rate_limited",
            headers: errHeaders,
          });
        } else {
          await reconcileModelQuota(db, res, { kind: "error" });
        }
        lastError = err;
      }
    }
    throw lastError;
  };
}
