import { Alerts } from "./Alerts";
import { Timeline } from "./Timeline";
import { Chat, Commentary } from "./Community";
import { Profile, Picks, type Fan } from "./Fan";
import { Ask } from "./Ask";
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "./style.css";
import { restore, useGame } from "./useGame";
const tabs = ["Live", "Match", "Predict", "Chat", "Ask"];
function App() {
  const [fan, changeFan] = useState<Fan>();
  const [saving, save] = useState(false);
  const [tab, set] = useState("Live");
  const [theme, change] = useState(() => {
    try {
      return localStorage.getItem("theme") || "system";
    } catch {
      return "system";
    }
  });
  const activeTool = React.useRef<HTMLButtonElement>(null);
  const [panel, open] = useState("");
  const {
    view: live,
    status,
    missed,
    dismiss,
    stats,
    disconnect,
    storageError,
  } = useGame(saving);
  const [frozen, freeze] = useState<typeof live>();
  const [issue, error] = useState("");
  const f = frozen ?? live;
  const request = React.useRef(0);
  async function seek(id: number) {
    const n = ++request.current;
    error("");
    try {
      const past = await restore(id);
      if (request.current === n) freeze(past);
    } catch {
      if (request.current === n) error("Delivery unavailable");
    }
  }

  if (!f)
    return (
      <div className="shell">
        <main>
          <h1>Krikbuzz Live</h1>
          <p role="status">{status}</p>
          <button onClick={() => location.reload()}>Retry</button>
        </main>
      </div>
    );
  return (
    <div
      className="shell"
      data-theme={theme}
      data-tab={tab}
      onKeyDown={(e) => {
        if (e.key === "Escape" && panel && !e.defaultPrevented) {
          activeTool.current?.focus();
          open("");
        }
      }}
    >
      <header>
        <strong className="flex items-center gap-2">
          <svg width="30" height="32" viewBox="0 0 30 32" aria-hidden="true">
            <path
              fill="currentColor"
              d="M3 4h6v24H3zm8 12L21 4h7L18 16l10 12h-7z"
            />
          </svg>
          Krikbuzz Live
        </strong>
        <select
          aria-label="Colour theme"
          value={theme}
          onChange={(e) => {
            change(e.target.value);
            try {
              localStorage.setItem("theme", e.target.value);
            } catch {
              /* Session only */
            }
          }}
        >
          <option value="system">System</option>
          <option value="dark">Dark</option>
          <option value="light">Light</option>
        </select>
      </header>
      <main>
        <div className="flex justify-between items-center flex-wrap">
          <b>DEMO · T20</b>
          <span className="sample" role="status">
            {status}
          </span>
        </div>
        <nav aria-label="Match sections">
          {tabs.map((name, i) => (
            <button
              key={name}
              aria-current={tab === name ? "page" : undefined}
              onClick={() => set(name)}
              accessKey={String(i + 1)}
              aria-keyshortcuts={"Alt+Shift+" + (i + 1)}
            >
              {name}
            </button>
          ))}
        </nav>

        {storageError && (
          <p>Local storage unavailable. Recovery may be incomplete.</p>
        )}
        {issue && <p role="alert">{issue}</p>}
        {frozen && (
          <button
            className="back"
            onClick={() => {
              request.current++;
              freeze(undefined);
            }}
          >
            Replay #{frozen.seq} · Return to Live (
            {(live?.seq ?? frozen.seq) - frozen.seq} newer)
          </button>
        )}
        {missed.length > 0 && (
          <section>
            <h2>While you were away</h2>
            {missed.map((g) => (
              <div key={g.game + "-" + g.innings}>
                Game {g.game}, innings {g.innings} · {g.runs} runs, {g.wickets}{" "}
                wickets, {g.boundaries} boundaries in {g.deliveries} deliveries{" "}
                {g.moments.map((n) => (
                  <button key={n} onClick={() => seek(n)}>
                    #{n}
                  </button>
                ))}
              </div>
            ))}
            <button onClick={dismiss}>Dismiss</button>
          </section>
        )}
        <div className="layout">
          <aside>
            {!saving && (
              <section>
                <h2>Match Pulse</h2>
                <p>
                  {f.phase} · {f.runs} runs across {f.legal} recent legal balls
                  and extras
                </p>
                {f.partnership !== null && (
                  <p>Runs since last wicket or start: {f.partnership}</p>
                )}
                <p>Runs by completed over</p>
                <div className="bars">
                  {f.overs.map((runs, i) => (
                    <div key={i}>
                      <b>{runs}</b>
                      <div style={{ height: runs * 5 }} />
                      Ov {f.start + i}
                    </div>
                  ))}
                </div>
              </section>
            )}
            <section>
              <h2>Run rates</h2>
              <Row a="Target" b={f.target} />
              <Row a="Required rate" b={f.required} />
              <Row a="Current rate" b={f.rate} />
            </section>
          </aside>
          <article>
            <section className="score">
              <div className="flex justify-between flex-wrap">
                <b>{f.innings}</b>
                <span>Target {f.target}</span>
              </div>
              <h1>{f.teams[0]}</h1>
              <div className="flex items-center gap-4 flex-wrap">
                <strong aria-live="polite">{f.score}</strong>
                <span>
                  {f.time} overs
                  <br />
                  CRR {f.rate}
                </span>
              </div>
              <p>{f.equation}</p>
              <div>
                {f.teams[1]} · {f.opponent}
              </div>
            </section>
            <section>
              <h2>Recent balls</h2>
              <div className="balls">
                {f.balls.map((ball, i) => (
                  <React.Fragment key={i}>
                    {f.breaks.includes(i) && (
                      <span aria-label="End of over">|</span>
                    )}
                    <b data-run={ball}>{ball}</b>
                  </React.Fragment>
                ))}
              </div>
              <Row a="Batting" b="Runs (balls)" />
              {f.batters.map(([name, r, b]) => (
                <Row key={name} a={name} b={r + " (" + b + ")"} />
              ))}
              <Row a={f.bowler} b={f.figures} />
            </section>
            <section>
              <h2>Latest delivery</h2>
              <p>{f.latest}</p>
              <Commentary seq={f.seq} saving={saving} />
            </section>
          </article>
          <div className="side">
            <section>
              <h2>{tab === "Live" ? "Next prediction" : tab}</h2>
              {tab === "Live" || tab === "Predict" ? (
                <>
                  <p>{f.prompt}</p>
                  {f.over > 0 && f.over <= 20 && (
                    <p>
                      Closes on the first delivery, including a wide or no-ball.
                    </p>
                  )}
                  <Picks
                    key={fan?.user.name ?? "guest"}
                    fan={fan}
                    profile={() => open("Profile")}
                    enabled={
                      !frozen &&
                      status === "Connected" &&
                      f.over > 0 &&
                      f.over <= 20
                    }
                    standings={tab === "Predict"}
                    game={f.game}
                    innings={f.number}
                    over={f.over}
                  />
                </>
              ) : tab === "Chat" ? (
                <Chat
                  seq={f.seq}
                  seek={seek}
                  saving={saving}
                  key={fan?.user.name ?? "guest"}
                  fan={fan}
                  status={status}
                  profile={() => open("Profile")}
                />
              ) : tab === "Ask" ? (
                <Ask seek={seek} seq={f.seq} />
              ) : (
                <>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void seek(
                        Number(new FormData(e.currentTarget).get("seq")),
                      );
                    }}
                  >
                    <label>
                      Replay delivery
                      <input
                        name="seq"
                        type="number"
                        min="1"
                        max={live?.seq}
                        required
                      />
                    </label>
                    <button>Replay</button>
                  </form>
                  <Row a="Game" b={f.game} />
                  <Row a="Delivery sequence" b={f.seq} />
                  <Timeline
                    plays={f.plays}
                    game={f.game}
                    innings={f.number}
                    seek={seek}
                  />
                </>
              )}
            </section>
            <section>
              <h2>Match tools</h2>
              <button aria-pressed={saving} onClick={() => save(!saving)}>
                Data Saver · {saving ? "On" : "Off"}
              </button>
              {["Profile", "Diagnostics", "Keyboard shortcuts"].map((n) => (
                <button
                  key={n}
                  ref={panel === n ? activeTool : undefined}
                  aria-expanded={panel === n}
                  onClick={() => open(panel === n ? "" : n)}
                >
                  {n} {panel === n ? "−" : "+"}
                </button>
              ))}
              {panel === "Profile" ? (
                <>
                  <Profile fan={fan} change={changeFan} />
                  {fan && <Alerts token={fan.token} />}
                </>
              ) : (
                panel && (
                  <p>
                    {panel === "Diagnostics" ? (
                      <>
                        {status}
                        <br />
                        Socket RTT{" "}
                        {stats.rtt === null ? "unavailable" : stats.rtt + " ms"}
                        <br />
                        Last contiguous sequence {live?.seq}
                        <br />
                        Gaps {stats.gaps} · Recovered {stats.recovered}
                        <br />
                        Last sync{" "}
                        {stats.last
                          ? new Date(stats.last).toLocaleTimeString()
                          : "Waiting"}
                        <br />
                        <button
                          disabled={status !== "Connected"}
                          onClick={disconnect}
                        >
                          Disconnect this tab for 7 seconds
                        </button>
                      </>
                    ) : (
                      "Use browser access keys 1-5 or Tab and Enter."
                    )}
                  </p>
                )
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
function Row({ a, b }: { a: React.ReactNode; b: React.ReactNode }) {
  return (
    <div className="row flex justify-between gap-2">
      <span>{a}</span>
      <b>{b}</b>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker
    .register("/sw.js")
    .catch(() => console.warn("Offline shell unavailable"));
