import { useState } from "react";
import { overs, rate } from "../../src/cricket";
import { Ask } from "../Ask";
import { Chat } from "../Community";
import { ScoreHero, type LiveView } from "../ScoreHero";
import type { BrowserUser } from "../useAuth";
import { AnalyticsView } from "./AnalyticsView";
import { PredictionsView } from "./CommunityViews";

type MatchTab =
  | "Live Feed"
  | "Scorecard"
  | "Analytics"
  | "Predictions"
  | "Fan Zone"
  | "Ask AI";

const MATCH_TABS: MatchTab[] = [
  "Live Feed",
  "Scorecard",
  "Analytics",
  "Predictions",
  "Fan Zone",
  "Ask AI",
];

export function MatchCentre({
  f,
  flash,
  saving,
  frozen,
  status,
  user,
  onSeek,
  onNavigate,
  onRequireAuth,
}: {
  f: LiveView;
  flash: "" | "four" | "six" | "wicket";
  saving: boolean;
  frozen: boolean;
  status: string;
  user: BrowserUser | null;
  onSeek: (seq: number) => void;
  onNavigate: (path: string) => void;
  onRequireAuth: () => void;
}) {
  const [tab, setTab] = useState<MatchTab>("Live Feed");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Sticky compact score bar for mobile/tablet scrolling */}
      <div
        className="sticky-score"
        role="region"
        aria-label="Pinned match score"
      >
        <span className="tabular">
          <b>{f.teams[0]}</b> {f.score} ({f.time} ov)
        </span>
        <span className="muted">{f.equation}</span>
      </div>

      <ScoreHero
        f={f}
        flash={flash}
        saving={saving}
        onSeek={onSeek}
        showMatchType
      />

      <div className="btn-row" role="group" aria-label="Contextual smart tools">
        <button
          type="button"
          className="btn small"
          onClick={() => onNavigate("/catch-up")}
        >
          Smart Catch-Up
        </button>
        <button
          type="button"
          className="btn small"
          onClick={() => onNavigate("/time-machine")}
        >
          Time Machine
        </button>
        <button
          type="button"
          className="btn small"
          onClick={() => onNavigate("/pulse")}
        >
          Match Pulse
        </button>
      </div>

      <div
        className="mc-tabs"
        role="tablist"
        aria-label="Match centre sections"
      >
        {MATCH_TABS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            className="mc-tab"
            aria-selected={tab === name}
            onClick={(e) => {
              setTab(name);
              e.currentTarget.scrollIntoView({
                behavior: "smooth",
                inline: "center",
                block: "nearest",
              });
            }}
          >
            {name}
          </button>
        ))}
      </div>

      {tab === "Live Feed" && (
        <div className="home-grid">
          <section className="card">
            <h2>Live Commentary & Feed</h2>
            {f.plays.length === 0 ? (
              <p className="muted">Waiting for the next delivery…</p>
            ) : (
              <div className="scroll-list">
                {[...f.plays].reverse().map((p) => (
                  <button
                    key={p.seq}
                    type="button"
                    className="feed-item feed-item-btn"
                    onClick={() => onSeek(p.seq)}
                  >
                    <div className="feed-row">
                      <span className="tabular muted">
                        Over {p.over}.{p.ordinal} · #{p.seq}
                      </span>
                      <span
                        className="ball-chip"
                        data-run={
                          p.value === 0
                            ? "Dot"
                            : p.value === "wide"
                              ? "Wide"
                              : p.value === "noBall"
                                ? "No ball"
                                : p.value === "wicket"
                                  ? "Wicket"
                                  : String(p.value)
                        }
                      >
                        {p.value === 0
                          ? "Dot"
                          : p.value === "wide"
                            ? "Wide"
                            : p.value === "noBall"
                              ? "No ball"
                              : p.value === "wicket"
                                ? "Wicket"
                                : String(p.value)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <h2>On the Crease</h2>
            <div className="table-wrap" tabIndex={0}>
              <table className="data-table" style={{ minWidth: 300 }}>
                <thead>
                  <tr>
                    <th>Batter</th>
                    <th>R (B)</th>
                    <th>SR</th>
                  </tr>
                </thead>
                <tbody>
                  {f.batters.length === 0 ? (
                    <tr>
                      <td colSpan={3} style={{ textAlign: "left" }}>
                        Innings complete
                      </td>
                    </tr>
                  ) : (
                    f.batters.map(([name, r, b]) => (
                      <tr key={String(name)}>
                        <th>{String(name).replace(" *", " · *")}</th>
                        <td>
                          {r} ({b})
                        </td>
                        <td>
                          {Number(b)
                            ? ((100 * Number(r)) / Number(b)).toFixed(1)
                            : "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="kv-row" style={{ marginTop: 10 }}>
              <span>{f.bowler}</span>
              <b>{f.figures}</b>
            </div>
          </section>
        </div>
      )}

      {tab === "Scorecard" && (
        <section className="card">
          <h2>
            {f.teams[0]} · {f.innings} Scorecard
          </h2>
          <div className="table-wrap" tabIndex={0} style={{ marginBottom: 16 }}>
            <table className="data-table">
              <caption>Batting · {f.state.extras} extras</caption>
              <thead>
                <tr>
                  <th>Batter</th>
                  <th>R</th>
                  <th>B</th>
                  <th>4s</th>
                  <th>6s</th>
                  <th>SR</th>
                </tr>
              </thead>
              <tbody>
                {f.card.map(({ status: st, runs, balls, fours, sixes }, i) => (
                  <tr key={i}>
                    <th>
                      Batter {i + 1} · {st}
                    </th>
                    {st === "Yet to bat" ? (
                      <td colSpan={5}>—</td>
                    ) : (
                      <>
                        <td>{runs}</td>
                        <td>{balls}</td>
                        <td>{fours ?? "—"}</td>
                        <td>{sixes ?? "—"}</td>
                        <td>
                          {balls ? ((100 * runs) / balls).toFixed(1) : "—"}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="table-wrap" tabIndex={0}>
            <table className="data-table">
              <caption>{f.teams[1]} · Bowling</caption>
              <thead>
                <tr>
                  <th>Bowler</th>
                  <th>O</th>
                  <th>R</th>
                  <th>W</th>
                  <th>Econ</th>
                </tr>
              </thead>
              <tbody>
                {f.state.bowlers.map((b, i) => (
                  <tr key={i}>
                    <th>Bowler {i + 1}</th>
                    <td>{overs(b.balls)}</td>
                    <td>{b.runs}</td>
                    <td>{b.wickets}</td>
                    <td>{rate(b.runs, b.balls) ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "Analytics" && <AnalyticsView f={f} onSeek={onSeek} />}

      {tab === "Predictions" && (
        <PredictionsView
          f={f}
          user={user}
          status={status}
          frozen={frozen}
          onRequireAuth={onRequireAuth}
        />
      )}

      {tab === "Fan Zone" && (
        <section className="card">
          <h2>Fan Zone</h2>
          <Chat
            seq={f.seq}
            seek={onSeek}
            saving={saving}
            fan={user ? { user: { name: user.name } } : undefined}
            status={status}
            profile={onRequireAuth}
          />
        </section>
      )}

      {tab === "Ask AI" && (
        <section className="card">
          <h2>Ask AI</h2>
          <Ask seek={onSeek} seq={f.seq} />
        </section>
      )}
    </div>
  );
}
