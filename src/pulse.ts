import type { Outcome } from "./cricket.js";
export type Play = {
  batter?: number;
  seq: number;
  value: Outcome;
  over: number;
  ordinal: number;
};
export function label(value: Outcome) {
  return value === 0
    ? "Dot"
    : value === "noBall"
      ? "No ball"
      : value === "wide"
        ? "Wide"
        : value === "wicket"
          ? "Wicket"
          : String(value);
}
export function pulse(plays: Play[]) {
  let legal = 0,
    start = 0;
  for (let i = plays.length - 1; i >= 0; i--) {
    const v = plays[i]!.value;
    if (v !== "wide" && v !== "noBall" && ++legal === 13) {
      start = i + 1;
      break;
    }
  }
  const window = plays.slice(start);
  const lastWicket = plays.map((p) => p.value).lastIndexOf("wicket");
  const partnership = plays
    .slice(lastWicket + 1)
    .reduce((n, p) => n + (typeof p.value === "number" ? p.value : 1), 0);
  return {
    window,
    partnership,
    legal: Math.min(12, legal),
    runs: window.reduce(
      (n, p) =>
        n +
        (typeof p.value === "number" ? p.value : p.value === "wicket" ? 0 : 1),
      0,
    ),
  };
}
export function filterPlays(plays: Play[], filter: string) {
  const last = plays.at(-1)?.over;
  return plays.filter((p) =>
    filter === "Wickets"
      ? p.value === "wicket"
      : filter === "Boundaries"
        ? p.value === 4 || p.value === 6
        : filter === "Last over"
          ? p.over === last
          : true,
  );
}
