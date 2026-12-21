import { useState, useEffect } from "react";
import { z } from "zod";
import { filterPlays, label, type Play } from "../src/pulse";
const summary = z.object({
  game: z.int(),
  innings: z.int(),
  highlights: z.array(z.object({ seq: z.int(), text: z.string() })).length(3),
});
export function Timeline({
  plays,
  seek,
  game,
  innings,
}: {
  plays: Play[];
  seek: (seq: number) => void;
  game: number;
  innings: number;
}) {
  const [filter, select] = useState("Last over");
  const [items, show] = useState<z.infer<typeof summary>[]>([]);
  const [failure, fail] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    fetch("/api/matches/demo/summaries", { signal: c.signal })
      .then((r) => r.json())
      .then((raw) =>
        show(z.object({ summaries: z.array(summary) }).parse(raw).summaries),
      )
      .catch(() => {
        if (!c.signal.aborted) fail(true);
      });
    return () => c.abort();
  }, [game, innings]);
  const events = filterPlays(plays, filter);
  return (
    <>
      <label>
        Innings timeline{" "}
        <select value={filter} onChange={(e) => select(e.target.value)}>
          {["Last over", "Wickets", "Boundaries", "All"].map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </label>
      <div className="messages">
        {events.length ? (
          [...events].reverse().map((p) => (
            <button key={p.seq} onClick={() => seek(p.seq)}>
              #{p.seq} · Over {p.over} · {label(p.value)}
            </button>
          ))
        ) : (
          <p>No matching deliveries loaded.</p>
        )}
      </div>
      {failure && <p>Highlights unavailable.</p>}
      {items.map((h) => (
        <details key={h.game + "-" + h.innings}>
          <summary>
            Game {h.game} · Innings {h.innings} highlights
          </summary>
          {h.highlights.map((m, i) => (
            <button key={i} onClick={() => seek(m.seq)}>
              {m.text} #{m.seq}
            </button>
          ))}
        </details>
      ))}
    </>
  );
}
