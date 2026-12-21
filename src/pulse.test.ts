import { test } from "node:test";
import assert from "node:assert/strict";
import { filterPlays, pulse } from "./pulse.js";
test("pulse retains extras and filters the current innings", () => {
  const values = [
    6,
    "wide",
    4,
    0,
    0,
    1,
    1,
    0,
    "noBall",
    0,
    0,
    0,
    "wicket",
    2,
    1,
  ] as const;
  const plays = values.map((value, i) => ({
    value,
    seq: i + 1,
    over: i < 8 ? 1 : 2,
    ordinal: i + 1,
  }));
  const p = pulse(plays);
  assert.equal(p.window.length, 14);
  assert.equal(p.legal, 12);
  assert.equal(p.runs, 11);
  assert.equal(p.partnership, 3);
  assert.equal(filterPlays(plays, "Boundaries").length, 2);
  assert.equal(filterPlays(plays, "Wickets").length, 1);
  assert.equal(filterPlays(plays, "Last over").length, 7);
});
