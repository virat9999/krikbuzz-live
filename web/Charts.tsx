import type { OverSummary, WormPoint } from "../src/analytics";

export function WormChart({
  data,
  onSelectSeq,
}: {
  data: WormPoint[];
  onSelectSeq?: (seq: number) => void;
}) {
  if (data.length < 2) {
    return (
      <p className="muted">
        Worm chart appears once at least one over has deliveries.
      </p>
    );
  }
  const w = 520;
  const h = 210;
  const padL = 38;
  const padR = 14;
  const padT = 16;
  const padB = 28;
  const maxOver = Math.max(1, ...data.map((d) => d.over));
  const maxRuns = Math.max(10, ...data.map((d) => d.runs));

  const x = (over: number) => padL + (over / maxOver) * (w - padL - padR);
  const y = (runs: number) => h - padB - (runs / maxRuns) * (h - padT - padB);

  const line = data
    .map(
      (d, i) =>
        `${i === 0 ? "M" : "L"}${x(d.over).toFixed(1)},${y(d.runs).toFixed(1)}`,
    )
    .join(" ");

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxRuns * t));

  return (
    <div className="chart-box">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Cumulative runs worm chart up to over ${maxOver}, total ${data.at(-1)?.runs ?? 0} runs`}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={padL}
              x2={w - padR}
              y1={y(t)}
              y2={y(t)}
              stroke="var(--border)"
              strokeDasharray="3 3"
            />
            <text
              x={padL - 6}
              y={y(t) + 4}
              fontSize="10"
              textAnchor="end"
              fill="var(--muted)"
            >
              {t}
            </text>
          </g>
        ))}
        <path
          d={line}
          fill="none"
          stroke="var(--primary)"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        {data.map((d) => (
          <g key={d.over}>
            {d.over > 0 && (
              <circle
                cx={x(d.over)}
                cy={y(d.runs)}
                r={d.wickets > 0 ? 5.5 : 3.2}
                fill={d.wickets > 0 ? "var(--wicket)" : "var(--primary)"}
                stroke="var(--surface)"
                strokeWidth="1.5"
                style={{ cursor: onSelectSeq && d.seq ? "pointer" : "default" }}
                onClick={() => {
                  if (onSelectSeq && d.seq) onSelectSeq(d.seq);
                }}
              >
                <title>
                  Over {d.over}: {d.runs} runs
                  {d.wickets > 0 ? ` (${d.wickets} wkt)` : ""}
                </title>
              </circle>
            )}
            {(d.over === 0 ||
              d.over === maxOver ||
              d.over % Math.max(1, Math.ceil(maxOver / 6)) === 0) && (
              <text
                x={x(d.over)}
                y={h - 8}
                fontSize="10"
                textAnchor="middle"
                fill="var(--muted)"
              >
                {d.over}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

export function ManhattanChart({
  data,
  onSelectSeq,
}: {
  data: OverSummary[];
  onSelectSeq?: (seq: number) => void;
}) {
  if (!data.length) {
    return (
      <p className="muted">
        Manhattan chart appears once deliveries are recorded.
      </p>
    );
  }
  const w = 520;
  const h = 210;
  const padL = 34;
  const padR = 12;
  const padT = 18;
  const padB = 28;
  const maxRuns = Math.max(6, ...data.map((d) => d.runs));
  const innerW = w - padL - padR;
  const step = innerW / data.length;
  const barW = Math.max(6, Math.min(28, step * 0.68));
  const y = (runs: number) => h - padB - (runs / maxRuns) * (h - padT - padB);

  return (
    <div className="chart-box">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Runs per over manhattan chart across ${data.length} overs`}
      >
        {[0, Math.round(maxRuns / 2), maxRuns].map((t) => (
          <g key={t}>
            <line
              x1={padL}
              x2={w - padR}
              y1={y(t)}
              y2={y(t)}
              stroke="var(--border)"
              strokeDasharray="3 3"
            />
            <text
              x={padL - 6}
              y={y(t) + 4}
              fontSize="10"
              textAnchor="end"
              fill="var(--muted)"
            >
              {t}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = padL + i * step + step / 2;
          const barH = Math.max(2, h - padB - y(d.runs));
          return (
            <g
              key={d.over}
              style={{ cursor: onSelectSeq ? "pointer" : "default" }}
              onClick={() => onSelectSeq?.(d.endSeq)}
            >
              <title>
                Over {d.over}: {d.runs} runs, {d.wickets} wkt, {d.fours}×4,{" "}
                {d.sixes}×6
              </title>
              <rect
                x={cx - barW / 2}
                y={y(d.runs)}
                width={barW}
                height={barH}
                rx="3"
                fill={d.wickets > 0 ? "var(--accent)" : "var(--primary)"}
              />
              {d.wickets > 0 && (
                <circle
                  cx={cx}
                  cy={Math.max(8, y(d.runs) - 7)}
                  r="4"
                  fill="var(--wicket)"
                />
              )}
              {(data.length <= 12 ||
                i === 0 ||
                i === data.length - 1 ||
                (i + 1) % 3 === 0) && (
                <text
                  x={cx}
                  y={h - 8}
                  fontSize="10"
                  textAnchor="middle"
                  fill="var(--muted)"
                >
                  {d.over}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
