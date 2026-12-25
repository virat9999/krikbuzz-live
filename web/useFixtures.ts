import { useState, useEffect, useCallback } from "react";
import { z } from "zod";

const fixtureSchema = z.object({
  id: z.string(),
  name: z.string(),
  teams: z.array(z.string()),
  competition: z.string(),
  format: z.string(),
  venue: z.string(),
  status: z.string(),
  state: z.enum(["live", "upcoming", "completed"]),
  scores: z.array(
    z.object({
      inning: z.string(),
      r: z.number(),
      w: z.number(),
      o: z.number(),
    }),
  ),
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

export type FixtureItem = z.infer<typeof fixtureSchema>;

const fixturesResponseSchema = z.object({
  provider: z.object({
    configured: z.boolean(),
    source: z.enum([
      "live_provider",
      "delayed_provider",
      "simulated",
      "offline_cache",
      "unavailable",
    ]),
    fetchedAt: z.string().nullable(),
    stale: z.boolean(),
    error: z.string().nullable(),
    live: z.array(fixtureSchema),
    upcoming: z.array(fixtureSchema),
    results: z.array(fixtureSchema),
    stats: z.object({
      requests: z.number(),
      cacheHits: z.number(),
      errors: z.number(),
    }),
  }),
  simulated: z.array(fixtureSchema),
});

export type FixturesData = z.infer<typeof fixturesResponseSchema>;

const resultRowSchema = z.object({
  game: z.number(),
  source: z.enum(["simulated", "live_provider", "delayed_provider"]),
  teamA: z.string(),
  teamB: z.string(),
  competition: z.string(),
  venue: z.string(),
  format: z.string(),
  innings1Score: z.string().nullable(),
  innings2Score: z.string().nullable(),
  outcome: z.string(),
  margin: z.string().nullable(),
  completedAt: z.string(),
  seq: z.number().nullable(),
});

export type MatchResultRow = z.infer<typeof resultRowSchema>;

export function useFixtures(refreshKey?: number) {
  const [fixtures, setFixtures] = useState<FixturesData | null>(null);
  const [results, setResults] = useState<MatchResultRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      const [fRes, rRes] = await Promise.all([
        fetch("/api/fixtures", {
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        }),
        fetch("/api/matches/demo/results", {
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        }),
      ]);
      if (fRes.ok) {
        setFixtures(fixturesResponseSchema.parse(await fRes.json()));
        setError("");
      } else {
        setError("Fixtures temporarily unavailable.");
      }
      if (rRes.ok) {
        const parsed = z
          .object({ results: z.array(resultRowSchema) })
          .parse(await rRes.json());
        setResults(parsed.results);
      }
    } catch {
      setError("Unable to reach fixture service.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, refreshKey]);

  return { fixtures, results, loading, error, reload };
}
