import { ended, type Outcome, type Score } from "./cricket.js";

export type AnalyticsPlay = {
  seq: number;
  value: Outcome;
  over: number;
  ordinal: number;
  batter?: number;
  runs?: number;
};

export type OverSummary = {
  over: number;
  runs: number;
  wickets: number;
  fours: number;
  sixes: number;
  extras: number;
  legal: number;
  endSeq: number;
};

export type WormPoint = {
  over: number;
  runs: number;
  wickets: number;
  seq: number;
};

export type Partnership = {
  wicketNumber: number;
  runs: number;
  balls: number;
  startSeq: number;
  endSeq: number;
  active: boolean;
};

export type WinProbability = {
  chasingPct: number;
  defendingPct: number;
  model: "logistic-runrate-wickets-v1";
  qualification: string;
};

export type MomentumNote = {
  label: "Batting surge" | "Bowling squeeze" | "Balanced" | "Insufficient data";
  recentRate: number | null;
  inningsRate: number | null;
  recentWickets: number;
  recentLegal: number;
  methodology: string;
};

function runsOf(value: Outcome) {
  return typeof value === "number" ? value : value === "wicket" ? 0 : 1;
}

export function isLegal(value: Outcome) {
  return value !== "wide" && value !== "noBall";
}

export function computeAnalytics(score: Score, plays: AnalyticsPlay[]) {
  const overMap = new Map<number, OverSummary>();
  let cumulativeRuns = 0;
  let cumulativeWickets = 0;
  let fours = 0;
  let sixes = 0;
  let boundaryRuns = 0;
  const partnerships: Partnership[] = [];
  let pRuns = 0;
  let pBalls = 0;
  let pStart = plays[0]?.seq ?? 0;

  for (const p of plays) {
    const r = p.runs ?? runsOf(p.value);
    const legal = isLegal(p.value);
    cumulativeRuns += r;
    if (p.value === "wicket") cumulativeWickets++;
    if (p.value === 4) {
      fours++;
      boundaryRuns += 4;
    }
    if (p.value === 6) {
      sixes++;
      boundaryRuns += 6;
    }
    const existing = overMap.get(p.over) ?? {
      over: p.over,
      runs: 0,
      wickets: 0,
      fours: 0,
      sixes: 0,
      extras: 0,
      legal: 0,
      endSeq: p.seq,
    };
    existing.runs += r;
    if (p.value === "wicket") existing.wickets++;
    if (p.value === 4) existing.fours++;
    if (p.value === 6) existing.sixes++;
    if (!legal) existing.extras++;
    else existing.legal++;
    existing.endSeq = p.seq;
    overMap.set(p.over, existing);

    pRuns += r;
    if (legal) pBalls++;
    if (p.value === "wicket") {
      partnerships.push({
        wicketNumber: partnerships.length + 1,
        runs: pRuns,
        balls: pBalls,
        startSeq: pStart,
        endSeq: p.seq,
        active: false,
      });
      pRuns = 0;
      pBalls = 0;
      pStart = p.seq + 1;
    }
  }

  if (pBalls > 0 || pRuns > 0) {
    partnerships.push({
      wicketNumber: partnerships.length + 1,
      runs: pRuns,
      balls: pBalls,
      startSeq: pStart,
      endSeq: plays.at(-1)?.seq ?? pStart,
      active: !ended(score),
    });
  }

  const manhattan = [...overMap.values()].sort((a, b) => a.over - b.over);
  let running = 0;
  const worm: WormPoint[] = [{ over: 0, runs: 0, wickets: 0, seq: 0 }];
  for (const ov of manhattan) {
    running += ov.runs;
    worm.push({
      over: ov.over,
      runs: running,
      wickets: ov.wickets,
      seq: ov.endSeq,
    });
  }
  // Suppress unused variable lint while tracking total wickets for sanity
  void cumulativeWickets;

  const totalBoundaries = fours + sixes;
  const boundaryPct =
    score.runs > 0 ? Math.round((boundaryRuns / score.runs) * 1000) / 10 : null;
  const legalCount = plays.filter((p) => isLegal(p.value)).length;
  const boundaryFrequency =
    totalBoundaries > 0 && legalCount > 0
      ? Math.round((legalCount / totalBoundaries) * 10) / 10
      : null;

  const crr =
    score.legal > 0
      ? Math.round(((6 * score.runs) / score.legal) * 100) / 100
      : null;
  const remainingBalls = 120 - score.legal;
  const need =
    score.target !== null ? Math.max(0, score.target - score.runs) : null;
  const rrr =
    need !== null && remainingBalls > 0 && !ended(score)
      ? Math.round(((6 * need) / remainingBalls) * 100) / 100
      : null;

  // Projected score only when mathematically meaningful (at least 2 completed overs, in progress)
  const projectedScore =
    score.legal >= 12 && !ended(score) && score.target === null
      ? Math.round((score.runs / score.legal) * 120)
      : null;

  // Win probability only in 2nd innings with target and >= 6 legal balls, explicitly qualified
  let winProbability: WinProbability | null = null;
  if (score.target !== null && score.legal >= 6 && !ended(score)) {
    const ballsLeft = Math.max(1, 120 - score.legal);
    const wicketsInHand = Math.max(0, 10 - score.wickets);
    const currentRate = (6 * score.runs) / score.legal;
    const requiredRate =
      (6 * Math.max(0, score.target - score.runs)) / ballsLeft;
    // Simple deterministic logistic model on rate gap and wicket resource cushion
    const zScore =
      (currentRate - requiredRate) * 0.42 + (wicketsInHand - 5) * 0.25;
    const raw = 1 / (1 + Math.exp(-zScore));
    const chasingPct = Math.max(2, Math.min(98, Math.round(raw * 100)));
    winProbability = {
      chasingPct,
      defendingPct: 100 - chasingPct,
      model: "logistic-runrate-wickets-v1",
      qualification:
        "Deterministic heuristic estimate from current vs. required run rate and wickets in hand. Informational only.",
    };
  }

  // Recent 12 legal balls window momentum note (deterministic, transparent)
  let recentLegal = 0;
  let recentStart = plays.length;
  for (let i = plays.length - 1; i >= 0; i--) {
    if (isLegal(plays[i]!.value)) {
      recentLegal++;
      if (recentLegal === 12) {
        recentStart = i;
        break;
      }
    }
    recentStart = i;
  }
  const recentSlice = plays.slice(recentStart);
  const recentRuns = recentSlice.reduce(
    (sum, p) => sum + (p.runs ?? runsOf(p.value)),
    0,
  );
  const recentWickets = recentSlice.filter((p) => p.value === "wicket").length;
  const recentRate =
    recentLegal > 0
      ? Math.round(((6 * recentRuns) / recentLegal) * 100) / 100
      : null;

  let momentum: MomentumNote;
  if (recentLegal < 6 || crr === null || recentRate === null) {
    momentum = {
      label: "Insufficient data",
      recentRate,
      inningsRate: crr,
      recentWickets,
      recentLegal,
      methodology:
        "Compares the last 12 legal balls (plus intervening extras) to the innings run rate and wicket count once at least 6 legal balls are recorded.",
    };
  } else {
    const diff = recentRate - crr;
    const label =
      recentWickets >= 2 || diff <= -1.75
        ? "Bowling squeeze"
        : diff >= 1.75 && recentWickets === 0
          ? "Batting surge"
          : "Balanced";
    momentum = {
      label,
      recentRate,
      inningsRate: crr,
      recentWickets,
      recentLegal,
      methodology:
        "Batting surge requires recent rate >= +1.75 above innings CRR with 0 wickets; Bowling squeeze requires >= 2 wickets or recent rate <= -1.75 below innings CRR.",
    };
  }

  const chasePressure =
    score.target !== null && need !== null && !ended(score)
      ? {
          need,
          remainingBalls,
          rrr,
          crr,
          rateGap:
            rrr !== null && crr !== null
              ? Math.round((rrr - crr) * 100) / 100
              : null,
          pressureLabel:
            rrr === null
              ? "In progress"
              : rrr <= 6
                ? "Comfortable"
                : rrr <= 9.5
                  ? "Moderate"
                  : rrr <= 13
                    ? "High"
                    : "Extreme",
        }
      : null;

  return {
    worm,
    manhattan,
    boundaries: {
      fours,
      sixes,
      boundaryRuns,
      boundaryPct,
      boundaryFrequency,
      extras: score.extras,
    },
    partnerships,
    crr,
    rrr,
    projectedScore,
    winProbability,
    chasePressure,
    momentum,
    totalRunsRecorded: cumulativeRuns,
    totalDeliveries: plays.length,
    complete:
      plays.length === 0
        ? score.legal === 0 && score.ordinal === 0
        : plays[0]?.over === 1 && plays[0]?.ordinal === 1,
  };
}
