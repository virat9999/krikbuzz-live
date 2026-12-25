import { settle } from "./predictions.js";
import { z } from "zod";
import type { Database } from "./db.js";
import { deliver, generate, innings, next, result } from "./cricket.js";
import { scoreSchema, ended } from "./cricket.js";
const count = z.int().nonnegative();
const row = z.object({
  seq: count,
  seed: count.max(4294967295),
  snapshot: z.unknown(),
  due: z.boolean(),
});
const read =
  "select last_seq::float8 as seq,seed::float8 as seed,snapshot,next_due_at<=clock_timestamp() as due from matches where id='demo'";
function decode(data: unknown) {
  const r = row.parse(data);
  return {
    ...r,
    score: r.seq === 0 ? innings() : scoreSchema.parse(r.snapshot),
  };
}
export async function snapshot(db: Database) {
  const { seq, score } = decode((await db.query(read)).rows[0]);
  return { id: "demo", seq, score };
}
export async function writeBall(db: Database, expected: number) {
  return db.transaction(async (tx) => {
    const current = decode((await tx.query(read + " for update")).rows[0]);
    if (current.seq !== expected || !current.due) return null;
    const before = next(current.score);
    const draw = generate(current.seed, before.freeHit);
    const { score, ...delivery } = deliver(before, draw.value);
    const seq = current.seq + 1;
    const ball = {
      type: "ball",
      matchId: "demo",
      seq,
      game: score.game,
      innings: score.innings,
      ...delivery,
      total: score.runs,
      wickets: score.wickets,
      legalCount: score.legal,
      result: result(score),
    };
    await tx.query(
      "insert into balls(match_id,seq,game,innings,payload) values ('demo',$1,$2,$3,$4)",
      [seq, score.game, score.innings, JSON.stringify(ball)],
    );
    await tx.query(
      "update matches set last_seq=$1,current_cycle=$2,snapshot=$3,seed=$4,next_due_at=clock_timestamp()+interval '2500 milliseconds' where id='demo'",
      [seq, score.game, JSON.stringify(score), draw.state],
    );
    await tx.query("insert into outbox values ('demo',$1)", [seq]);
    await tx.query(
      "insert into commentary_jobs(match_id,seq) values ('demo',$1)",
      [seq],
    );
    if (ended(score)) {
      await tx.query(
        "insert into innings_summaries(match_id,game,innings,final_seq) values ('demo',$1,$2,$3)",
        [score.game, score.innings, seq],
      );
      if (score.innings === 2 && score.target !== null) {
        const resOutcome = result(score);
        const firstRuns = score.target - 1;
        const margin =
          resOutcome === "tie"
            ? "Match tied"
            : resOutcome === "chased"
              ? "Deccan Hawks won by " + (10 - score.wickets) + " wickets"
              : "Coastal Kings won by " + (firstRuns - score.runs) + " runs";
        const i1Label = firstRuns + " (20 ov max)";
        const i2Label =
          score.runs +
          "/" +
          score.wickets +
          " (" +
          Math.floor(score.legal / 6) +
          "." +
          (score.legal % 6) +
          " ov)";
        await tx.query(
          `insert into match_results(match_id,game,source,team_a,team_b,competition,venue,format,innings1_score,innings2_score,outcome,margin,final_seq)
           values('demo',$1,'simulated','Coastal Kings','Deccan Hawks','Krikbuzz Simulated T20','Krikbuzz Virtual Oval','T20',$2,$3,$4,$5,$6)
           on conflict(match_id,game) do nothing`,
          [
            score.game,
            i1Label,
            i2Label,
            resOutcome ?? "completed",
            margin,
            seq,
          ],
        );
      }
    }
    await settle(tx, score, delivery.over, delivery.completedRuns, seq);
    return ball;
  });
}
export async function page(db: Database, since: number, through: number) {
  const rows = await db.query<{ payload: unknown }>(
    "select payload from balls where match_id='demo' and seq>$1 and seq<=$2 order by seq limit 256",
    [since, through],
  );
  return rows.rows.map(({ payload }, i) =>
    z
      .object({
        type: z.literal("ball"),
        matchId: z.literal("demo"),
        seq: z.literal(since + i + 1),
      })
      .passthrough()
      .parse(payload),
  );
}
