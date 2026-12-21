import { z } from "zod";
import type { Database } from "./db.js";
import { deliver, innings, outcome } from "./cricket.js";
const record = z.object({
  seq: z.int().positive(),
  game: z.int().positive(),
  innings: z.literal([1, 2]),
  value: outcome,
  total: z.int(),
  wickets: z.int(),
  legalCount: z.int(),
});
export async function history(db: Database, seq: number) {
  const rows = await db.query<{ payload: unknown }>(
    `select b.payload from balls b join balls anchor on b.match_id=anchor.match_id and b.game=anchor.game and b.innings=anchor.innings where anchor.match_id='demo' and anchor.seq=$1 and b.seq<=anchor.seq order by b.seq`,
    [seq],
  );
  if (!rows.rows.length) return null;
  const plays = rows.rows.map((row) => record.parse(row.payload));
  const first = plays[0]!;
  const target =
    first.innings === 1
      ? null
      : record.parse(
          (
            await db.query<{ payload: unknown }>(
              "select payload from balls where match_id='demo' and seq=$1",
              [first.seq - 1],
            )
          ).rows[0]?.payload,
        ).total + 1;
  let score = innings(first.game, target);
  const labels = plays.map((p, i) => {
    const ball = deliver(score, p.value);
    score = ball.score;
    if (
      first.seq + i !== p.seq ||
      score.runs !== p.total ||
      score.wickets !== p.wickets ||
      score.legal !== p.legalCount
    )
      throw Error("Replay mismatch");
    return {
      seq: p.seq,
      value: p.value,
      over: ball.over,
      ordinal: ball.ordinal,
      completed: ball.completedRuns,
      batter: ball.batter,
      runs: ball.runs + ball.extra,
    };
  });
  return { seq, score, plays: labels };
}
