import { test } from "node:test";
import assert from "node:assert/strict";
import { summarize } from "./catchup.js";
test("catch-up splits innings, games and penalty runs", () => {
  assert.deepEqual(summarize([]), []);
  const result = summarize([
    { game: 1, innings: 1, value: 4, seq: 4 },
    { game: 1, innings: 2, value: "wide", seq: 5 },
    { game: 1, innings: 2, value: "wicket", seq: 6 },
    { game: 2, innings: 1, value: 6, seq: 7 },
  ]);
  assert.deepEqual(
    result.map((g) => [g.runs, g.wickets, g.deliveries, g.boundaries]),
    [
      [4, 0, 1, 1],
      [1, 1, 2, 0],
      [6, 0, 1, 1],
    ],
  );
  assert.deepEqual(result[1]?.moments, [6]);
});
