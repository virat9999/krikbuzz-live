import { test } from "node:test";
import assert from "node:assert/strict";
import { fallbackGenerate, geminiModel, groqModel } from "./model.js";
import { processBatch } from "./commentary.js";
import { localDatabase } from "./database.js";
import { snapshot, writeBall } from "./store.js";

test("geminiModel sends x-goog-api-key header, strips $schema, and parses structured JSON", async () => {
  let seenUrl = "";
  let seenKeyHeader = "";
  let seenHasMetaSchema = true;
  const mockFetch = (async (
    url: string | URL | Request,
    init?: RequestInit,
  ) => {
    seenUrl = String(url);
    const headers = new Headers(init?.headers);
    seenKeyHeader = headers.get("x-goog-api-key") ?? "";
    const body = JSON.parse(String(init?.body));
    seenHasMetaSchema = "$schema" in body.generationConfig.responseJsonSchema;
    return new Response(
      JSON.stringify({
        candidates: [
          {
            finishReason: "STOP",
            content: { parts: [{ text: '{"intent":"sixes"}' }] },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  const gen = geminiModel("secret-key", "gemini-3.5-flash-lite", mockFetch);
  const out = await gen(
    "sys",
    { q: "sixes" },
    { $schema: "https://json-schema.org/draft/2020-12/schema", type: "object" },
  );
  assert.deepEqual(out, { intent: "sixes" });
  assert.equal(seenKeyHeader, "secret-key");
  assert(!seenUrl.includes("secret-key"));
  assert.equal(seenHasMetaSchema, false);
});

test("fallbackGenerate routes Gemini -> Groq 20B -> Groq 120B and cools down on 429", async () => {
  const calls: string[] = [];
  const gemini = geminiModel("g-key", "gemini-3.5-flash-lite", (async () => {
    calls.push("gemini");
    return new Response("quota", { status: 429 });
  }) as typeof fetch);
  const groq20 = groqModel("q-key", "openai/gpt-oss-20b", (async () => {
    calls.push("groq-20b");
    return new Response("quota", { status: 429 });
  }) as typeof fetch);
  const groq120 = groqModel("q-key", "openai/gpt-oss-120b", (async () => {
    calls.push("groq-120b");
    return new Response(
      JSON.stringify({
        choices: [
          {
            finish_reason: "stop",
            message: { role: "assistant", content: '{"ok":true}' },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch);

  const gen = fallbackGenerate(
    [
      { name: "gemini", fn: gemini },
      { name: "groq-20b", fn: groq20 },
      { name: "groq-120b", fn: groq120 },
    ],
    60_000,
  );
  assert.deepEqual(await gen("sys", {}, { type: "object" }), { ok: true });
  assert.deepEqual(calls, ["gemini", "groq-20b", "groq-120b"]);

  // Second call skips cooling-down providers directly to groq-120b
  calls.length = 0;
  assert.deepEqual(await gen("sys", {}, { type: "object" }), { ok: true });
  assert.deepEqual(calls, ["groq-120b"]);
});

test("processBatch validates each delivery independently and retries rejected rows without skipping", async (t) => {
  const db = await localDatabase();
  t.after(() => db.close());
  for (let i = 0; i < 3; i++) {
    await db.exec(
      "update matches set next_due_at=clock_timestamp()-interval '1 second' where id='demo'",
    );
    await writeBall(db, (await snapshot(db)).seq);
  }
  const result = await processBatch(
    db,
    async (_sys, input) => {
      const { deliveries } = input as {
        deliveries: {
          seq: number;
          batter: string;
          bowler: string;
          outcome: string | number;
          fact: string;
        }[];
      };
      return {
        items: [
          {
            seq: deliveries[0]!.seq,
            line: `${deliveries[0]!.bowler} keeps it tight to ${deliveries[0]!.batter} for a ${deliveries[0]!.outcome === 0 ? "dot ball" : deliveries[0]!.fact}.`,
          },
          { seq: deliveries[1]!.seq, line: "HALLUCINATED COMMENTARY" },
          {
            seq: deliveries[2]!.seq,
            line: `${deliveries[2]!.batter} meets ${deliveries[2]!.bowler}'s delivery: ${deliveries[2]!.fact}.`,
          },
        ],
      };
    },
    3,
    0,
  );
  assert.equal(result, "stored");
  const saved = await db.query<{ seq: number }>(
    "select seq::int as seq from commentary order by seq",
  );
  assert.deepEqual(
    saved.rows.map((r) => r.seq),
    [1, 3],
  );
  const pending = await db.query<{ seq: number }>(
    "select seq::int as seq from commentary_jobs order by seq",
  );
  assert.deepEqual(
    pending.rows.map((r) => r.seq),
    [2],
  );
});

test("processBatch enforces persistent daily quota and piggybacks pending innings summary in one call", async (t) => {
  const db = await localDatabase();
  t.after(() => db.close());
  // Advance until first innings completes so an innings_summaries row exists
  for (let i = 0; i < 160; i++) {
    await db.exec(
      "update matches set next_due_at=clock_timestamp()-interval '1 second' where id='demo'",
    );
    await writeBall(db, (await snapshot(db)).seq);
    const sCount = Number(
      (
        await db.query<{ c: number }>(
          "select count(*)::int as c from innings_summaries where highlights is null",
        )
      ).rows[0]?.c ?? 0,
    );
    if (sCount >= 1) break;
  }
  let calls = 0;
  const st = await processBatch(
    db,
    async (_sys, input) => {
      calls++;
      const data = input as {
        deliveries: {
          seq: number;
          batter: string;
          bowler: string;
          outcome: string | number;
          fact: string;
        }[];
        summary?: { seq: number; candidates: { seq: number; text: string }[] };
      };
      return {
        items: data.deliveries.map((d) => ({
          seq: d.seq,
          line: `${d.bowler} delivers to ${d.batter}: ${d.fact}.`,
        })),
        ...(data.summary
          ? { summary: { seq: data.summary.seq, choices: [0, 1, 2] } }
          : {}),
      };
    },
    2,
    0,
    { dailyCommentaryLimit: 1 },
  );
  assert.equal(st, "stored");
  assert.equal(calls, 1);
  const doneSummary = Number(
    (
      await db.query<{ c: number }>(
        "select count(*)::int as c from innings_summaries where highlights is not null",
      )
    ).rows[0]?.c ?? 0,
  );
  assert.equal(doneSummary, 1);

  // Second batch on same PT day hits persistent quota ceiling without invoking provider
  const st2 = await processBatch(
    db,
    async () => {
      calls++;
      return { items: [] };
    },
    2,
    0,
    { dailyCommentaryLimit: 1 },
  );
  assert.equal(st2, "quota");
  assert.equal(calls, 1);
});

test("fallbackGenerate skips providers whose maxTokensCap is exceeded by a large batch", async () => {
  const called: string[] = [];
  const gen = fallbackGenerate([
    {
      name: "gemini",
      fn: async () => {
        called.push("gemini");
        throw new Error("down");
      },
    },
    {
      name: "groq-20b",
      maxTokensCap: 4096,
      fn: async () => {
        called.push("groq-20b");
        return { ok: true };
      },
    },
  ]);
  await assert.rejects(gen("sys", {}, { type: "object" }, 7680));
  assert.deepEqual(called, ["gemini"]);
});
