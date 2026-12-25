import { test } from "node:test";
import assert from "node:assert/strict";
import { localDatabase } from "./database.js";
import { createProviderAdapter, normalizeCricApiFixtures } from "./provider.js";

test("normalizeCricApiFixtures classifies live, upcoming and completed matches without faking ball data", () => {
  const payload = {
    status: "success",
    data: [
      {
        id: "m-live",
        name: "India vs Australia",
        matchType: "t20",
        status: "India need 12 from 8",
        venue: "MCG",
        teams: ["India", "Australia"],
        matchStarted: true,
        matchEnded: false,
        score: [{ r: 168, w: 4, o: 18.4, inning: "India Inning 1" }],
      },
      {
        id: "m-up",
        name: "England vs South Africa",
        matchType: "odi",
        dateTimeGMT: "2027-01-10T09:30:00",
        venue: "Lord's",
        teams: ["England", "South Africa"],
        matchStarted: false,
        matchEnded: false,
      },
      {
        id: "m-done",
        name: "New Zealand vs Pakistan",
        matchType: "test",
        status: "New Zealand won by 5 wickets",
        venue: "Wellington",
        teams: ["New Zealand", "Pakistan"],
        matchStarted: true,
        matchEnded: true,
      },
    ],
  };
  const out = normalizeCricApiFixtures(payload, "2026-12-25T12:00:00.000Z");
  assert.equal(out.live.length, 1);
  assert.equal(out.live[0]?.source, "live_provider");
  assert.equal(out.upcoming.length, 1);
  assert.equal(out.upcoming[0]?.startTime, "2027-01-10T09:30:00Z");
  assert.equal(out.results.length, 1);
  assert.equal(out.results[0]?.state, "completed");
});

test("provider adapter returns honest unavailable state without API key and caches responses when configured", async (t) => {
  const db = await localDatabase();
  t.after(() => db.close());

  const unconfigured = createProviderAdapter(db, { apiKey: "" });
  const empty = await unconfigured.getFixtures();
  assert.equal(empty.configured, false);
  assert.equal(empty.source, "unavailable");
  assert.equal(empty.live.length, 0);
  assert.equal(empty.upcoming.length, 0);

  let calls = 0;
  const mockFetch = (async () => {
    calls++;
    return new Response(
      JSON.stringify({
        status: "success",
        data: [
          {
            id: "ext-1",
            name: "Alpha vs Beta",
            matchType: "t20",
            teams: ["Alpha", "Beta"],
            matchStarted: true,
            matchEnded: false,
            status: "Live",
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  const adapter = createProviderAdapter(db, {
    apiKey: "test-key",
    cacheMs: 60_000,
    fetchFn: mockFetch,
  });
  const first = await adapter.getFixtures();
  assert.equal(first.configured, true);
  assert.equal(first.source, "live_provider");
  assert.equal(first.live.length, 1);
  assert.equal(calls, 1);

  const second = await adapter.getFixtures();
  assert.equal(second.stats.cacheHits, 1);
  assert.equal(calls, 1);

  // Daily quota cap prevents extra provider calls even when cache expires
  await db.query(
    "update provider_cache set expires_at=now()-interval '1 minute' where key='currentMatches'",
  );
  const key = "quota:" + new Date().toISOString().slice(0, 10);
  await db.query(
    "insert into provider_cache(key,source,payload,fetched_at,expires_at) values($1,'live_provider',$2,now(),now()+interval '1 day') on conflict(key) do update set payload=$2",
    [key, JSON.stringify({ count: 95 })],
  );
  const capped = await adapter.getFixtures();
  assert.equal(capped.stale, true);
  assert.equal(capped.source, "delayed_provider");
  assert.equal(calls, 1);
});
