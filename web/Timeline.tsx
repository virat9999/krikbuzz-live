import { Commentary } from "./Community";
import { useLines } from "./useLines";
import { useState, useEffect, useRef, useLayoutEffect } from "react";
import { z } from "zod";
import { filterPlays, label, type Play } from "../src/pulse";
const summary = z.object({
  game: z.int(),
  innings: z.int(),
  highlights: z.array(z.object({ seq: z.int(), text: z.string() })).length(3),
});
export function Timeline({
  saving,
  selected,
  plays,
  seek,
  game,
  innings,
}: {
  saving: boolean;
  selected?: number;
  plays: Play[];
  seek: (seq: number) => void;
  game: number;
  innings: number;
}) {
  const [filter, select] = useState("Last over");
  const [items, show] = useState<z.infer<typeof summary>[]>([]);
  const [failure, fail] = useState(false);
  useEffect(() => {
    fail(false);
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
  const [reading, read] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ element: HTMLElement; offset: number } | undefined>(
    undefined,
  );
  const events = filterPlays(plays, filter);
  const { lines, failed, reload } = useLines(events, saving);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const saved = anchor.current;
    if (reading && saved && el.contains(saved.element))
      el.scrollTop +=
        saved.element.getBoundingClientRect().top -
        el.getBoundingClientRect().top -
        saved.offset;
    else el.scrollTop = 0;
  }, [plays, reading, filter, lines]);
  useEffect(() => read(false), [game, innings]);
  return (
    <>
      <label>
        Innings timeline{" "}
        <select
          value={filter}
          onChange={(e) => {
            read(false);
            select(e.target.value);
          }}
        >
          {["Last over", "Wickets", "Boundaries", "All"].map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </label>
      {selected !== undefined && (
        <div className="answer">
          <b>Selected delivery #{selected}</b>
          <Commentary seq={selected} saving={saving} />
        </div>
      )}
      {reading && <button onClick={() => read(false)}>Latest delivery</button>}
      {failed && <button onClick={reload}>Retry commentary</button>}
      <div
        ref={list}
        className="messages timeline"
        onScroll={(e) => {
          const el = e.currentTarget;
          const top = el.getBoundingClientRect().top;
          const element = Array.from(el.querySelectorAll("button")).find(
            (b) => b.getBoundingClientRect().bottom > top,
          );
          anchor.current = element
            ? { element, offset: element.getBoundingClientRect().top - top }
            : undefined;
          read(el.scrollTop > 4);
        }}
      >
        {events.length ? (
          [...events].reverse().map((p) => (
            <button
              aria-pressed={selected === p.seq}
              key={p.seq}
              onClick={() => seek(p.seq)}
            >
              <span>
                #{p.seq} · Over {p.over}
                {!saving && lines.has(p.seq) && (
                  <span className="deliveryLine">{lines.get(p.seq)}</span>
                )}
              </span>
              <b data-run={label(p.value)}>{label(p.value)}</b>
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
