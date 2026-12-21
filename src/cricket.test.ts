import { test } from "node:test";
import assert from "node:assert/strict";
import {
  deliver,
  innings,
  rate,
  overs,
  generate,
  next,
  result,
  ended,
  type Outcome,
} from "./cricket.js";
function play(...values: Outcome[]) {
  return values.reduce<ReturnType<typeof innings>>(
    (s, x) => deliver(s, x).score,
    innings(),
  );
}
test("rates, strike, free hit and wicket on sixth legal ball", () => {
  assert.equal(overs(63), "10.3");
  assert.equal(rate(85, 63), "8.10");
  assert.equal(rate(0, 0), null);
  let s = play(1, "noBall", "wide");
  assert.equal(s.striker, 1);
  assert.equal(s.legal, 1);
  assert.equal(s.runs, 3);
  assert.throws(() => deliver(s, "wicket"));
  s = deliver(s, 2).score;
  assert(!s.freeHit);
  s = play(0, 0, 0, 0, 0, "wicket");
  assert.equal(s.striker, 1);
  assert.equal(s.partner, 2);
});
test("all out, wide chase, tie, game rollover and last ball", () => {
  const all = play(...Array<Outcome>(10).fill("wicket"));
  assert(ended(all));
  assert.throws(() => deliver(all, 0));
  const chase = next(all);
  assert.equal(chase.target, 1);
  const win = deliver(chase, "wide").score;
  assert.equal(result(win), "chased");
  assert.equal(win.legal, 0);
  assert.equal(next(win).game, 2);
  const tie = Array.from({ length: 120 }).reduce<typeof chase>(
    (s) => deliver(s, 0).score,
    chase,
  );
  assert.equal(result(tie), "tie");
  assert.equal(tie.legal, 120);
});
test("repeatable continuous play reconciles every batter and bowler", () => {
  let seed = 42,
    s = innings();
  for (let i = 0; i < 3000; i++) {
    const draw = generate(seed, s.freeHit);
    seed = draw.state;
    const ball = deliver(s, draw.value);
    const a = ball.score;
    assert.equal(
      a.runs,
      a.batters.reduce((n, b) => n + b.runs, a.extras),
    );
    assert.equal(
      a.runs,
      a.bowlers.reduce((n, b) => n + b.runs, 0),
    );
    assert.equal(
      a.legal,
      a.bowlers.reduce((n, b) => n + b.balls, 0),
    );
    assert(a.bowlers.every((b) => b.balls <= 24));
    assert.equal(
      a.wickets,
      a.bowlers.reduce((n, b) => n + b.wickets, 0),
    );
    s = next(a);
  }
  assert(s.game > 10);
});
