import { ended, type Score } from "./cricket.js";
import type { Play } from "./pulse.js";
export function battingCard(s: Score, plays: Play[], complete: boolean) {
  return s.batters.map((b, i) => {
    const active = i === s.partner || (i === s.striker && s.wickets < 10);
    const status = active
      ? ended(s)
        ? "Not out"
        : i === s.striker
          ? "Striker"
          : "Batting"
      : i > s.wickets + 1
        ? "Yet to bat"
        : "Out";
    const boundaries = (runs: number) =>
      complete
        ? plays.filter((p) => p.batter === i && p.value === runs).length
        : null;
    return { ...b, status, fours: boundaries(4), sixes: boundaries(6) };
  });
}
