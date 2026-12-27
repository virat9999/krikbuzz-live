import { useEffect, useState } from "react";
import { z } from "zod";
import { Chat } from "../Community";
import { Form } from "../Form";
import type { LiveView } from "../ScoreHero";
import type { BrowserUser } from "../useAuth";

const rankingsSchema = z.object({
  leaderboard: z.array(
    z.object({ rank: z.int(), name: z.string(), points: z.int() }),
  ),
});

export function PredictionsView({
  f,
  user,
  status,
  frozen,
  onRequireAuth,
}: {
  f: LiveView;
  user: BrowserUser | null;
  status: string;
  frozen: boolean;
  onRequireAuth: () => void;
}) {
  const [picked, setPicked] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  const market = `${f.game}/${f.number}/${f.over}`;
  const enabled =
    !frozen && status === "Connected" && f.over > 0 && f.over <= 20;

  useEffect(() => {
    setMessage("");
  }, [f.game, f.number, f.over]);

  async function submit(bucket: string) {
    if (!user || busy || !enabled || picked === market) return;
    setBusy(true);
    try {
      const r = await fetch("/api/matches/demo/predictions", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          game: f.game,
          innings: f.number,
          over: f.over,
          bucket,
        }),
      });
      if (r.ok) {
        setPicked(market);
        setVersion((v) => v + 1);
        setMessage(`Prediction locked in: ${bucket} runs for over ${f.over}.`);
      } else {
        setMessage(
          r.status === 401
            ? "Session expired. Please sign in again."
            : r.status === 409
              ? "Over is locked or you already submitted a pick."
              : "Prediction rejected.",
        );
      }
    } catch {
      setMessage("Connection lost. Prediction unconfirmed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <section className="card">
        <div className="card-head">
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>Next-Over Predictions</h1>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              {f.teams[0]} vs {f.teams[1]} · {f.innings} · {f.score} ({f.time}{" "}
              ov)
            </p>
          </div>
          <span className={`pill ${enabled ? "live" : "off"}`}>
            {frozen
              ? "Paused (Replay)"
              : status !== "Connected"
                ? "Offline"
                : enabled
                  ? `Over ${f.over} open`
                  : "Closed"}
          </span>
        </div>

        <h2 style={{ marginTop: 4 }}>{f.prompt}</h2>
        <p className="muted" style={{ marginTop: -4 }}>
          Locks on the first delivery of the over, including wides and no-balls.
          Free-to-play only — no real money or wagering.
        </p>

        <div className="grid-3" style={{ margin: "14px 0" }}>
          {(["0-5", "6-10", "11+"] as const).map((bucket) => (
            <button
              key={bucket}
              type="button"
              className="btn"
              style={{ minHeight: 56, fontSize: 16 }}
              disabled={!enabled || !user || busy || picked === market}
              onClick={() => submit(bucket)}
            >
              {bucket} runs
            </button>
          ))}
        </div>

        <div className="feed-item">
          <strong>Scoring Rules</strong>
          <span className="muted">
            Exact bucket: <b>+10 pts</b> · Adjacent bucket: <b>+3 pts</b> ·
            Miss: <b>0 pts</b>
          </span>
        </div>

        {!user && (
          <div style={{ marginTop: 14 }}>
            <button
              type="button"
              className="btn primary"
              onClick={onRequireAuth}
            >
              Sign in to predict
            </button>
          </div>
        )}

        {message && (
          <p className="alert-banner" role="status" style={{ marginTop: 12 }}>
            {message}
          </p>
        )}
      </section>

      {user && (
        <section className="card">
          <Form
            revision={`${f.number}-${f.over}-${version}-${enabled}`}
            game={f.game}
            details={true}
          />
        </section>
      )}
    </div>
  );
}

export function LeaderboardView({
  f,
  user,
  onNavigate,
}: {
  f: LiveView;
  user: BrowserUser | null;
  onNavigate: (path: string) => void;
}) {
  const [rows, setRows] = useState<
    z.infer<typeof rankingsSchema>["leaderboard"] | null
  >(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    let rev = 0;
    function load(e?: Event) {
      if (
        e &&
        (!(e instanceof CustomEvent) || e.detail?.type !== "leaderboard")
      )
        return;
      const cur = ++rev;
      fetch("/api/matches/demo/leaderboard")
        .then((r) => r.json())
        .then((raw) => {
          if (alive && rev === cur) {
            setRows(rankingsSchema.parse(raw).leaderboard);
            setFailed(false);
          }
        })
        .catch(() => {
          if (alive && rev === cur) setFailed(true);
        });
    }
    load();
    window.addEventListener("match-update", load);
    return () => {
      alive = false;
      window.removeEventListener("match-update", load);
    };
  }, [f.game]);

  const mine = user && rows ? rows.find((r) => r.name === user.name) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <section className="card">
        <div className="card-head">
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>Leaderboard</h1>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              Live standings synchronized automatically when prediction overs
              settle. Tied scores share the same rank.
            </p>
          </div>
          {mine && (
            <span className="pill live">
              Your rank #{mine.rank} · {mine.points} pts
            </span>
          )}
        </div>

        {failed ? (
          <p className="alert-banner error" role="alert">
            Standings unavailable right now.
          </p>
        ) : rows === null ? (
          <div className="loading-skeleton" />
        ) : rows.length === 0 ? (
          <div className="empty-state">
            <strong>No settled predictions yet</strong>
            <span>
              Submit a prediction before an over starts to enter the standings.
            </span>
            <button
              type="button"
              className="btn primary"
              onClick={() => onNavigate("/predictions")}
            >
              Make a Prediction
            </button>
          </div>
        ) : (
          <div className="table-wrap" tabIndex={0}>
            <table className="data-table">
              <caption>Community Rankings</caption>
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Fan</th>
                  <th>Points</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr
                    key={`${r.rank}-${r.name}-${i}`}
                    style={
                      user && r.name === user.name
                        ? { background: "var(--hover)", fontWeight: 700 }
                        : undefined
                    }
                  >
                    <th>#{r.rank}</th>
                    <td style={{ textAlign: "left" }}>
                      {r.name}
                      {user && r.name === user.name ? " (You)" : ""}
                    </td>
                    <td>{r.points} pts</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function FanZoneView({
  f,
  user,
  status,
  saving,
  onSeek,
  onRequireAuth,
}: {
  f: LiveView;
  user: BrowserUser | null;
  status: string;
  saving: boolean;
  onSeek: (seq: number) => void;
  onRequireAuth: () => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <section className="card">
        <div className="card-head">
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>Fan Zone</h1>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              Moderated match chat with delivery links, replies, reactions, and
              rolling rate limits.
            </p>
          </div>
          <span className="pill off">
            {f.teams[0]} {f.score} ({f.time} ov)
          </span>
        </div>
        <Chat
          seq={f.seq}
          seek={onSeek}
          saving={saving}
          fan={user ? { user: { name: user.name } } : undefined}
          status={status}
          profile={onRequireAuth}
        />
      </section>
    </div>
  );
}
