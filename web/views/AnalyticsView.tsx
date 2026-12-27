import { computeAnalytics } from "../../src/analytics";
import { overs, rate } from "../../src/cricket";
import { ManhattanChart, WormChart } from "../Charts";
import { batterDisplayName, bowlerDisplayName } from "../playerNames";
import { SourceBadge, type LiveView } from "../ScoreHero";

export function AnalyticsView({
  f,
  onSeek,
}: {
  f: LiveView;
  onSeek: (seq: number) => void;
}) {
  const analytics = computeAnalytics(
    f.state,
    f.plays.map((p) => ({ ...p })),
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <section className="card">
        <div className="card-head">
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>Match Analytics</h1>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              {f.teams[0]} vs {f.teams[1]} · {f.innings}
            </p>
          </div>
          <SourceBadge source="simulated" />
        </div>

        <div className="stats-grid">
          <div className="stat-box">
            <span>Current run rate</span>
            <strong>{f.rate}</strong>
          </div>
          <div className="stat-box">
            <span>Required rate</span>
            <strong>{f.required}</strong>
          </div>
          <div className="stat-box">
            <span>Projected score</span>
            <strong>{analytics.projectedScore ?? "—"}</strong>
          </div>
          <div className="stat-box">
            <span>Boundaries (4s / 6s)</span>
            <strong>
              {analytics.boundaries.fours} / {analytics.boundaries.sixes}
            </strong>
          </div>
        </div>
      </section>

      {analytics.winProbability && (
        <section className="card">
          <h2>Win Probability (Model Estimate)</h2>
          <div className="feed-row" style={{ marginBottom: 6 }}>
            <span>
              {f.teams[0]}:{" "}
              <b className="tabular">{analytics.winProbability.chasingPct}%</b>
            </span>
            <span>
              {f.teams[1]}:{" "}
              <b className="tabular">
                {analytics.winProbability.defendingPct}%
              </b>
            </span>
          </div>
          <div className="win-prob-bar">
            <span
              style={{ width: `${analytics.winProbability.chasingPct}%` }}
            />
            <span
              style={{ width: `${analytics.winProbability.defendingPct}%` }}
            />
          </div>
          <p className="muted" style={{ margin: "8px 0 0" }}>
            Estimated from score, wickets, and balls remaining.{" "}
            {analytics.winProbability.qualification}
          </p>
        </section>
      )}

      <div className="grid-2">
        <section className="card">
          <h2>Worm — Cumulative Runs</h2>
          <p className="muted" style={{ marginTop: -6 }}>
            Red markers indicate overs with wickets. Click a point to replay.
          </p>
          <WormChart data={analytics.worm} onSelectSeq={onSeek} />
        </section>
        <section className="card">
          <h2>Manhattan — Runs per Over</h2>
          <p className="muted" style={{ marginTop: -6 }}>
            Accent bars with dots indicate wickets in that over.
          </p>
          <ManhattanChart data={analytics.manhattan} onSelectSeq={onSeek} />
        </section>
      </div>

      <div className="grid-2">
        <section className="card">
          <h2>Boundary Breakdown</h2>
          <div className="kv-row">
            <span>Fours</span>
            <b>{analytics.boundaries.fours}</b>
          </div>
          <div className="kv-row">
            <span>Sixes</span>
            <b>{analytics.boundaries.sixes}</b>
          </div>
          <div className="kv-row">
            <span>Boundary runs</span>
            <b>{analytics.boundaries.boundaryRuns}</b>
          </div>
          <div className="kv-row">
            <span>% of innings runs from boundaries</span>
            <b>
              {analytics.boundaries.boundaryPct !== null
                ? `${analytics.boundaries.boundaryPct}%`
                : "—"}
            </b>
          </div>
          <div className="kv-row">
            <span>Balls per boundary</span>
            <b>{analytics.boundaries.boundaryFrequency ?? "—"}</b>
          </div>
          <div className="kv-row">
            <span>Extras</span>
            <b>{analytics.boundaries.extras}</b>
          </div>
        </section>

        <section className="card">
          <h2>Partnerships</h2>
          {analytics.partnerships.length === 0 ? (
            <p className="muted">No partnership data loaded yet.</p>
          ) : (
            <div className="scroll-list" style={{ maxHeight: 240 }}>
              {analytics.partnerships.map((p) => (
                <div className="kv-row" key={p.wicketNumber}>
                  <span>
                    {p.wicketNumber === 1
                      ? "Opening partnership"
                      : `Partnership ${p.wicketNumber}`}{" "}
                    {p.active && <span className="pill live">Active</span>}
                  </span>
                  <b className="tabular">
                    {p.runs} runs ({p.balls} balls)
                  </b>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="card">
        <h2>Batting & Bowling Summary</h2>
        <div className="grid-2">
          <div className="table-wrap" tabIndex={0}>
            <table className="data-table">
              <caption>Batting</caption>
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
                {f.card
                  .filter((b) => b.status !== "Yet to bat")
                  .map((b, i) => (
                    <tr key={i}>
                      <th>
                        {batterDisplayName(i)} · {b.status}
                      </th>
                      <td>{b.runs}</td>
                      <td>{b.balls}</td>
                      <td>{b.fours ?? "—"}</td>
                      <td>{b.sixes ?? "—"}</td>
                      <td>
                        {b.balls ? ((100 * b.runs) / b.balls).toFixed(1) : "—"}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div className="table-wrap" tabIndex={0}>
            <table className="data-table">
              <caption>Bowling</caption>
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
                    <th>{bowlerDisplayName(i)}</th>
                    <td>{overs(b.balls)}</td>
                    <td>{b.runs}</td>
                    <td>{b.wickets}</td>
                    <td>{rate(b.runs, b.balls) ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
