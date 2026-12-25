import { useEffect, useState } from "react";
import { z } from "zod";
import { Ask } from "../Ask";
import { ScoreHero, SourceBadge, type LiveView } from "../ScoreHero";
import type { FixturesData } from "../useFixtures";

const rankingsSchema = z.object({
  leaderboard: z.array(
    z.object({ rank: z.int(), name: z.string(), points: z.int() }),
  ),
});

export function HomeView({
  f,
  flash,
  saving,
  fixtures,
  onSeek,
  onNavigate,
}: {
  f: LiveView;
  flash: "" | "four" | "six" | "wicket";
  saving: boolean;
  fixtures: FixturesData | null;
  onSeek: (seq: number) => void;
  onNavigate: (path: string) => void;
}) {
  const [leaders, setLeaders] = useState<
    z.infer<typeof rankingsSchema>["leaderboard"]
  >([]);
  const [leaderErr, setLeaderErr] = useState(false);

  useEffect(() => {
    const c = new AbortController();
    function load(e?: Event) {
      if (
        e &&
        (!(e instanceof CustomEvent) || e.detail?.type !== "leaderboard")
      )
        return;
      fetch("/api/matches/demo/leaderboard", { signal: c.signal })
        .then((r) => r.json())
        .then((raw) => {
          setLeaders(rankingsSchema.parse(raw).leaderboard.slice(0, 5));
          setLeaderErr(false);
        })
        .catch(() => {
          if (!c.signal.aborted) setLeaderErr(true);
        });
    }
    load();
    window.addEventListener("match-update", load);
    return () => {
      c.abort();
      window.removeEventListener("match-update", load);
    };
  }, [f.game]);

  const realLive = fixtures?.provider.live ?? [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <ScoreHero
        f={f}
        flash={flash}
        saving={saving}
        onSeek={onSeek}
        actions={
          <>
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
              onClick={() => onNavigate("/predictions")}
            >
              Quick Predict ({f.over > 0 ? `Over ${f.over}` : "Closed"})
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => onNavigate("/analytics")}
            >
              Analytics
            </button>
          </>
        }
      />

      <div className="home-grid">
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <section className="card">
            <div className="card-head">
              <h2>Live & Featured Matches</h2>
              <button
                type="button"
                className="btn small"
                onClick={() => onNavigate("/live")}
              >
                All live matches
              </button>
            </div>
            <div className="grid-2">
              <button
                type="button"
                className="feed-item feed-item-btn"
                onClick={() => onNavigate("/match/demo")}
              >
                <div className="feed-row">
                  <SourceBadge source="simulated" />
                  <span className="muted">T20</span>
                </div>
                <strong>
                  {f.teams[0]} vs {f.teams[1]}
                </strong>
                <span className="tabular">
                  {f.score} ({f.time} ov) · {f.equation}
                </span>
                <span className="muted">
                  Game {f.game} · Krikbuzz Virtual Oval
                </span>
              </button>

              {realLive.length > 0 ? (
                realLive.slice(0, 3).map((m) => (
                  <div key={m.id} className="feed-item">
                    <div className="feed-row">
                      <SourceBadge source={m.source} />
                      <span className="muted">{m.format}</span>
                    </div>
                    <strong>{m.name}</strong>
                    <span className="muted">{m.status}</span>
                    <span className="muted">{m.venue}</span>
                  </div>
                ))
              ) : (
                <div className="feed-item">
                  <SourceBadge
                    source={fixtures?.provider.source ?? "unavailable"}
                  />
                  <strong>Real international feeds</strong>
                  <span className="muted">
                    {fixtures?.provider.configured
                      ? "No live external matches right now."
                      : "External CricAPI key not configured on server. Simulated match stays live independently."}
                  </span>
                </div>
              )}
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Quick Ask AI</h2>
              <button
                type="button"
                className="btn small"
                onClick={() => onNavigate("/ask")}
              >
                Full Ask AI
              </button>
            </div>
            <Ask seek={onSeek} seq={f.seq} />
          </section>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <section className="card">
            <div className="card-head">
              <h2>Leaderboard Preview</h2>
              <button
                type="button"
                className="btn small"
                onClick={() => onNavigate("/leaderboard")}
              >
                View all
              </button>
            </div>
            {leaderErr ? (
              <p className="muted">Standings unavailable right now.</p>
            ) : leaders.length === 0 ? (
              <p className="muted">
                No settled predictions yet. Pick the next over to appear here.
              </p>
            ) : (
              <div>
                {leaders.map((r) => (
                  <div className="kv-row" key={`${r.rank}-${r.name}`}>
                    <span>
                      <b>#{r.rank}</b> {r.name}
                    </span>
                    <b>{r.points} pts</b>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <h2>Smart Experience</h2>
            <div
              className="btn-row"
              style={{ flexDirection: "column", alignItems: "stretch" }}
            >
              <button
                type="button"
                className="btn"
                onClick={() => onNavigate("/catch-up")}
              >
                Smart Catch-Up
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => onNavigate("/time-machine")}
              >
                Time Machine Replay
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => onNavigate("/pulse")}
              >
                Match Pulse
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
