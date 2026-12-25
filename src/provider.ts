import { z } from "zod";
import type { Database } from "./db.js";

export type DataSourceLabel =
  | "live_provider"
  | "delayed_provider"
  | "simulated"
  | "offline_cache"
  | "unavailable";

export const normalizedScoreSchema = z.object({
  inning: z.string(),
  r: z.number(),
  w: z.number(),
  o: z.number(),
});

export const normalizedFixtureSchema = z.object({
  id: z.string(),
  name: z.string(),
  teams: z.array(z.string()),
  competition: z.string(),
  format: z.string(),
  venue: z.string(),
  status: z.string(),
  state: z.enum(["live", "upcoming", "completed"]),
  scores: z.array(normalizedScoreSchema),
  startTime: z.string().nullable(),
  source: z.enum([
    "live_provider",
    "delayed_provider",
    "simulated",
    "offline_cache",
    "unavailable",
  ]),
  freshnessAt: z.string().nullable(),
  detail: z.string().nullable(),
});

export type NormalizedFixture = z.infer<typeof normalizedFixtureSchema>;

export type FixturesPayload = {
  configured: boolean;
  source: DataSourceLabel;
  fetchedAt: string | null;
  stale: boolean;
  error: string | null;
  live: NormalizedFixture[];
  upcoming: NormalizedFixture[];
  results: NormalizedFixture[];
  stats: {
    requests: number;
    cacheHits: number;
    errors: number;
  };
};

const cricApiMatchSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  matchType: z.string().optional(),
  status: z.string().optional(),
  venue: z.string().optional(),
  date: z.string().optional(),
  dateTimeGMT: z.string().optional(),
  teams: z.array(z.string()).optional(),
  series_id: z.string().optional(),
  fantasyEnabled: z.boolean().optional(),
  matchStarted: z.boolean().optional(),
  matchEnded: z.boolean().optional(),
  score: z
    .array(
      z.object({
        r: z.number().optional().default(0),
        w: z.number().optional().default(0),
        o: z.number().optional().default(0),
        inning: z.string().optional().default("Innings"),
      }),
    )
    .optional(),
});

const cricApiResponseSchema = z.object({
  status: z.string(),
  data: z.array(cricApiMatchSchema).optional(),
  reason: z.string().optional(),
});

export function normalizeCricApiFixtures(
  raw: unknown,
  fetchedAt: string,
  source: "live_provider" | "delayed_provider" = "live_provider",
) {
  const parsed = cricApiResponseSchema.safeParse(raw);
  if (!parsed.success || parsed.data.status !== "success") {
    throw Error(
      parsed.success && parsed.data.reason
        ? parsed.data.reason
        : "Invalid cricket provider payload",
    );
  }
  const items = (parsed.data.data ?? []).map((m): NormalizedFixture => {
    const state = m.matchEnded
      ? "completed"
      : m.matchStarted
        ? "live"
        : "upcoming";
    const startTime = m.dateTimeGMT
      ? m.dateTimeGMT.endsWith("Z")
        ? m.dateTimeGMT
        : m.dateTimeGMT + "Z"
      : (m.date ?? null);
    return {
      id: m.id,
      name: m.name ?? (m.teams?.join(" vs ") || "Cricket match"),
      teams: m.teams ?? [],
      competition: m.series_id ? "Provider series" : "International / League",
      format: (m.matchType ?? "Match").toUpperCase(),
      venue: m.venue ?? "Venue TBD",
      status: m.status ?? (state === "upcoming" ? "Scheduled" : "In progress"),
      state,
      scores: (m.score ?? []).map((s) => ({
        inning: s.inning,
        r: s.r,
        w: s.w,
        o: s.o,
      })),
      startTime,
      source,
      freshnessAt: fetchedAt,
      detail: null,
    };
  });
  return {
    live: items.filter((i) => i.state === "live"),
    upcoming: items.filter((i) => i.state === "upcoming"),
    results: items.filter((i) => i.state === "completed"),
  };
}

