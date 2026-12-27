import React from "react";
import { TeamCrest } from "./Icons";
import { Commentary } from "./Community";
import { computeAnalytics } from "../src/analytics";
import type { restore } from "./useGame";

export type LiveView = Awaited<ReturnType<typeof restore>>;

export function SourceBadge({ source }: { source: string }) {
  if (source === "live_provider")
    return (
      <span className="pill live">
        <span className="pill-dot" />
        Live
      </span>
    );
  if (source === "delayed_provider")
    return (
      <span className="pill sim">
        <span className="pill-dot" />
        Delayed
      </span>
    );
  if (source === "simulated")
    return (
      <span className="pill sim">
        <span className="pill-dot" />
        Simulated
      </span>
    );
  if (source === "offline_cache")
    return (
      <span className="pill off">
        <span className="pill-dot" />
        Cached
      </span>
    );
  return (
    <span className="pill off">
      <span className="pill-dot" />
      Feed unavailable
    </span>
  );
}

export function ScoreHero({
  f,
  flash,
  saving,
  onSeek,
  actions,
  showMatchType,
}: {
  f: LiveView;
  flash?: "" | "four" | "six" | "wicket";
  saving: boolean;
  onSeek: (seq: number) => void;
  actions?: React.ReactNode;
  showMatchType?: boolean;
}) {
  const analytics = computeAnalytics(
    f.state,
    f.plays.map((p) => ({ ...p })),
  );

  return (
    <section
      className="hero-board"
      data-flash={saving ? "" : flash || ""}
      aria-label="Featured match scoreboard"
    >
      <div className="feed-row" style={{ flexWrap: "wrap" }}>
        <div className="btn-row">
          <span className="muted">
            Game {f.game} · {f.innings} · {f.phase}
          </span>
        </div>
        <span className="muted">
          {showMatchType
            ? "T20 · Krikbuzz Virtual Oval · Match type: Simulation"
            : "T20 · Krikbuzz Virtual Oval"}
        </span>
      </div>

      <div className="score-teams">
        <div>
          <div className="team-line">
            <TeamCrest name={f.teams[0]!} size={38} />
            <span>{f.teams[0]}</span>
            <span className="pill live" style={{ fontSize: 11 }}>
              Batting
            </span>
          </div>
          <div
            className="btn-row"
            style={{ alignItems: "baseline", gap: 14, marginTop: 8 }}
          >
            <strong className="big-score" aria-live="polite">
              {f.score}
            </strong>
            <span className="muted tabular" style={{ fontSize: 15 }}>
              <b>{f.time}</b> ov
            </span>
          </div>
        </div>

        <div style={{ textAlign: "left" }}>
          <div className="team-line">
            <TeamCrest name={f.teams[1]!} size={32} />
            <span>{f.teams[1]}</span>
          </div>
          <span className="muted tabular">{f.opponent}</span>
        </div>
      </div>

      <div
        className="innings-track"
        role="meter"
        aria-label="Innings progress"
        aria-valuemin={0}
        aria-valuemax={120}
        aria-valuenow={f.state.legal}
        aria-valuetext={`${f.state.legal} of 120 legal balls`}
      >
        <i style={{ width: `${(100 * f.state.legal) / 120}%` }} />
      </div>

      <div className="score-meta">
        <span>
          <b>{f.equation}</b>
        </span>
        {f.target !== "—" && (
          <span>
            Target <b>{f.target}</b>
          </span>
        )}
        <span>
          CRR <b>{f.rate}</b>
        </span>
        {f.required !== "—" && (
          <span>
            RRR <b>{f.required}</b>
          </span>
        )}
        {analytics.projectedScore !== null && (
          <span>
            Projected <b>{analytics.projectedScore}</b>
          </span>
        )}
      </div>

      {analytics.winProbability && (
        <div>
          <div
            className="feed-row muted"
            style={{ fontSize: 12, marginBottom: 4 }}
          >
            <span>
              {f.teams[0]} win est.{" "}
              <b className="tabular">{analytics.winProbability.chasingPct}%</b>
            </span>
            <span>
              {f.teams[1]}{" "}
              <b className="tabular">
                {analytics.winProbability.defendingPct}%
              </b>
            </span>
          </div>
          <div
            className="win-prob-bar"
            role="img"
            aria-label={`Model estimate: ${f.teams[0]} ${analytics.winProbability.chasingPct} percent, ${f.teams[1]} ${analytics.winProbability.defendingPct} percent`}
          >
            <span
              style={{ width: `${analytics.winProbability.chasingPct}%` }}
            />
            <span
              style={{ width: `${analytics.winProbability.defendingPct}%` }}
            />
          </div>
          <span className="muted" style={{ fontSize: 11 }}>
            {analytics.winProbability.qualification}
          </span>
        </div>
      )}

      <div>
        <div
          className="balls-strip"
          role="group"
          aria-label="Recent deliveries"
        >
          {f.balls.map((ball, i) => {
            const targetSeq = f.seq - f.balls.length + i + 1;
            return (
              <React.Fragment key={targetSeq}>
                {f.breaks.includes(i) && (
                  <span
                    className="ball-divider"
                    role="separator"
                    aria-label="End of over"
                  >
                    |
                  </span>
                )}
                <button
                  type="button"
                  className="ball-chip"
                  data-run={ball}
                  title={`Replay delivery #${targetSeq}`}
                  onClick={() => onSeek(targetSeq)}
                >
                  {ball}
                </button>
              </React.Fragment>
            );
          })}
        </div>
        <div style={{ marginTop: 8 }}>
          <span className="muted">
            <b>Latest:</b> {f.latest}
          </span>
          <Commentary seq={f.seq} saving={saving} />
        </div>
      </div>

      {actions && <div className="btn-row">{actions}</div>}
    </section>
  );
}
