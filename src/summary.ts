import { z } from "zod";
import { history } from "./history.js";
import { ended, overs } from "./cricket.js";
import type { Database } from "./db.js";
import type { Generate } from "./model.js";
export async function selectHighlights(
  h: NonNullable<Awaited<ReturnType<typeof history>>>,
  generate: Generate,
) {
  const { score: s, seq, plays } = h;
  if (!ended(s)) throw Error("Innings still active");
  const candidates = [
    { seq, text: "Final score: " + s.runs + "/" + s.wickets + "." },
    { seq, text: "Overs played: " + overs(s.legal) + "." },
    { seq, text: "Extras: " + s.extras + "." },
    ...plays
      .filter((p) => p.value === "wicket" || p.value === 4 || p.value === 6)
      .slice(-20)
      .map((p) => ({
        seq: p.seq,
        text:
          "Batter " +
          (p.batter + 1) +
          (p.value === "wicket"
            ? " was dismissed."
            : " scored " + p.value + " runs."),
      }))
      // Multiple boundaries from one batter can otherwise produce identical headlines.
      .filter(
        (item, index, items) =>
          items.findIndex((other) => other.text === item.text) === index,
      ),
  ];
  const schema = z.strictObject({
    seq: z.literal(seq),
    choices: z
      .array(
        z
          .int()
          .min(0)
          .max(candidates.length - 1),
      )
      .length(3),
  });
  const selection = schema.parse(
    await generate(
      "Choose three distinct highlight indexes for this completed cricket innings. Prefer the final score and important deliveries. Return the supplied seq and three zero-based choices only.",
      { seq, candidates },
      z.toJSONSchema(schema),
    ),
  );
  if (new Set(selection.choices).size !== 3)
    throw Error("Duplicate highlights");
  return selection.choices.map((i) => candidates[i]!);
}
export async function summarizeOne(db: Database, generate: Generate) {
  const { rows } = await db.query(`with candidate as (
select match_id,game,innings from innings_summaries where match_id='demo' and highlights is null and attempts<5 and available_at<=clock_timestamp()
order by available_at limit 1 for update skip locked)
update innings_summaries s set attempts=attempts+1,available_at=clock_timestamp()+interval '30 seconds'
from candidate c where s.match_id=c.match_id and s.game=c.game and s.innings=c.innings returning s.final_seq::float8 as seq,s.attempts`);
  if (!rows.length) return;
  const { seq, attempts } = z
    .object({ seq: z.int(), attempts: z.int() })
    .parse(rows[0]);
  const h = await history(db, seq);
  if (!h) throw Error("Missing final ball");
  const highlights = await selectHighlights(h, generate);
  await db.query(
    "update innings_summaries set highlights=$1 where match_id='demo' and final_seq=$2 and attempts=$3 and highlights is null and available_at>clock_timestamp()",
    [JSON.stringify(highlights), seq, attempts],
  );
}