export function createProviderAdapter(
  db: Database,
  options: {
    apiKey?: string;
    baseUrl?: string;
    cacheMs?: number;
    fetchFn?: typeof fetch;
  } = {},
) {
  const apiKey = options.apiKey ?? process.env.CRICAPI_KEY;
  const baseUrl = (
    options.baseUrl ??
    process.env.CRICAPI_BASE_URL ??
    "https://api.cricapi.com/v1"
  ).replace(/\/$/, "");
  const cacheMs =
    options.cacheMs ??
    Math.max(60_000, Number(process.env.CRICAPI_CACHE_MS || 960_000));
  const dailyLimit = Math.max(
    1,
    Math.min(100, Number(process.env.CRICAPI_DAILY_LIMIT || 95)),
  );
  const doFetch = options.fetchFn ?? fetch;

  let requests = 0;
  let cacheHits = 0;
  let errors = 0;
  let backoffUntil = 0;
  let consecutiveFailures = 0;
  let inFlight: Promise<FixturesPayload> | null = null;

  function quotaKey() {
    return "quota:" + new Date().toISOString().slice(0, 10);
  }

  async function readDailyCount() {
    const row = (
      await db.query<{ payload: { count?: number } }>(
        "select payload from provider_cache where key=$1",
        [quotaKey()],
      )
    ).rows[0];
    return Number(row?.payload?.count ?? 0);
  }

  async function recordDailyCount(serverHits?: number) {
    const key = quotaKey();
    const expires = new Date(Date.now() + 48 * 3600_000).toISOString();
    const nowIso = new Date().toISOString();
    const current = await readDailyCount().catch(() => 0);
    const nextCount = Math.max(current + 1, Number(serverHits ?? 0));
    await db.query(
      `insert into provider_cache(key,source,payload,fetched_at,expires_at)
       values($1,'live_provider',$2,$3,$4)
       on conflict(key) do update set payload=$2,fetched_at=$3,expires_at=$4`,
      [key, JSON.stringify({ count: nextCount }), nowIso, expires],
    );
    return nextCount;
  }

  async function readCache() {
    const row = (
      await db.query<{
        source: DataSourceLabel;
        payload: {
          live: NormalizedFixture[];
          upcoming: NormalizedFixture[];
          results: NormalizedFixture[];
        };
        fetched_at: string | Date;
        expires_at: string | Date;
      }>(
        "select source,payload,fetched_at,expires_at from provider_cache where key='currentMatches'",
      )
    ).rows[0];
    if (!row) return null;
    return {
      source: row.source,
      payload: row.payload,
      fetchedAt: new Date(row.fetched_at).toISOString(),
      expiresAt: new Date(row.expires_at).getTime(),
    };
  }

  async function fetchFresh(): Promise<FixturesPayload> {
    const now = Date.now();
    const cached = await readCache().catch(() => null);
    if (cached && cached.expiresAt > now) {
      cacheHits++;
      return {
        configured: true,
        source: cached.source,
        fetchedAt: cached.fetchedAt,
        stale: false,
        error: null,
        ...cached.payload,
        stats: { requests, cacheHits, errors },
      };
    }
    if (now < backoffUntil) {
      return {
        configured: true,
        source: cached ? "delayed_provider" : "unavailable",
        fetchedAt: cached?.fetchedAt ?? null,
        stale: true,
        error: "Provider temporarily backed off after recent failure.",
        live: cached?.payload.live ?? [],
        upcoming: cached?.payload.upcoming ?? [],
        results: cached?.payload.results ?? [],
        stats: { requests, cacheHits, errors },
      };
    }
    const usedToday = await readDailyCount().catch(() => 0);
    if (usedToday >= dailyLimit) {
      cacheHits++;
      return {
        configured: true,
        source: cached ? "delayed_provider" : "unavailable",
        fetchedAt: cached?.fetchedAt ?? null,
        stale: true,
        error:
          "Daily cricket-provider quota reached (" +
          usedToday +
          "/" +
          dailyLimit +
          "); serving cached data.",
        live: cached?.payload.live ?? [],
        upcoming: cached?.payload.upcoming ?? [],
        results: cached?.payload.results ?? [],
        stats: { requests, cacheHits, errors },
      };
    }
    try {
      requests++;
      const url =
        baseUrl +
        "/currentMatches?apikey=" +
        encodeURIComponent(apiKey!) +
        "&offset=0";
      const response = await doFetch(url, {
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw Error("HTTP " + response.status);
      const raw = (await response.json()) as { info?: { hitsToday?: number } };
      await recordDailyCount(raw?.info?.hitsToday).catch(() => 0);
      const fetchedAt = new Date().toISOString();
      const normalized = normalizeCricApiFixtures(
        raw,
        fetchedAt,
        "live_provider",
      );
      consecutiveFailures = 0;
      backoffUntil = 0;
      await db.query(
        `insert into provider_cache(key,source,payload,fetched_at,expires_at)
         values('currentMatches','live_provider',$1,$2,$3)
         on conflict(key) do update set source='live_provider',payload=$1,fetched_at=$2,expires_at=$3`,
        [
          JSON.stringify(normalized),
          fetchedAt,
          new Date(Date.now() + cacheMs).toISOString(),
        ],
      );
      return {
        configured: true,
        source: "live_provider",
        fetchedAt,
        stale: false,
        error: null,
        ...normalized,
        stats: { requests, cacheHits, errors },
      };
    } catch {
      errors++;
      consecutiveFailures++;
      const delay = Math.min(300_000, 15_000 * 2 ** (consecutiveFailures - 1));
      backoffUntil = Date.now() + delay;
      return {
        configured: true,
        source: cached ? "delayed_provider" : "unavailable",
        fetchedAt: cached?.fetchedAt ?? null,
        stale: true,
        error: cached
          ? "Live provider unavailable; showing last cached provider snapshot."
          : "Live cricket provider is temporarily unavailable.",
        live: cached?.payload.live ?? [],
        upcoming: cached?.payload.upcoming ?? [],
        results: cached?.payload.results ?? [],
        stats: { requests, cacheHits, errors },
      };
    }
  }

  async function getFixtures(): Promise<FixturesPayload> {
    if (!apiKey) {
      return {
        configured: false,
        source: "unavailable",
        fetchedAt: null,
        stale: false,
        error: null,
        live: [],
        upcoming: [],
        results: [],
        stats: { requests, cacheHits, errors },
      };
    }
    if (!inFlight) {
      inFlight = fetchFresh().finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  }

  return { getFixtures };
}
