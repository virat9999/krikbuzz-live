import { createHash } from "node:crypto";
import { z } from "zod";
import { readFileSync } from "node:fs";
export const versions = [
  "0001_core",
  "0002_play",
  "0003_predictions",
  "0004_chat",
  "0005_commentary",
  "0006_outbox",
  "0007_summaries",
  "0008_push",
  "0009_limits",
  "0010_chat_links",
  "0011_push_expiry",
  "0012_push_retry",
  "0013_accounts",
  "0014_platform",
] as const;
export function migrationText(version: (typeof versions)[number]) {
  return readFileSync("sql/" + version + ".sql", "utf8").replaceAll(
    "\r\n",
    "\n",
  );
}

export function migrationPlan(records: unknown) {
  const rows = z
    .array(z.object({ version: z.string(), checksum: z.string() }))
    .parse(records);
  const files = versions.map((version) => {
    const text = migrationText(version);
    return {
      version,
      text,
      hash: createHash("sha256").update(text).digest("hex"),
    };
  });
  for (const [index, row] of rows.entries()) {
    const file = files[index];
    if (!file || file.version !== row.version || file.hash !== row.checksum)
      throw Error("Incompatible migration history at position " + (index + 1));
  }
  return files.slice(rows.length);
}
