import { useState } from "react";
import { SourceBadge, type LiveView } from "../ScoreHero";
import type { FixturesData, MatchResultRow } from "../useFixtures";

function formatMargin(margin: string | null, outcome: string): string {
  const raw = margin ?? outcome;
  return raw
    .replace(/\b1 runs\b/gi, "1 run")
    .replace(/\b1 wickets\b/gi, "1 wicket")
    .replace(/\b1 balls\b/gi, "1 ball");
}

function cleanMatchName(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}

export function LiveMatchesView({
  f,
  fixtures,
  loading,
  error,
  onReload,
  onNavigate,
}: {
  f: LiveView;
  fixtures: FixturesData | null;
  loading: boolean;
  error: string;
  onReload: () => void;
  onNavigate: (path: string) => void;
}) {
  const [filter, setFilter] = useState<"all" | "provider" | "simulated">("all");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const realLive = (fixtures?.provider.live ?? []).filter(
    (m) =>
      !q ||
      m.name.toLowerCase().includes(q) ||
      m.venue.toLowerCase().includes(q) ||
      m.format.toLowerCase().includes(q),
  );

  const showSim =
    (filter === "all" || filter === "simulated") &&
    (!q ||
      f.teams.some((t) => t.toLowerCase().includes(q)) ||
      "coastal kings deccan hawks t20 simulated".includes(q));

  const showReal = filter === "all" || filter === "provider";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <section className="card">
        <div className="card-head">
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>Live Matches</h1>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              Live cricket scores and simulated match updates, labelled by
              source.
            </p>
          </div>
          <button type="button" className="btn small" onClick={onReload}>
            Refresh
          </button>
        </div>

        <div className="btn-row" style={{ marginBottom: 12 }}>
          <input
            className="input"
            style={{ maxWidth: 320 }}
            type="search"
            placeholder="Filter by team, venue, format…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {(["all", "provider", "simulated"] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={`btn small ${filter === k ? "primary" : ""}`}
              onClick={() => setFilter(k)}
            >
              {k === "all"
                ? "All"
                : k === "provider"
                  ? "Real matches"
                  : "Simulated"}
            </button>
          ))}
        </div>

        {error && (
          <p className="alert-banner error" role="alert">
            {error}
          </p>
        )}
        {fixtures?.provider.stale && (
          <p className="alert-banner warn" role="status">
            Live feed may be delayed: {fixtures.provider.error}
          </p>
        )}
      </section>

      {showSim && (
        <section className="card">
          <div className="card-head">
            <h2>Simulated Match</h2>
            <SourceBadge source="simulated" />
          </div>
          <button
            type="button"
            className="feed-item feed-item-btn"
            onClick={() => onNavigate("/match/demo")}
          >
            <div className="feed-row" style={{ flexWrap: "wrap" }}>
              <strong>
                {f.teams[0]} vs {f.teams[1]}
              </strong>
              <span className="pill off">T20 · Game {f.game}</span>
            </div>
            <div className="btn-row" style={{ gap: 16 }}>
              <strong className="tabular" style={{ fontSize: 20 }}>
                {f.score} ({f.time} ov)
              </strong>
              <span className="muted">{f.equation}</span>
            </div>
            <span className="muted">Krikbuzz Virtual Oval · Live updates</span>
          </button>
        </section>
      )}

      {showReal && (
        <section className="card">
          <div className="card-head">
            <h2>Real Matches</h2>
            <SourceBadge source={fixtures?.provider.source ?? "unavailable"} />
          </div>
          {loading ? (
            <div className="loading-skeleton" />
          ) : realLive.length > 0 ? (
            <div className="grid-2">
              {realLive.map((m) => (
                <article key={m.id} className="feed-item">
                  <div className="feed-row">
                    <SourceBadge source={m.source} />
                    <span className="muted">{m.format}</span>
                  </div>
                  <strong>{cleanMatchName(m.name)}</strong>
                  {m.scores.map((s, i) => (
                    <span key={i} className="tabular">
                      {s.inning}:{" "}
                      <b>
                        {s.r}/{s.w}
                      </b>{" "}
                      ({s.o} ov)
                    </span>
                  ))}
                  <span className="muted">{m.status}</span>
                  <span className="muted">
                    {m.competition} · {m.venue}
                  </span>
                  {m.freshnessAt && (
                    <span className="muted" style={{ fontSize: 11 }}>
                      Updated {new Date(m.freshnessAt).toLocaleTimeString()}
                    </span>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <strong>
                {fixtures?.provider.configured
                  ? "No live external matches match your filter"
                  : "External cricket feed not configured"}
              </strong>
              <span>
                {fixtures?.provider.configured
                  ? "Check back shortly or browse upcoming fixtures."
                  : "Add CRICAPI_KEY on the server to display real live fixtures. No fake fixtures are generated."}
              </span>
              <button
                type="button"
                className="btn small"
                onClick={() => onNavigate("/upcoming")}
              >
                View Upcoming
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export function UpcomingView({
  fixtures,
  loading,
  error,
  onReload,
  onNavigate,
}: {
  fixtures: FixturesData | null;
  loading: boolean;
  error: string;
  onReload: () => void;
  onNavigate: (path: string) => void;
}) {
  const upcoming = fixtures?.provider.upcoming ?? [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <section className="card">
        <div className="card-head">
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>Upcoming Fixtures</h1>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              Scheduled fixtures shown in your local timezone.
            </p>
          </div>
          <div className="btn-row">
            <SourceBadge source={fixtures?.provider.source ?? "unavailable"} />
            <button type="button" className="btn small" onClick={onReload}>
              Refresh
            </button>
          </div>
        </div>
        {error && (
          <p className="alert-banner error" role="alert">
            {error}
          </p>
        )}
        {loading ? (
          <div className="loading-skeleton" />
        ) : upcoming.length === 0 ? (
          <div className="empty-state">
            <strong>No upcoming fixtures available</strong>
            <span>
              {fixtures?.provider.configured
                ? "No scheduled matches are listed right now."
                : "No external cricket feed key is configured. Krikbuzz Live never fabricates upcoming fixtures."}
            </span>
            <button
              type="button"
              className="btn primary"
              onClick={() => onNavigate("/live")}
            >
              Go to Live Matches
            </button>
          </div>
        ) : (
          <div className="grid-2">
            {upcoming.map((m) => (
              <article key={m.id} className="feed-item">
                <div className="feed-row">
                  <span className="pill off">{m.format}</span>
                  <SourceBadge source={m.source} />
                </div>
                <strong>{cleanMatchName(m.name)}</strong>
                <span className="muted">{m.competition}</span>
                <span className="muted">{m.venue}</span>
                {m.startTime && (
                  <span className="tabular">
                    {new Date(m.startTime).toLocaleString()}
                  </span>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function ResultsView({
  fixtures,
  results,
  loading,
  onNavigate,
  onSeek,
}: {
  fixtures: FixturesData | null;
  results: MatchResultRow[];
  loading: boolean;
  onNavigate: (path: string) => void;
  onSeek: (seq: number) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const realResults = fixtures?.provider.results ?? [];
  const visibleResults = showAll ? results : results.slice(0, 12);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <section className="card">
        <div className="card-head">
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>Completed Results</h1>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              Completed match scores and summaries, grouped by source.
            </p>
          </div>
          <button
            type="button"
            className="btn small"
            onClick={() => onNavigate("/analytics")}
          >
            Analytics
          </button>
        </div>

        <h2>Real Match Results</h2>
        {loading ? (
          <div className="loading-skeleton" />
        ) : realResults.length === 0 ? (
          <div className="empty-state" style={{ marginBottom: 18 }}>
            <strong>No completed real match results</strong>
            <span>
              {fixtures?.provider.configured
                ? "No completed fixtures were returned in the current window."
                : "Add CRICAPI_KEY on the server to display real match results."}
            </span>
          </div>
        ) : (
          <div className="grid-2" style={{ marginBottom: 18 }}>
            {realResults.map((m) => (
              <article key={m.id} className="feed-item">
                <div className="feed-row">
                  <span className="pill off">Completed</span>
                  <span className="muted">{m.format}</span>
                </div>
                <strong>{cleanMatchName(m.name)}</strong>
                {m.scores.map((s, i) => (
                  <span key={i} className="tabular">
                    {s.inning}:{" "}
                    <b>
                      {s.r}/{s.w}
                    </b>{" "}
                    ({s.o} ov)
                  </span>
                ))}
                <span>{m.status}</span>
                <span className="muted">{m.venue}</span>
              </article>
            ))}
          </div>
        )}

        <h2>Simulated Match History</h2>
        {results.length === 0 ? (
          <div className="empty-state">
            <strong>No completed simulated games yet</strong>
            <span>
              Completed games appear here after the second innings concludes.
            </span>
          </div>
        ) : (
          <>
            <div className="grid-2">
              {visibleResults.map((r) => (
                <article key={`${r.source}-${r.game}`} className="feed-item">
                  <div className="feed-row">
                    <SourceBadge source="simulated" />
                    <span className="muted">Game {r.game}</span>
                  </div>
                  <strong>
                    {r.teamA} vs {r.teamB}
                  </strong>
                  <span className="tabular">
                    1st: {r.innings1Score ?? "—"} · 2nd:{" "}
                    {r.innings2Score ?? "—"}
                  </span>
                  <b>{formatMargin(r.margin, r.outcome)}</b>
                  <span className="muted">
                    {r.venue} · {new Date(r.completedAt).toLocaleString()}
                  </span>
                  {r.seq && (
                    <div className="btn-row">
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => {
                          onSeek(r.seq!);
                          onNavigate("/time-machine");
                        }}
                      >
                        Replay final ball
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
            {results.length > 12 && (
              <div className="btn-row" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => setShowAll(!showAll)}
                >
                  {showAll
                    ? "Show latest 12"
                    : `Show all (${results.length} games)`}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
