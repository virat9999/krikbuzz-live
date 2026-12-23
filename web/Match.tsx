import { overs, rate } from "../src/cricket";
import type { restore } from "./useGame";
type View = Awaited<ReturnType<typeof restore>>;
const marks = [
  "M9 9a4 4 0 0 0 0 6M15 9a4 4 0 0 1 0 6M6 5a9 9 0 0 0 0 14M18 5a9 9 0 0 1 0 14M12 11v2",
  "M4 4h16v16H4zM4 10h16M10 10v10M4 15h16",
  "M21 12a9 9 0 1 1-9-9M16 12a4 4 0 1 1-4-4M12 12l9-9M17 3v4h4",
  "M3 5q0-2 2-2h14q2 0 2 2v11q0 2-2 2H9l-6 4zM8 9h8M8 13h4",
  "M10 3Q11 11 18 12Q11 13 10 21Q9 13 2 12Q9 11 10 3ZM19 2v6M16 5h6",
];
export function Icon({ index }: { index: number }) {
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={marks[index]} />
    </svg>
  );
}
function Team({ name }: { name: string }) {
  const kings = name === "Coastal Kings";
  return (
    <span className="team">
      <svg
        aria-hidden="true"
        width="44"
        height="48"
        viewBox="0 0 44 48"
        fill={kings ? "#2dd4bf" : "#c4b5fd"}
      >
        <path
          d={
            kings
              ? "M2 6L22 1L42 6V24Q40 37 22 47Q4 37 2 24Z"
              : "M22 1L43 12L39 33L22 47L5 33L1 12Z"
          }
        />
        <path
          fill="#080f1c"
          d={
            kings
              ? "M8 11L16 16L22 7L28 16L36 11L32 22H12Z"
              : "M5 12L22 17L39 12L29 21L22 24L15 21L24 20Z"
          }
        />
        <text
          x="22"
          y="36"
          fontSize="14"
          fontWeight="700"
          textAnchor="middle"
          fill="#080f1c"
        >
          {kings ? "CK" : "DH"}
        </text>
      </svg>
      {name}
    </span>
  );
}
export function Board({ f }: { f: View }) {
  return (
    <section className="score">
      <div className="pair">
        <b>{f.innings}</b>
        <span>{f.phase}</span>
      </div>
      <div className="scoreTeams">
        <div className="battingTeam">
          <h1>
            <Team name={f.teams[0]!} />
          </h1>
          <div className="flex items-center gap-4 flex-wrap">
            <strong aria-live="polite">{f.score}</strong>
            <span>
              {f.time} overs
              <br />
              {f.rate !== "—" && (
                <abbr title="Current runs per over">CRR {f.rate}</abbr>
              )}
            </span>
          </div>
        </div>
        <div className="opposition">
          <Team name={f.teams[1]!} />
          <span>{f.opponent}</span>
        </div>
      </div>
      <div
        className="inningsTrack"
        role="meter"
        aria-label="Legal balls played"
        aria-valuemin={0}
        aria-valuemax={120}
        aria-valuenow={f.state.legal}
        aria-valuetext={f.state.legal + " of 120 legal balls"}
      >
        <i style={{ width: (100 * f.state.legal) / 120 + "%" }} />
      </div>
      <p>
        {f.equation}
        {f.target !== "—" && " · Target " + f.target}
        {f.required !== "—" && " · RRR " + f.required}
      </p>
    </section>
  );
}
export function Scorecard({ f }: { f: View }) {
  return (
    <section id="scorecard" tabIndex={-1}>
      <h2>
        {f.teams[0]} · {f.innings}
      </h2>
      <div className="tableWrap" tabIndex={0}>
        <table>
          <caption>Batting · {f.state.extras} extras</caption>
          <thead>
            <tr>
              {["Batter", "Runs", "Balls", "4s", "6s", "SR"].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {f.card.map(({ status, runs, balls, fours, sixes }, i) => (
              <tr key={i}>
                <th>
                  {i + 1} · {status}
                </th>
                {status === "Yet to bat" ? (
                  <td colSpan={5}>—</td>
                ) : (
                  <>
                    <td>{runs}</td>
                    <td>{balls}</td>
                    <td>{fours ?? "—"}</td>
                    <td>{sixes ?? "—"}</td>
                    <td>{balls ? ((100 * runs) / balls).toFixed(2) : "—"}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="tableWrap" tabIndex={0}>
        <table>
          <caption>{f.teams[1]} · Bowling</caption>
          <thead>
            <tr>
              {["Bowler", "Overs", "Runs", "Wkts", "Econ"].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {f.state.bowlers.map((b, i) => (
              <tr key={i}>
                <th>{i + 1}</th>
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
  );
}
