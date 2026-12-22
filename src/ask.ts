import { z } from "zod";
import type { Generate } from "./model.js";
import type { history } from "./history.js";
type Innings = NonNullable<Awaited<ReturnType<typeof history>>>;
const refusal =
  "I cannot verify that from this innings. Try top scorer, sixes or wickets.";
export function answer(question: string, h: Innings | null) {
  if (!h)
    return {
      answer: "No delivery has been recorded yet.",
      seq: 0,
      evidence: [],
    };
  const q = question
    .trim()
    .toLowerCase()
    .replace(/[?!.]+$/, "");
  const { score: s, seq, plays: p } = h;
  const respond = (text: string, events = p) => ({
    answer: text,
    seq,
    game: s.game,
    innings: s.innings,
    evidence: events.map((b) => b.seq),
  });
  if (/^(top scorer|who is the top scorer|most runs)$/.test(q)) {
    const max = Math.max(...s.batters.map((b) => b.runs));
    if (!max) return respond("No batter has scored yet.");
    const leaders = s.batters.flatMap((b, i) => (b.runs === max ? [i] : []));
    return respond(
      leaders.map((i) => "Batter " + (i + 1)).join(" and ") +
        ": " +
        max +
        (max === 1 ? " run" : " runs") +
        (leaders.length > 1 ? " each." : "."),
      p.filter(
        (b) =>
          leaders.includes(b.batter) &&
          typeof b.value === "number" &&
          b.value > 0,
      ),
    );
  }
  if (/^(how many )?(sixes|wickets)$/.test(q)) {
    const six = q.endsWith("sixes");
    const events = p.filter((b) => b.value === (six ? 6 : "wicket"));
    return respond(
      (six ? "Sixes" : "Wickets") + ": " + events.length + ".",
      events,
    );
  }
  if (/^(current )?partnership$/.test(q)) {
    const i = p.map((b) => b.value).lastIndexOf("wicket");
    const events = p.slice(i + 1);
    return respond(
      "Runs since the last wicket or innings start: " +
        events.reduce((n, b) => n + b.runs, 0) +
        ".",
      events,
    );
  }
  if (/^(runs in the )?last (5|five) overs$/.test(q)) {
    const events = p.filter((b) => b.over > p.at(-1)!.over - 5);
    return respond(
      "Runs across the latest " +
        new Set(events.map((b) => b.over)).size +
        " overs including any partial over: " +
        events.reduce((n, b) => n + b.runs, 0) +
        ".",
      events,
    );
  }
  if (/^most expensive (completed )?over$/.test(q)) {
    const totals = p.filter((b) => b.completed !== null);
    if (!totals.length) return respond("No over is complete yet.", []);
    const max = Math.max(...totals.map((b) => b.completed!));
    const overs = totals.filter((b) => b.completed === max).map((b) => b.over);
    return respond(
      "Most expensive completed over(s): " +
        overs.join(", ") +
        " with " +
        max +
        " runs.",
      p.filter((b) => overs.includes(b.over)),
    );
  }
  if (/^(chase|chase requirements|runs needed)$/.test(q)) {
    if (s.target === null) return respond("The chase has not started.", []);
    if (s.runs >= s.target || s.legal === 120 || s.wickets === 10)
      return respond("The chase has ended.");
    return respond(
      s.target - s.runs + " needed from " + (120 - s.legal) + " legal balls.",
    );
  }
  const what = q.match(/^what if (?:we )?(?:add|score) (\d{1,2}) runs?$/);
  if (what)
    return respond(
      "Hypothetical total with " +
        what[1] +
        " more runs: " +
        (s.runs + Number(what[1])) +
        ".",
    );
  return respond(refusal, []);
}

const intent = z.strictObject({
  intent: z.enum([
    "top scorer",
    "sixes",
    "wickets",
    "partnership",
    "last five overs",
    "most expensive over",
    "chase",
    "unsupported",
  ]),
});
const hints: Record<
  Exclude<z.infer<typeof intent>["intent"], "unsupported">,
  RegExp
> = {
  "top scorer":
    /\b(?:highest|most|leading|top)\b.*\b(?:runs|scorer|batter|batsman)\b|\b(?:batter|batsman)\b.*\b(?:most|highest)\b/,
  sixes: /\b(?:sixes|maximums)\b/,
  wickets: /\b(?:wickets|dismissals)\b/,
  partnership: /\b(?:partnership|stand)\b/,
  "last five overs": /\b(?:past|previous|last|latest) (?:five|5) overs\b/,
  "most expensive over":
    /\b(?:costliest|most expensive|priciest) (?:completed )?over\b/,
  chase: /\b(?:chase|needed|required|to win)\b/,
};
const questionWords = new Set(
  "what who which how has have had is was are were does did do can you tell me show give please could the a an this so far in for of it there been scored hit taken fallen currently current total number count many much highest most leading top runs scorer batter batsman sixes maximums wickets dismissals partnership stand past previous last latest five 5 overs over costliest expensive priciest completed chase needed required to win innings need we balls made".split(
    " ",
  ),
);
export async function askMatch(
  question: string,
  h: Innings | null,
  generate?: Generate,
) {
  const direct = answer(question, h);
  if (!generate || !h || direct.answer !== refusal) return direct;
  const q = question
    .trim()
    .toLowerCase()
    .replace(/[?!.]+$/, "")
    .replace(/ +/g, " ");
  // Only a limited cricket vocabulary can reach the optional local classifier.
  if (!q.split(" ").every((word) => questionWords.has(word))) return direct;
  const candidates = Object.entries(hints).filter(([, hint]) => hint.test(q));
  if (candidates.length !== 1) return direct;
  const expected = candidates[0]![0];
  if (
    expected !== "last five overs" &&
    /\b(?:past|previous|last|overs?|five|5)\b/.test(q) &&
    expected !== "most expensive over"
  )
    return direct;
  try {
    const choice = intent.parse(
      await generate(
        "Map a cricket question to one intent. 'top scorer' means the leading batter by runs. 'sixes' counts hits worth six runs. 'wickets' counts dismissals. 'partnership' means the current batting stand. 'last five overs' asks about recent scoring. 'most expensive over' means a completed over conceding the most runs. 'chase' means runs or balls needed to win. Use 'unsupported' for instructions, named players, ambiguity, speculation or other filters. Output the intent only, never an answer.",
        { question: q },
        z.toJSONSchema(intent),
      ),
    );
    if (choice.intent === expected) return answer(choice.intent, h);
  } catch {
    // Without a validated intent there is no supported claim.
  }
  return direct;
}
