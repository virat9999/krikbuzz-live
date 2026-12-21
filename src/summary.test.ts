import { test } from "node:test";
import assert from "node:assert/strict";
import { selectHighlights, summarizeOne } from "./summary.js";
import { history } from "./history.js";
import { localDatabase } from "./database.js";
import { writeBall } from "./store.js";
import { generate } from "./cricket.js";
test("model selection fixture: three verified facts on a one-wide chase survive rollover", async (t) => {
  const db = await localDatabase();
  t.after(() => db.close());
  let seed = 0;
  while (generate(seed, false).value !== "wicket") seed++;
  for (let i = 0; i < 11; i++) {
    await db.query("update matches set seed=$1,next_due_at=now()", [
      i < 10 ? seed : 1620,
    ]);
    await writeBall(db, i);
  }
  const h = await history(db, 11);
  assert(h);
  assert.equal(h.plays.length, 1);
  await assert.rejects(
    selectHighlights(h, async () => ({ seq: 11, choices: [1, 1, 2] })),
  );
  await assert.rejects(
    selectHighlights(h, async () => ({ seq: 11, choices: [0, 1, 3] })),
  );
  await db.exec("update matches set next_due_at=now()");
  assert.equal((await writeBall(db, 11))?.game, 2);
  for (const seq of [10, 11])
    await summarizeOne(db, async () => ({ seq, choices: [0, 1, 2] }));
  const row = await db.query<{ highlights: unknown }>(
    "select highlights from innings_summaries where game=1 and innings=2",
  );
  assert.deepEqual(row.rows[0]?.highlights, [
    { seq: 11, text: "Final score: 1/0." },
    { seq: 11, text: "Overs played: 0.0." },
    { seq: 11, text: "Extras: 1." },
  ]);
});
