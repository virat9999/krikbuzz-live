import { useEffect, useState, useRef } from "react";
import { z } from "zod";
import type { Play } from "../src/pulse";

const batch = z.object({
  configured: z.boolean(),
  lines: z
    .array(
      z.object({
        seq: z.int().positive(),
        line: z.string().nullable(),
        pending: z.boolean(),
      }),
    )
    .max(32),
});
// A filter can include nonconsecutive deliveries. Never join by display position.
export function useLines(events: Play[], saving: boolean) {
  const [lines, show] = useState(new Map<number, string>());
  const loaded = useRef(new Map<number, string>());
  const [failed, fail] = useState(false);
  const [revision, retry] = useState(0);
  const ids = saving ? "" : events.map((p) => p.seq).join(",");
  useEffect(() => {
    if (!ids) return;
    const controller = new AbortController();
    const active = new Set(ids.split(",").map(Number));
    let timer = 0;
    fail(false);
    const cached = new Map(
      [...loaded.current].filter(([seq]) => active.has(seq)),
    );
    loaded.current = cached;
    for (const seq of cached.keys()) active.delete(seq);
    show(new Map(cached));
    async function read() {
      try {
        const pending = [...active].reverse();
        while (pending.length) {
          const chunk = pending.splice(0, 32);
          const r = await fetch(
            "/api/matches/demo/commentary?ids=" + chunk.join(","),
            {
              signal: AbortSignal.any([
                controller.signal,
                AbortSignal.timeout(6000),
              ]),
              cache: "no-store",
            },
          );
          if (!r.ok) throw Error();
          const result = batch.parse(await r.json());
          if (controller.signal.aborted) return;
          const expected = new Set(chunk);
          if (
            result.lines.some((row) => !expected.delete(row.seq)) ||
            expected.size
          )
            throw Error();
          const updates = new Map<number, string>();
          for (const row of result.lines) {
            if (row.line || !result.configured || !row.pending)
              active.delete(row.seq);
            if (row.line) {
              updates.set(row.seq, row.line);
              cached.set(row.seq, row.line);
            } else if (result.configured)
              updates.set(
                row.seq,
                row.pending ? "Commentary pending" : "Commentary unavailable",
              );
          }
          show((old) => new Map([...old, ...updates]));
        }
        if (active.size) timer = window.setTimeout(read, 2000);
      } catch {
        if (!controller.signal.aborted) fail(true);
      }
    }
    void read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [ids, revision]);
  return { lines, failed: !!ids && failed, reload: () => retry((n) => n + 1) };
}
