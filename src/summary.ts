import { z } from "zod";
import { history } from "./history.js";
import { ended, overs } from "./cricket.js";
import type { Database } from "./db.js";
import type { Generate } from "./model.js";
export type PendingSummary = {
  seq: number;
  attempts: number;
  candidates: { seq: number; text: string }[];
};

export function summaryCandidates(
  h: NonNullable<Awaited<ReturnType<typeof history>>>,
) {
  const { score: s, seq, plays } = h;
  if (!ended(s)) throw Error("Innings still active");
  return [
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
}

export async function selectHighlights(
  h: NonNullable<Awaited<ReturnType<typeof history>>>,
  generate: Generate,
) {
  const { seq } = h;
  const candidates = summaryCandidates(h);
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

export async function claimPendingSummaries(
  db: Database,
  max = 3,
): Promise<PendingSummary[]> {
  const { rows } = await db.query(
    `with candidate as (
select match_id,game,innings from innings_summaries where match_id='demo' and highlights is null and attempts<5 and available_at<=clock_timestamp()
order by available_at limit $1 for update skip locked)
update innings_summaries s set attempts=attempts+1,available_at=clock_timestamp()+interval '90 seconds'
from candidate c where s.match_id=c.match_id and s.game=c.game and s.innings=c.innings returning s.final_seq::float8 as seq,s.attempts`,
    [Math.max(1, Math.min(5, Math.floor(max)))],
  );
  const claimed: PendingSummary[] = [];
  for (const row of rows) {
    const { seq, attempts } = z
      .object({ seq: z.int(), attempts: z.int() })
      .parse(row);
    const h = await history(db, seq);
    if (!h) continue;
    claimed.push({ seq, attempts, candidates: summaryCandidates(h) });
  }
  return claimed;
}

export async function claimPendingSummary(
  db: Database,
): Promise<PendingSummary | null> {
  const list = await claimPendingSummaries(db, 1);
  return list[0] ?? null;
}

export async function storePendingSummary(
  db: Database,
  pending: PendingSummary,
  choices: number[],
): Promise<boolean> {
  if (choices.length !== 3 || new Set(choices).size !== 3) return false;
  if (
    choices.some(
      (i) => !Number.isInteger(i) || i < 0 || i >= pending.candidates.length,
    )
  )
    return false;
  const highlights = choices.map((i) => pending.candidates[i]!);
  const res = await db.query(
    "update innings_summaries set highlights=$1 where match_id='demo' and final_seq=$2 and attempts=$3 and highlights is null and available_at>clock_timestamp() returning final_seq",
    [JSON.stringify(highlights), pending.seq, pending.attempts],
  );
  return res.rows.length === 1;
}

export async function releasePendingSummary(
  db: Database,
  pending: PendingSummary,
) {
  await db.query(
    "update innings_summaries set available_at=clock_timestamp()+interval '15 seconds' where match_id='demo' and final_seq=$1 and attempts=$2 and highlights is null",
    [pending.seq, pending.attempts],
  );
}

export async function summarizeOne(db: Database, generate: Generate) {
  const pending = await claimPendingSummary(db);
  if (!pending) return;
  const h = await history(db, pending.seq);
  if (!h) throw Error("Missing final ball");
  const highlights = await selectHighlights(h, generate);
  await db.query(
    "update innings_summaries set highlights=$1 where match_id='demo' and final_seq=$2 and attempts=$3 and highlights is null and available_at>clock_timestamp()",
    [JSON.stringify(highlights), pending.seq, pending.attempts],
  );
}
