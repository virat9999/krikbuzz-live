import type { Database } from "./db.js";
import { setTimeout as delay } from "node:timers/promises";
export const channel = "krikbuzz:demo:balls";
export type Publish = (key: string, data: string) => Promise<unknown>;
export async function relayOnce(db: Database, publish: Publish) {
  return db.transaction(async (tx) => {
    // Lock the oldest outstanding row only. Never skip it for a newer one.
    const rows = await tx.query<{ seq: string }>(
      "select seq::text as seq from outbox o where match_id='demo' and published_at is null order by o.seq limit 1 for update",
    );
    const event = rows.rows[0];
    if (!event) return false;
    await publish(channel, event.seq);
    await tx.query(
      "update outbox set published_at=clock_timestamp() where match_id='demo' and seq=$1",
      [event.seq],
    );
    return true;
  });
}
export async function relay(
  db: Database,
  publish: Publish,
  signal: AbortSignal,
) {
  while (!signal.aborted) {
    try {
      if (!(await relayOnce(db, publish))) await delay(100);
    } catch {
      console.warn("Outbox delivery paused");
      await delay(2000);
    }
  }
}
