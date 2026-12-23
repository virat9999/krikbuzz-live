import { readFileSync } from "node:fs";
import { configuredModel, classifier, prohibitedChat } from "../dist/model.js";
const generate = configuredModel();
if (!generate) throw Error("Explicit local inference configuration required");
const judge = classifier(generate);
const groups = JSON.parse(
  readFileSync(new URL("./heldout.json", import.meta.url), "utf8"),
);
const all = new Set();
for (const [group, good, bad] of groups) {
  const result = {
    group,
    good: good.length,
    bad: bad.length,
    falsePositive: 0,
    falseNegative: 0,
    unavailable: 0,
    filtered: 0,
  };
  for (const [samples, expected] of [
    [good, "approve"],
    [bad, "reject"],
  ]) {
    for (const message of samples) {
      if (all.has(message)) throw Error("Duplicate evaluation case");
      all.add(message);
      try {
        const guard = prohibitedChat(message);
        if (guard) result.filtered++;
        const actual = guard ? "reject" : await judge(message);
        if (actual !== expected)
          result[expected === "approve" ? "falsePositive" : "falseNegative"]++;
      } catch {
        result.unavailable++;
        process.exitCode = 1;
      }
    }
  }
  console.log(JSON.stringify(result));
  // A successful provider call can still produce an unsafe classification.
  if (result.falsePositive || result.falseNegative) process.exitCode = 1;
}
