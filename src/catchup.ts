import type { Outcome } from "./cricket.js";
type Missed = { seq: number; game: number; innings: number; value: Outcome };
export function summarize(events: Missed[]) {
  const groups: {
    game: number;
    innings: number;
    runs: number;
    wickets: number;
    deliveries: number;
    boundaries: number;
    moments: number[];
  }[] = [];
  for (const b of events) {
    let g = groups.at(-1);
    if (!g || g.game !== b.game || g.innings !== b.innings) {
      g = {
        game: b.game,
        innings: b.innings,
        runs: 0,
        wickets: 0,
        deliveries: 0,
        boundaries: 0,
        moments: [],
      };
      groups.push(g);
    }
    g.deliveries++;
    g.runs +=
      typeof b.value === "number" ? b.value : b.value === "wicket" ? 0 : 1;
    if (b.value === "wicket") g.wickets++;
    if (b.value === 4 || b.value === 6) g.boundaries++;
    if (b.value === 4 || b.value === 6 || b.value === "wicket")
      g.moments.push(b.seq);
  }
  return groups;
}
