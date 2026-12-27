import {
  claimInitialVisitorBurst,
  createQuotaAwareGroq,
  deriveQuotaBudget,
  readPresenceSession,
  VISITOR_GRACE_MS,
  type QuotaBudget,
  type QuotaPool,
} from "./quota.js";
import { groqModelWithMeta } from "./model.js";
import {
  claimPendingSummaries,
  releasePendingSummary,
  storePendingSummary,
  summarizeOne,
  type PendingSummary,
} from "./summary.js";
import { consumeDailyQuota, consumeMinuteQuota } from "./limits.js";
import { z } from "zod";
import { outcome } from "./cricket.js";
import type { Database } from "./db.js";
import type { Generate } from "./model.js";
import { setTimeout as delay } from "node:timers/promises";
const delivery = z.object({
  seq: z.int().positive(),
  batter: z.int().min(0).max(10),
  bowler: z.int().min(0).max(4),
  value: outcome,
});
const OUTCOME_RULES: Record<
  z.infer<typeof delivery>["value"],
  { fact: string; must: RegExp; forbid: RegExp }
> = {
  0: {
    fact: "dot ball (0 runs)",
    must: /\b(dot|no run|zero|scoreless|tight|defend(?:s|ed|ing)?|beaten|blocked|watchful)\b/i,
    forbid:
      /\b(four|4|six|6|maximum|boundary|wicket|dismiss(?:ed)?|caught|bowled|gone|wide|no[- ]ball|single|1 run|two|2 runs|double|brace|three|3 runs|triple|fifty|century|hat[- ]trick)\b/i,
  },
  1: {
    fact: "single (1 run)",
    must: /\b(single|one run|1 run|one|rotated?|nudged for one|pinch(?:ed)? one|works? it away for one)\b/i,
    forbid:
      /\b(dot ball|no run|zero runs|four|4|six|6|maximum|boundary|wicket|dismiss(?:ed)?|caught|bowled|gone|wide|no[- ]ball|two|2 runs|double|brace|three|3 runs|triple|fifty|century|hat[- ]trick)\b/i,
  },
  2: {
    fact: "two runs (2 runs)",
    must: /\b(two|2 runs?|pair|brace|double|couple)\b/i,
    forbid:
      /\b(dot ball|no run|zero runs|four|4|six|6|maximum|boundary|wicket|dismiss(?:ed)?|caught|bowled|gone|wide|no[- ]ball|single|1 run|three|3 runs|triple|fifty|century|hat[- ]trick)\b/i,
  },
  3: {
    fact: "three runs (3 runs)",
    must: /\b(three|3 runs?|triple)\b/i,
    forbid:
      /\b(dot ball|no run|zero runs|four|4|six|6|maximum|boundary|wicket|dismiss(?:ed)?|caught|bowled|gone|wide|no[- ]ball|single|1 run|two|2 runs|double|brace|fifty|century|hat[- ]trick)\b/i,
  },
  4: {
    fact: "four runs (boundary)",
    must: /\b(four|4 runs?|boundary|ropes)\b/i,
    forbid:
      /\b(dot ball|no run|six|6|maximum|wicket|dismiss(?:ed)?|caught|bowled|gone|wide|no[- ]ball|fifty|century|hat[- ]trick)\b/i,
  },
  6: {
    fact: "six runs (maximum)",
    must: /\b(six|6 runs?|maximum)\b/i,
    forbid:
      /\b(dot ball|no run|four|4|wicket|dismiss(?:ed)?|caught|bowled|gone|wide|no[- ]ball|fifty|century|hat[- ]trick)\b/i,
  },
  wide: {
    fact: "wide (1 extra run)",
    must: /\bwide\b/i,
    forbid:
      /\b(dot ball|four|4|six|6|maximum|wicket|dismiss(?:ed)?|caught|bowled|gone|no[- ]ball|fifty|century|hat[- ]trick)\b/i,
  },
  noBall: {
    fact: "no-ball (1 extra run)",
    must: /\b(no[- ]ball|overstep(?:s|ped)?)\b/i,
    forbid:
      /\b(dot ball|four|4|six|6|maximum|wicket|dismiss(?:ed)?|caught|bowled|gone|wide|fifty|century|hat[- ]trick)\b/i,
  },
  wicket: {
    fact: "wicket (batter out)",
    must: /\b(wicket|out|dismiss(?:ed|al)?|bowled|caught|gone|strikes|breakthrough)\b/i,
    forbid:
      /\b(four|4|six|6|maximum|wide|no[- ]ball|fifty|century|hat[- ]trick)\b/i,
  },
};

