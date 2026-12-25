import { test } from "node:test";
import assert from "node:assert/strict";
import { deliver, innings } from "./cricket.js";
import { computeAnalytics, type AnalyticsPlay } from "./analytics.js";

test("computeAnalytics calculates worm, manhattan, boundaries, partnerships and projected score", () => {
  let score = innings(1, null);
  const plays: AnalyticsPlay[] = [];
  const sequence = [4, 0, 6, 1, 2, 0, 4, "wide", 0, "wicket", 1, 1, 0] as const;
  for (let i = 0; i < sequence.length; i++) {
    const d = deliver(score, sequence[i]!);
    score = d.score;
    plays.push({
      seq: i + 1,
      value: d.value,
      over: d.over,
      ordinal: d.ordinal,
      batter: d.batter,
      runs: d.runs + d.extra,
    });
  }
  const result = computeAnalytics(score, plays);
  assert.equal(result.totalRunsRecorded, score.runs);
  assert.equal(result.boundaries.fours, 2);
  assert.equal(result.boundaries.sixes, 1);
  assert.equal(result.boundaries.boundaryRuns, 14);
  assert.equal(result.boundaries.extras, 1);
  assert.equal(result.manhattan.length, 2);
  assert.equal(result.manhattan[0]?.runs, 13);
  assert.equal(result.manhattan[1]?.wickets, 1);
  assert.equal(result.worm.at(-1)?.runs, score.runs);
  assert.equal(result.partnerships.length, 2);
  assert.equal(result.partnerships[0]?.runs, 18);
  assert.equal(result.partnerships[1]?.active, true);
  assert.equal(result.projectedScore, 200);
  // First innings has no chase win probability
  assert.equal(result.winProbability, null);
  assert.equal(result.chasePressure, null);
});

test("computeAnalytics qualifies 2nd-innings win probability only with sufficient legal balls", () => {
  let score = innings(1, 150);
  const plays: AnalyticsPlay[] = [];
  const early = deliver(score, 4);
  score = early.score;
  plays.push({
    seq: 1,
    value: early.value,
    over: early.over,
    ordinal: early.ordinal,
    runs: 4,
  });
  assert.equal(computeAnalytics(score, plays).winProbability, null);

  for (let i = 0; i < 6; i++) {
    const d = deliver(score, 1);
    score = d.score;
    plays.push({
      seq: i + 2,
      value: d.value,
      over: d.over,
      ordinal: d.ordinal,
      runs: 1,
    });
  }
  const analytics = computeAnalytics(score, plays);
  assert(analytics.winProbability !== null);
  assert.equal(
    analytics.winProbability.chasingPct + analytics.winProbability.defendingPct,
    100,
  );
  assert.equal(analytics.winProbability.model, "logistic-runrate-wickets-v1");
  assert(analytics.winProbability.qualification.length > 0);
  assert(analytics.chasePressure !== null);
  assert.equal(analytics.chasePressure.need, 140);
});
