import { useState, useEffect, useRef } from "react";
import { NAV_ITEMS } from "./routes";
import type { FixtureItem } from "./useFixtures";
import { UiIcon } from "./Icons";

type SearchEntry = {
  id: string;
  title: string;
  subtitle: string;
  path: string;
  kind: "Match" | "Page";
};

export function GlobalSearch({
  open,
  onClose,
  onNavigate,
  fixtures,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (path: string) => void;
  fixtures: FixtureItem[];
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  if (!open) return null;

  const entries: SearchEntry[] = [
    ...fixtures.map((f) => ({
      id: "m-" + f.id,
      title: f.name,
      subtitle: `${f.format} · ${f.source === "simulated" ? "Simulated" : "Provider"} · ${f.status}`,
      path: f.id === "demo" ? "/match/demo" : "/live",
      kind: "Match" as const,
    })),
    ...NAV_ITEMS.map((item) => ({
      id: "p-" + item.id,
      title: item.label,
      subtitle: item.group,
      path: item.path,
      kind: "Page" as const,
    })),
  ];

  const q = query.trim().toLowerCase();
  const filtered = q
    ? entries.filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          e.subtitle.toLowerCase().includes(q),
      )
    : entries.slice(0, 12);

  function choose(entry: SearchEntry | undefined) {
    if (!entry) return;
    onNavigate(entry.path);
    onClose();
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Global search"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          setActive((i) => Math.min(filtered.length - 1, i + 1));
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          setActive((i) => Math.max(0, i - 1));
        } else if (e.key === "Enter") {
          e.preventDefault();
          choose(filtered[active]);
        }
      }}
    >
      <div className="modal-card">
        <div className="feed-row">
          <strong>Search matches, teams, and views</strong>
          <button
            type="button"
            className="icon-btn ghost"
            aria-label="Close search"
            onClick={onClose}
          >
            <UiIcon name="close" />
          </button>
        </div>
        <input
          ref={inputRef}
          className="input"
          type="search"
          placeholder="Search Coastal Kings, Deccan Hawks, Analytics…"
          aria-label="Search query"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
        />
        <div className="scroll-list" role="listbox" aria-label="Search results">
          {filtered.length === 0 ? (
            <p className="muted">No matching teams, fixtures, or pages.</p>
          ) : (
            filtered.map((entry, idx) => (
              <button
                key={entry.id}
                type="button"
                role="option"
                aria-selected={idx === active}
                className="feed-item feed-item-btn"
                aria-pressed={idx === active}
                onMouseEnter={() => setActive(idx)}
                onClick={() => choose(entry)}
              >
                <div className="feed-row">
                  <strong>{entry.title}</strong>
                  <span className="pill off">{entry.kind}</span>
                </div>
                <span className="muted">{entry.subtitle}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
