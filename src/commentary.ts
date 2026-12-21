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
export async function describe(input: unknown, generate: Generate) {
  const b = delivery.parse(input);
  const facts = {
    0: ["a dot ball", "no runs"],
    1: ["one run", "a single"],
    2: ["two runs", "a pair of runs"],
    3: ["three runs", "a triple"],
    4: ["four runs", "a boundary for four"],
    6: ["six runs", "a six"],
    wide: ["a wide", "one extra for a wide"],
    noBall: ["a no-ball", "one extra for a no-ball"],
    wicket: ["a wicket", "the batter is out"],
  }[b.value];
  const a = "Batter " + (b.batter + 1),
    arm = "Bowler " + (b.bowler + 1);
  const response = z.strictObject({
    seq: z.literal(b.seq),
    line: z.enum(
      facts.flatMap((f) => [
        a + " faces " + arm + ": " + f + ".",
        arm + " to " + a + ", " + f + ".",
        f[0]!.toUpperCase() + f.slice(1) + " as " + a + " faces " + arm + ".",
      ]),
    ),
  });
  return response.parse(
    await generate(
      "Write a single concise cricket commentary line from this delivery only. Use one of the exact factual lines permitted by the response schema. Copy seq.",
      { seq: b.seq, batter: a, bowler: arm, outcome: b.value },
      z.toJSONSchema(response),
    ),
  ).line;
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
export async function work(
  db: Database,
  generate: Generate,
  signal: AbortSignal,
) {
  while (!signal.aborted) {
    await summarizeOne(db, generate).catch(() =>
      console.warn("Innings highlights unavailable"),
    );
    const result = await processOne(db, generate);
    if (result === "rejected")
      console.warn("Commentary unavailable or invalid");
    if (result !== "stored") await delay(result === "idle" ? 400 : 2000);
  }
}
