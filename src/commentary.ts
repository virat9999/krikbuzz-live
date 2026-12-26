import { summarizeOne } from "./summary.js";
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

export function validateCommentaryLine(
  raw: string,
  b: z.infer<typeof delivery>,
): boolean {
  const line = raw.trim();
  if (line.length < 12 || line.length > 180) return false;
  if (/[\r\n\t]|https?:\/\/|www\.|`|\*/i.test(line)) return false;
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
  return rule.must.test(line) && !rule.forbid.test(line);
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
      "Write one original, concise cricket commentary sentence (6–24 words) using only the given delivery facts. Mention the exact batter label and bowler label, state the exact outcome, and do not invent scores, totals, wickets, milestones, fielders, speeds or extra events. Copy seq. Return JSON {seq,line}.",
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
  batchSize = 35,
  maxWaitMs = 87_500,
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

  const claim = await db.query(
    `with candidate as (
      select match_id,seq from commentary_jobs
      where match_id='demo' and attempts<5 and available_at<=clock_timestamp()
      order by available_at,seq limit $1 for update skip locked
    ), token as (select gen_random_uuid() as lease)
    update commentary_jobs j
    set lease=token.lease,attempts=attempts+1,available_at=clock_timestamp()+interval '60 seconds'
    from candidate c,token,balls b
    where j.match_id=c.match_id and j.seq=c.seq and b.match_id=j.match_id and b.seq=j.seq
    returning j.seq::float8 as seq,j.lease,j.attempts,b.payload`,
    [Math.max(1, Math.min(60, batchSize))],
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

  const batchSchema = z.strictObject({
    items: z.array(
      z.strictObject({
        seq: z.int().positive(),
        line: z.string().min(12).max(180),
      }),
    ),
  });
  let returned: z.infer<typeof batchSchema>["items"] = [];
  try {
    const raw = await generate(
      "For each delivery in deliveries, write one original, natural cricket commentary sentence (6–24 words) using only that delivery's facts. Mention both the exact batter label and bowler label, state the exact outcome accurately, vary phrasing naturally across balls, and never invent totals, milestones, fielders, speeds or extra events. Copy each exact seq. Output JSON {items:[{seq,line}]} containing every delivery once.",
      { deliveries: compact },
      z.toJSONSchema(batchSchema),
      Math.min(4096, Math.max(512, jobs.length * 64)),
    );
    returned = batchSchema.parse(raw).items;
  } catch {
    for (const job of jobs) {
      await db.query(
        "update commentary_jobs set lease=null,available_at=clock_timestamp()+$3 * interval '1 second' where match_id='demo' and seq=$1 and lease=$2",
        [job.seq, job.lease, Math.min(120, 2 ** job.attempts)],
      );
    }
    return "rejected";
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

export async function work(
  db: Database,
  generate: Generate,
  signal: AbortSignal,
) {
  const batchSize = Math.max(
    1,
    Math.min(60, Number(process.env.KRIK_COMMENTARY_BATCH || 1)),
  );
  const maxWaitMs = Math.max(
    1000,
    Number(process.env.KRIK_COMMENTARY_WAIT_MS || 87_500),
  );
  while (!signal.aborted) {
    await summarizeOne(db, generate).catch(() =>
      console.warn("Innings highlights unavailable"),
    );
    const result =
      batchSize > 1
        ? await processBatch(db, generate, batchSize, maxWaitMs)
        : await processOne(db, generate);
    if (result === "rejected")
      console.warn("Commentary unavailable or invalid");
    if (result !== "stored")
      await delay(result === "idle" ? 400 : result === "waiting" ? 5000 : 2000);
  }
}
