import { test } from "node:test";
import assert from "node:assert/strict";
import { innings, deliver } from "./cricket.js";
import { battingCard } from "./card.js";
test("scorecard separates absent history, boundaries, outs and the surviving batter", () => {
  const first = deliver(innings(), 4);
  let s = deliver(first.score, "wicket").score;
  const rows = battingCard(s, [{ ...first, seq: 1 }], true);
  assert.equal(rows[0]?.fours, 1);
  assert.deepEqual(
    rows.slice(0, 4).map((r) => r.status),
    ["Out", "Batting", "Striker", "Yet to bat"],
  );
  assert.equal(battingCard(s, [], false)[0]?.fours, null);
  while (s.wickets < 10) s = deliver(s, "wicket").score;
  assert.equal(
    battingCard(s, [], false).filter((r) => r.status === "Out").length,
    10,
  );
});