// Reject unsupported claims about prior deliveries, player history, invented shots, speeds, or milestones.
const UNSUPPORTED_CONTEXT =
  /\b(again|another|off the mark|first run|back[- ]to[- ]back|consecutive|sequence|in a row|previous|prior|last ball|earlier|continues?|continuing|finishes?|finished|opens?|opened|closes?|closed|streak|follow[- ]up|keeps? it going|milestone|fifty|half[- ]century|century|hat[- ]trick|kph|km\/?h|mph|yorker|bouncer|googly|doosra|full toss|reverse sweep|helicopter|cover drive|pull shot|hook shot|sweep|upper cut|slogger|duck|golden duck|economy|strike rate|partnership)\b/i;

export function validateCommentaryLine(
  raw: string,
  b: z.infer<typeof delivery>,
): boolean {
  const line = raw.trim();
  if (line.length < 12 || line.length > 180) return false;
  if (/[\r\n\t]|https?:\/\/|www\.|`|\*/i.test(line)) return false;
  if (UNSUPPORTED_CONTEXT.test(line)) return false;
  const batterNum = b.batter + 1;
  const bowlerNum = b.bowler + 1;
  const mentionsBatter = new RegExp(`\\bbatter\\s+${batterNum}\\b`, "i").test(
    line,
  );
  const mentionsBowler = new RegExp(`\\bbowler\\s+${bowlerNum}\\b`, "i").test(
    line,
  );
  if (!mentionsBatter || !mentionsBowler) return false;
  for (const m of line.matchAll(/\bbatter\s+(\d+)\b/gi)) {
    if (Number(m[1]) !== batterNum) return false;
  }
  for (const m of line.matchAll(/\bbowler\s+(\d+)\b/gi)) {
    if (Number(m[1]) !== bowlerNum) return false;
  }
  // Reject any unexpected numeric milestones/totals beyond the delivery's own outcome/entity IDs.
  const allowedNums = new Set([batterNum, bowlerNum]);
  if (typeof b.value === "number") allowedNums.add(b.value);
  else if (b.value === "wide" || b.value === "noBall") allowedNums.add(1);
  for (const m of line.matchAll(/\b\d+\b/g)) {
    if (!allowedNums.has(Number(m[0]))) return false;
  }
  const rule = OUTCOME_RULES[b.value];
  // Scrub verified entity labels before checking outcome words/digits so "Batter 4" or "Batter 6"
  // do not falsely trip the forbidden "4"/"6" outcome guards.
  const scrubbed = line.replace(/\b(?:batter|bowler)\s+\d+\b/gi, "player");
  return rule.must.test(scrubbed) && !rule.forbid.test(scrubbed);
}

export async function describe(input: unknown, generate: Generate) {
  const b = delivery.parse(input);
  const a = "Batter " + (b.batter + 1);
  const arm = "Bowler " + (b.bowler + 1);
  const fact = OUTCOME_RULES[b.value].fact;
  const response = z.strictObject({
    seq: z.literal(b.seq),
    line: z.string().min(12).max(180),
  });
  const parsed = response.parse(
    await generate(
      "Write one original, concise cricket commentary sentence (6–24 words) based ONLY on this single delivery. Include the exact batter label and bowler label, state the exact outcome, and DO NOT mention prior/next deliveries, 'again', 'another', 'off the mark', 'sequence', 'finishes', 'continues', shot types, speeds, milestones, fielders or totals. Copy seq. Return JSON {seq,line}.",
      { seq: b.seq, batter: a, bowler: arm, outcome: b.value, fact },
      z.toJSONSchema(response),
    ),
  );
  if (!validateCommentaryLine(parsed.line, b))
    throw Error("Commentary failed factual validation");
  return parsed.line.trim();
}
export async function processOne(db: Database, generate: Generate) {
  const claim = await db.query(`with candidate as (
select match_id,seq from commentary_jobs where match_id='demo' and attempts<5 and available_at<=clock_timestamp()
order by available_at,seq limit 1 for update skip locked)
update commentary_jobs j set lease=gen_random_uuid(),attempts=attempts+1,available_at=clock_timestamp()+interval '30 seconds'
from candidate c,balls b where j.match_id=c.match_id and j.seq=c.seq and b.match_id=j.match_id and b.seq=j.seq
returning j.seq::float8 as seq,j.lease,j.attempts,b.payload`);
  if (!claim.rows.length) return "idle";
  const job = z
    .object({
      seq: z.int(),
      lease: z.uuid(),
      attempts: z.int(),
      payload: delivery,
    })
    .parse(claim.rows[0]);
  let line: string;
  try {
    if (job.payload.seq !== job.seq) throw Error("Wrong delivery");
    line = await describe(job.payload, generate);
  } catch {
    await db.query(
      "update commentary_jobs set lease=null,available_at=clock_timestamp()+$3 * interval '1 second' where match_id='demo' and seq=$1 and lease=$2",
      [job.seq, job.lease, 2 ** job.attempts],
    );
    return "rejected";
  }
  return db.transaction(async (tx) => {
    const owned = await tx.query(
      "delete from commentary_jobs where match_id='demo' and seq=$1 and lease=$2 and available_at>clock_timestamp() returning seq",
      [job.seq, job.lease],
    );
    if (!owned.rows.length) return "stale";
    await tx.query(
      "insert into commentary(match_id,seq,line) values ('demo',$1,$2)",
      [job.seq, line],
    );
    return "stored";
  });
}
export async function processBatch(
  db: Database,
  generate: Generate,
  batchSize = 120,
  maxWaitMs = 297_500,
  options?: {
    dailyCommentaryLimit?: number;
    rpmLimit?: number;
    prioritizeRecent?: boolean;
  },
) {
  const ready = await db.query<{ count: number; oldest_ms: number | null }>(
    `select count(*)::int as count,
      extract(epoch from (clock_timestamp() - min(available_at))) * 1000 as oldest_ms
     from commentary_jobs
     where match_id='demo' and attempts<5 and available_at<=clock_timestamp()`,
  );
  const count = Number(ready.rows[0]?.count ?? 0);
  const oldestMs = Number(ready.rows[0]?.oldest_ms ?? 0);
  if (!count) return "idle";
  if (count < batchSize && oldestMs < maxWaitMs) return "waiting";

  const orderClause = options?.prioritizeRecent
    ? "order by seq desc"
    : "order by available_at,seq";
  const claim = await db.query(
    `with candidate as (
      select match_id,seq from commentary_jobs
      where match_id='demo' and attempts<5 and available_at<=clock_timestamp()
      ${orderClause} limit $1 for update skip locked
    ), token as (select gen_random_uuid() as lease)
    update commentary_jobs j
    set lease=token.lease,attempts=attempts+1,available_at=clock_timestamp()+interval '90 seconds'
    from candidate c,token,balls b
    where j.match_id=c.match_id and j.seq=c.seq and b.match_id=j.match_id and b.seq=j.seq
    returning j.seq::float8 as seq,j.lease,j.attempts,b.payload`,
    [Math.max(1, Math.min(150, batchSize))],
  );
  if (!claim.rows.length) return "idle";

  const jobs = z
    .array(
      z.object({
        seq: z.int(),
        lease: z.uuid(),
        attempts: z.int(),
        payload: delivery,
      }),
    )
    .parse(claim.rows);

  async function releaseJobsWithoutPenalty() {
    for (const job of jobs) {
      await db.query(
        "update commentary_jobs set lease=null,attempts=greatest(0,attempts-1),available_at=clock_timestamp() where match_id='demo' and seq=$1 and lease=$2",
        [job.seq, job.lease],
      );
    }
  }

  // Enforce RPM and daily quota AFTER claiming jobs so concurrent empty claims never leak quota slots.
  if (options?.rpmLimit !== undefined) {
    const rpmOk = await consumeMinuteQuota(db, "gemini-rpm", options.rpmLimit);
    if (!rpmOk) {
      await releaseJobsWithoutPenalty();
      return "quota";
    }
  }
  if (options?.dailyCommentaryLimit !== undefined) {
    const ok = await consumeDailyQuota(
      db,
      "commentary",
      options.dailyCommentaryLimit,
    );
    if (!ok) {
      await releaseJobsWithoutPenalty();
      return "quota";
    }
  }

  // Drain up to 3 pending innings summaries inside the same request so rapid collapses cannot pile up.
  const pendingSummaries: PendingSummary[] = await claimPendingSummaries(
    db,
    3,
  ).catch(() => []);

  const bySeq = new Map<number, (typeof jobs)[number]>();
  const compact = jobs.map((job) => {
    bySeq.set(job.seq, job);
    return {
      seq: job.seq,
      batter: "Batter " + (job.payload.batter + 1),
      bowler: "Bowler " + (job.payload.bowler + 1),
      outcome: job.payload.value,
      fact: OUTCOME_RULES[job.payload.value].fact,
    };
  });

  const summaryBySeq = new Map(pendingSummaries.map((p) => [p.seq, p]));
  const batchSchema = pendingSummaries.length
    ? z.strictObject({
        items: z.array(
          z.strictObject({
            seq: z.int().positive(),
            line: z.string().min(12).max(180),
          }),
        ),
        summaries: z
          .array(
            z.strictObject({
              seq: z.int().positive(),
              choices: z.array(z.int().nonnegative()).length(3),
            }),
          )
          .optional(),
      })
    : z.strictObject({
        items: z.array(
          z.strictObject({
            seq: z.int().positive(),
            line: z.string().min(12).max(180),
          }),
        ),
      });

  const payload = pendingSummaries.length
    ? {
        deliveries: compact,
        summaries: pendingSummaries.map((p) => ({
          seq: p.seq,
          candidates: p.candidates,
        })),
      }
    : { deliveries: compact };

  const prompt = pendingSummaries.length
    ? "For each delivery in deliveries, write one original, concise cricket commentary sentence (6–22 words) based ONLY on that single delivery's facts. Mention exact batter and bowler labels and exact outcome. Never mention prior/next deliveries, 'again', 'another', 'off the mark', 'sequence', 'finishes', 'continues', shot types, speeds, milestones, fielders or totals. Copy each exact seq. Also for each entry in summaries, pick three distinct zero-based highlight indexes from its candidates array. Output JSON {items:[{seq,line}],summaries:[{seq,choices:[i0,i1,i2]}]}."
    : "For each delivery in deliveries, write one original, concise cricket commentary sentence (6–22 words) based ONLY on that single delivery's facts. Mention exact batter and bowler labels and exact outcome. Never mention prior/next deliveries, 'again', 'another', 'off the mark', 'sequence', 'finishes', 'continues', shot types, speeds, milestones, fielders or totals. Copy each exact seq. Output JSON {items:[{seq,line}]} containing every delivery once.";

  let returned: { seq: number; line: string }[] = [];
  let returnedSummaries: { seq: number; choices: number[] }[] = [];
  try {
    const raw = await generate(
      prompt,
      payload,
      z.toJSONSchema(batchSchema),
      Math.min(
        16384,
        Math.max(512, jobs.length * 64 + pendingSummaries.length * 96),
      ),
    );
    const parsed = batchSchema.parse(raw) as {
      items: { seq: number; line: string }[];
      summaries?: { seq: number; choices: number[] }[];
    };
    returned = parsed.items;
    returnedSummaries = parsed.summaries ?? [];
  } catch (err) {
    const msg = String((err as Error)?.message ?? err);
    const isQuotaDeferral =
      /^Groq quota (?:denied|unavailable)/i.test(msg) ||
      /quota|rate.?limit/i.test(msg);
    for (const p of pendingSummaries)
      await releasePendingSummary(db, p).catch(() => {});
    if (isQuotaDeferral) {
      await releaseJobsWithoutPenalty();
      return "quota";
    }
    for (const job of jobs) {
      await db.query(
        "update commentary_jobs set lease=null,available_at=clock_timestamp()+$3 * interval '1 second' where match_id='demo' and seq=$1 and lease=$2",
        [job.seq, job.lease, Math.min(120, 2 ** job.attempts)],
      );
    }
    return "rejected";
  }

  const choicesBySeq = new Map<number, number[]>();
  for (const s of returnedSummaries) {
    if (summaryBySeq.has(s.seq) && !choicesBySeq.has(s.seq))
      choicesBySeq.set(s.seq, s.choices);
  }
  for (const p of pendingSummaries) {
    const choices = choicesBySeq.get(p.seq);
    const savedSummary = choices
      ? await storePendingSummary(db, p, choices).catch(() => false)
      : false;
    if (!savedSummary) await releasePendingSummary(db, p).catch(() => {});
  }

  const matched = new Map<number, string>();
  for (const item of returned) {
    const job = bySeq.get(item.seq);
    if (
      job &&
      job.payload.seq === item.seq &&
      !matched.has(item.seq) &&
      validateCommentaryLine(item.line, job.payload)
    ) {
      matched.set(item.seq, item.line.trim());
    }
  }

  let stored = 0;
  for (const job of jobs) {
    const line = matched.get(job.seq);
    if (!line) {
      await db.query(
        "update commentary_jobs set lease=null,available_at=clock_timestamp()+$3 * interval '1 second' where match_id='demo' and seq=$1 and lease=$2",
        [job.seq, job.lease, Math.min(120, 2 ** job.attempts)],
      );
      continue;
    }
    const ok = await db.transaction(async (tx) => {
      const owned = await tx.query(
        "delete from commentary_jobs where match_id='demo' and seq=$1 and lease=$2 and available_at>clock_timestamp() returning seq",
        [job.seq, job.lease],
      );
      if (!owned.rows.length) return false;
      await tx.query(
        "insert into commentary(match_id,seq,line) values ('demo',$1,$2) on conflict(match_id,seq) do nothing",
        [job.seq, line],
      );
      return true;
    });
    if (ok) stored++;
  }
  return stored > 0 ? "stored" : "rejected";
}

/**
 * Single adaptive scheduling step for Groq free-tier commentary & summaries:
 * - Visitor-priority (active / 60s grace): one initial up-to-3 recent-delivery burst per session
 *   (skipping if recent commentary already exists), then batch <=55 / wait 137500ms prioritizing recent seq.
 * - Idle (>=60s continuously at 0 valid demo visitors): commentary-idle sub-budget (<=20% of commentary
 *   RPD/TPD, spread over 24h) processing older pending deliveries so none are abandoned.
 */
export async function adaptiveGroqStep(
  db: Database,
  forPool: (pool: QuotaPool) => Generate,
  opts?: {
    batchSize?: number;
    waitMs?: number;
    graceMs?: number;
    now?: number;
  },
) {
  const maxBatch = Math.max(1, Math.min(55, opts?.batchSize ?? 55));
  const waitMs = Math.max(1000, Math.min(137_500, opts?.waitMs ?? 137_500));
  const session = await readPresenceSession(
    db,
    opts?.graceMs ?? VISITOR_GRACE_MS,
    opts?.now,
  );

  if (session.state !== "idle") {
    if (!session.initialDone) {
      const head = await db.query<{ seq: number }>(
        "select coalesce(max(seq),0)::int as seq from balls where match_id='demo'",
      );
      const headSeq = Number(head.rows[0]?.seq ?? 0);
      const claimed = await claimInitialVisitorBurst(db, session.sessionId);
      if (claimed && headSeq > 0) {
        const recent = await db.query<{ c: number }>(
          "select count(*)::int as c from commentary where match_id='demo' and seq >= $1",
          [Math.max(1, headSeq - 2)],
        );
        if (Number(recent.rows[0]?.c ?? 0) === 0) {
          return processBatch(db, forPool("commentary-active"), 3, 0, {
            prioritizeRecent: true,
          });
        }
        return "reused";
      }
    }
    return processBatch(db, forPool("commentary-active"), maxBatch, waitMs, {
      prioritizeRecent: true,
    });
  }

  return processBatch(db, forPool("commentary-idle"), maxBatch, waitMs, {
    prioritizeRecent: false,
  });
}

export async function work(
  db: Database,
  generate: Generate,
  signal: AbortSignal,
) {
  const useAdaptiveGroq =
    Boolean(process.env.GROQ_API_KEY) && !process.env.GEMINI_API_KEY;
  if (useAdaptiveGroq) {
    const apiKey = process.env.GROQ_API_KEY!;
    const models = [
      process.env.GROQ_MODEL_PRIMARY || "openai/gpt-oss-20b",
      process.env.GROQ_MODEL_FALLBACK || "openai/gpt-oss-120b",
    ].map((name) => ({ name, fn: groqModelWithMeta(apiKey, name) }));
    const budget: QuotaBudget = deriveQuotaBudget();
    const batchSize = Math.max(
      1,
      Math.min(55, Number(process.env.KRIK_COMMENTARY_BATCH || 55)),
    );
    const waitMs = Math.max(
      1000,
      Math.min(137_500, Number(process.env.KRIK_COMMENTARY_WAIT_MS || 137_500)),
    );
    const forPool = (pool: QuotaPool) =>
      createQuotaAwareGroq(db, models, pool, budget);
    while (!signal.aborted) {
      const result = await adaptiveGroqStep(db, forPool, { batchSize, waitMs });
      if (result === "rejected")
        console.warn("Commentary deferred or unavailable");
      if (result !== "stored" && result !== "reused") {
        await delay(
          result === "idle" ? 1000 : result === "waiting" ? 5000 : 15_000,
        );
      }
    }
    return;
  }

  const batchSize = Math.max(
    1,
    Math.min(150, Number(process.env.KRIK_COMMENTARY_BATCH || 1)),
  );
  const maxWaitMs = Math.max(
    1000,
    Number(process.env.KRIK_COMMENTARY_WAIT_MS || 297_500),
  );
  const dailyLimitEnv = Number(process.env.KRIK_COMMENTARY_DAILY_LIMIT || 0);
  const dailyCommentaryLimit =
    Number.isFinite(dailyLimitEnv) && dailyLimitEnv > 0
      ? Math.floor(dailyLimitEnv)
      : undefined;
  const rpmLimitEnv = Number(process.env.KRIK_AI_RPM_LIMIT || 0);
  const rpmLimit =
    Number.isFinite(rpmLimitEnv) && rpmLimitEnv > 0
      ? Math.floor(rpmLimitEnv)
      : process.env.GEMINI_API_KEY
        ? 12
        : undefined;
  while (!signal.aborted) {
    // In batch mode (>1), pending innings summaries piggyback inside processBatch to save ~270 RPD.
    if (batchSize <= 1) {
      await summarizeOne(db, generate).catch(() =>
        console.warn("Innings highlights unavailable"),
      );
    }
    const result =
      batchSize > 1
        ? await processBatch(db, generate, batchSize, maxWaitMs, {
            dailyCommentaryLimit,
            rpmLimit,
          })
        : await processOne(db, generate);
    if (result === "rejected")
      console.warn("Commentary unavailable or invalid");
    if (result === "quota")
      console.warn("Daily commentary quota budget reached; waiting for reset");
    if (result !== "stored")
      await delay(
        result === "idle"
          ? 400
          : result === "quota"
            ? 60_000
            : result === "waiting"
              ? 5000
              : 2000,
      );
  }
}
