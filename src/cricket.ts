import { z } from "zod";
export const outcome = z.union([
  z.literal([0, 1, 2, 3, 4, 6]),
  z.enum(["wide", "noBall", "wicket"]),
]);
export type Outcome = z.infer<typeof outcome>;
export function innings(game = 1, target: number | null = null) {
  return {
    game,
    innings: target === null ? 1 : 2,
    target,
    runs: 0,
    wickets: 0,
    legal: 0,
    extras: 0,
    striker: 0,
    partner: 1,
    freeHit: false,
    overRuns: 0,
    ordinal: 0,
    batters: Array.from({ length: 11 }, () => ({ runs: 0, balls: 0 })),
    bowlers: Array.from({ length: 5 }, () => ({
      runs: 0,
      balls: 0,
      wickets: 0,
    })),
  };
}
export type Score = ReturnType<typeof innings>;
export function overs(legal: number) {
  return Math.floor(legal / 6) + "." + (legal % 6);
}
export function rate(runs: number, legal: number) {
  return legal ? ((6 * runs) / legal).toFixed(2) : null;
}
export function ended(s: Score) {
  return (
    s.legal >= 120 ||
    s.wickets >= 10 ||
    (s.target !== null && s.runs >= s.target)
  );
}
export function next(s: Score) {
  if (!ended(s)) return s;
  return s.target === null ? innings(s.game, s.runs + 1) : innings(s.game + 1);
}
export function result(s: Score) {
  if (!ended(s) || s.target === null) return null;
  return s.runs >= s.target
    ? "chased"
    : s.runs === s.target - 1
      ? "tie"
      : "defended";
}
export function deliver(before: Score, input: Outcome) {
  const value = outcome.parse(input);
  if (ended(before) || (before.freeHit && value === "wicket"))
    throw Error("Illegal delivery for state");
  const s = structuredClone(before);
  const over = Math.floor(s.legal / 6) + 1;
  const bowler = (over - 1) % 5;
  const bat = s.batters[s.striker]!,
    arm = s.bowlers[bowler]!;
  const legal = value !== "wide" && value !== "noBall";
  const runs = typeof value === "number" ? value : 0;
  const extra = legal ? 0 : 1;
  s.ordinal++;
  s.runs += runs + extra;
  s.overRuns += runs + extra;
  s.extras += extra;
  arm.runs += runs + extra;
  bat.runs += runs;
  if (value !== "wide") bat.balls++;
  if (value === "noBall") s.freeHit = true;
  if (legal) {
    s.freeHit = false;
    s.legal++;
    arm.balls++;
    if (value === "wicket") {
      s.wickets++;
      arm.wickets++;
      if (s.wickets < 10) s.striker = s.wickets + 1;
    }
    if (runs % 2) [s.striker, s.partner] = [s.partner, s.striker];
  }
  const complete = legal && s.legal % 6 === 0;
  const total = s.overRuns;
  if (complete) {
    s.ordinal = 0;
    s.overRuns = 0;
    if (!ended(s)) [s.striker, s.partner] = [s.partner, s.striker];
  }
  return {
    score: s,
    over,
    bowler,
    ordinal: before.ordinal + 1,
    batter: before.striker,
    value,
    legal,
    runs,
    extra,
    completedRuns: complete ? total : null,
  };
}
export function generate(seed: number, freeHit: boolean) {
  const state = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  const choices: Outcome[] = [
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    2,
    2,
    3,
    4,
    4,
    6,
    "wide",
    "noBall",
    freeHit ? 0 : "wicket",
  ];
  return {
    state,
    value: choices[Math.floor((state / 2 ** 32) * choices.length)]!,
  };
}

const count = z.int().nonnegative();
const figures = z.object({ runs: count, balls: count });
export const scoreSchema = z.object({
  game: count.positive(),
  innings: z.literal([1, 2]),
  target: count.positive().nullable(),
  runs: count,
  wickets: count.max(10),
  legal: count.max(120),
  extras: count,
  striker: count.max(10),
  partner: count.max(10),
  freeHit: z.boolean(),
  overRuns: count,
  ordinal: count,
  batters: z.array(figures).length(11),
  bowlers: z.array(figures.extend({ wickets: count })).length(5),
});
