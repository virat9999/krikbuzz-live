import { computeAnalytics } from "../../src/analytics";
import type { summarize } from "../../src/catchup";
import { Ask } from "../Ask";
import { Timeline } from "../Timeline";
import { SourceBadge, type LiveView } from "../ScoreHero";

export function SmartCatchUpView({
  missed,
  live,
  onSeek,
  onDismiss,
  onNavigate,
}: {
  missed: ReturnType<typeof summarize>;
  live: LiveView;
  onSeek: (seq: number) => void;
  onDismiss: () => void;
  onNavigate: (path: string) => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <section className="card">
        <div className="card-head">
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>Smart Catch-Up</h1>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              Verified summaries grouped by match and innings after a reconnect
              or absence.
            </p>
          </div>
          <button
            type="button"
            className="btn small"
            onClick={() => onNavigate("/match/demo")}
          >
            Return to Live
          </button>
        </div>

        {missed.length === 0 ? (
          <div className="empty-state">
            <strong>You are completely caught up</strong>
            <span>
              Current live position: Game {live.game}, {live.innings},{" "}
              {live.score} (seq #{live.seq}). No missed deliveries detected
              since your last sync.
            </span>
            <div className="btn-row">
              <button
                type="button"
                className="btn primary"
                onClick={() => onNavigate("/match/demo")}
              >
                Open Match Centre
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => onNavigate("/time-machine")}
              >
                Explore Time Machine
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {missed.map((g) => (
              <article key={`${g.game}-${g.innings}`} className="feed-item">
                <div className="feed-row">
                  <strong>
                    Game {g.game} · Innings {g.innings}
                  </strong>
                  <span className="pill sim">{g.deliveries} deliveries</span>
                </div>
                <div className="stats-grid">
                  <div className="stat-box">
                    <span>Runs</span>
                    <strong>{g.runs}</strong>
                  </div>
                  <div className="stat-box">
                    <span>Wickets</span>
                    <strong>{g.wickets}</strong>
                  </div>
                  <div className="stat-box">
                    <span>Boundaries</span>
                    <strong>{g.boundaries}</strong>
                  </div>
                  <div className="stat-box">
                    <span>Key moments</span>
                    <strong>{g.moments.length}</strong>
                  </div>
                </div>
                {g.moments.length > 0 && (
                  <div className="btn-row">
                    {g.moments.map((n) => (
                      <button
                        key={n}
                        type="button"
                        className="btn small"
                        onClick={() => {
                          onSeek(n);
                          onNavigate("/time-machine");
                        }}
                      >
                        Replay #{n}
                      </button>
                    ))}
                  </div>
                )}
              </article>
            ))}
            <div className="btn-row">
              <button type="button" className="btn" onClick={onDismiss}>
                Dismiss summary
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function TimeMachineView({
  f,
  liveSeq,
  frozen,
  saving,
  onSeek,
  onReturnLive,
}: {
  f: LiveView;
  liveSeq: number;
  frozen: boolean;
  saving: boolean;
  onSeek: (seq: number) => void;
  onReturnLive: () => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <section className="card">
        <div className="card-head">
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>Time Machine</h1>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              Inspect any committed delivery without interrupting background
              live updates.
            </p>
          </div>
          {frozen && (
            <button
              type="button"
              className="btn primary"
              onClick={onReturnLive}
            >
              Return to Live ({Math.max(0, liveSeq - f.seq)} newer)
            </button>
          )}
        </div>

        <form
          className="btn-row"
          style={{ marginBottom: 14 }}
          onSubmit={(e) => {
            e.preventDefault();
            const val = Number(new FormData(e.currentTarget).get("seq"));
            if (val >= 1) onSeek(val);
          }}
        >
          <label className="field" style={{ maxWidth: 200 }}>
            Jump to sequence #
            <input
              className="input"
              name="seq"
              type="number"
              min={1}
              max={liveSeq}
              defaultValue={f.seq}
              required
            />
          </label>
          <button
            type="submit"
            className="btn primary"
            style={{ alignSelf: "flex-end" }}
          >
            Replay
          </button>
        </form>

        <div className="stats-grid" style={{ marginBottom: 14 }}>
          <div className="stat-box">
            <span>Snapshot score</span>
            <strong>{f.score}</strong>
          </div>
          <div className="stat-box">
            <span>Overs</span>
            <strong>{f.time}</strong>
          </div>
          <div className="stat-box">
            <span>Sequence</span>
            <strong>#{f.seq}</strong>
          </div>
          <div className="stat-box">
            <span>Newer live balls</span>
            <strong>{Math.max(0, liveSeq - f.seq)}</strong>
          </div>
        </div>

        <Timeline
          selected={frozen ? f.seq : undefined}
          saving={saving}
          plays={f.plays}
          game={f.game}
          innings={f.number}
          seek={onSeek}
        />
      </section>
    </div>
  );
}

export function MatchPulseView({ f }: { f: LiveView }) {
  const analytics = computeAnalytics(
    f.state,
    f.plays.map((p) => ({ ...p })),
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <section className="card">
        <div className="card-head">
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>Match Pulse</h1>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              Deterministic scoring rate, recent legal deliveries, chase
              pressure, and momentum indicators.
            </p>
          </div>
          <SourceBadge source="simulated" />
        </div>

        <div className="stats-grid">
          <div className="stat-box">
            <span>Recent rate ({analytics.momentum.recentLegal} legal)</span>
            <strong>{analytics.momentum.recentRate ?? "—"}</strong>
          </div>
          <div className="stat-box">
            <span>Innings CRR</span>
            <strong>{f.rate}</strong>
          </div>
          <div className="stat-box">
            <span>Recent wickets</span>
            <strong>{analytics.momentum.recentWickets}</strong>
          </div>
          <div className="stat-box">
            <span>Current partnership</span>
            <strong>{f.partnership ?? "—"}</strong>
          </div>
        </div>

        <div className="feed-item" style={{ marginTop: 14 }}>
          <div className="feed-row">
            <strong>Momentum Indicator</strong>
            <span
              className={`pill ${
                analytics.momentum.label === "Batting surge"
                  ? "live"
                  : analytics.momentum.label === "Bowling squeeze"
                    ? "err"
                    : "off"
              }`}
            >
              {analytics.momentum.label}
            </span>
          </div>
          <span className="muted">{analytics.momentum.methodology}</span>
        </div>

        {analytics.chasePressure && (
          <div className="feed-item" style={{ marginTop: 12 }}>
            <div className="feed-row">
              <strong>Chase Pressure</strong>
              <span className="pill sim">
                {analytics.chasePressure.pressureLabel}
              </span>
            </div>
            <span className="tabular">
              Need <b>{analytics.chasePressure.need}</b> from{" "}
              <b>{analytics.chasePressure.remainingBalls}</b> balls · RRR{" "}
              <b>{analytics.chasePressure.rrr ?? "—"}</b> vs CRR{" "}
              <b>{analytics.chasePressure.crr ?? "—"}</b>
            </span>
          </div>
        )}
      </section>

      <div className="grid-2">
        <section className="card">
          <h2>Recent Legal Window (up to 12 balls + extras)</h2>
          <p className="muted">
            {f.runs} runs across {f.legal} legal deliveries in {f.phase}.
          </p>
          <div className="balls-strip">
            {f.balls.map((b, i) => (
              <span key={i} className="ball-chip" data-run={b}>
                {b}
              </span>
            ))}
          </div>
        </section>

        <section className="card">
          <h2>Runs by Completed Over</h2>
          {!f.overs.length ? (
            <p className="muted">No completed overs loaded yet.</p>
          ) : (
            <div className="bars-chart">
              {f.overs.map((runs, i) => (
                <div className="bar-col" key={i}>
                  <b>{runs}</b>
                  <div
                    className="bar-fill"
                    style={{
                      height: Math.max(
                        6,
                        (runs * 76) / Math.max(1, ...f.overs),
                      ),
                    }}
                  />
                  <span>Ov {f.start + i}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export function AskAiView({
  f,
  frozen,
  onSeek,
}: {
  f: LiveView;
  frozen: boolean;
  onSeek: (seq: number) => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <section className="card">
        <div className="card-head">
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>Ask AI</h1>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              Match-grounded assistant answering strictly from recorded facts as
              of #{f.seq}
              {frozen ? " (historical replay context)" : ""}.
            </p>
          </div>
          <span className="pill off">
            {f.teams[0]} {f.score} ({f.time} ov)
          </span>
        </div>
        <Ask seek={onSeek} seq={f.seq} />
      </section>
    </div>
  );
}
