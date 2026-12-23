import { Board, Scorecard, Icon } from "./Match";
import { Alerts } from "./Alerts";
import { Timeline } from "./Timeline";
import { Chat, Commentary } from "./Community";
import { Profile, Picks, type Fan } from "./Fan";
import { Ask } from "./Ask";
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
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
  const matchView = tab === "Live" || tab === "Match";
  const request = React.useRef(0);
  function openProfile() {
    open("Profile");
    requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>("[name=email]")?.focus(),
    );
  }
  async function seek(id: number) {
    const n = ++request.current;
    error("");
    try {
      const past = await restore(id);
      if (request.current === n) {
        freeze(past);
        window.scrollTo(0, 0);
      }
    } catch {
      if (request.current === n) error("Delivery unavailable");
    }
  }

  if (!f)
    return (
      <div className="shell" data-theme={theme}>
        <main>
          <h1>Krikbuzz Live</h1>
          <p role="status">{status}</p>
          <div aria-hidden="true" className="loadingScore">
            <i />
            <i />
            <i />
          </div>
          <button onClick={() => location.reload()}>Retry</button>
        </main>
      </div>
    );
  return (
    <div
      className="shell"
      data-theme={theme}
      data-tab={tab}
      data-saving={saving}
      onKeyDown={(e) => {
        if (e.key === "Escape" && panel && !e.defaultPrevented) {
          activeTool.current?.focus();
          open("");
        }
      }}
    >
      <header>
        <strong className="flex items-center gap-2">
          <img src="/mark.svg" width="36" height="36" alt="" />
          Krikbuzz <em>Live</em>
        </strong>
        <nav aria-label="Match sections">
          {tabs.map((name, i) => (
            <button
              key={name}
              aria-current={tab === name ? "page" : undefined}
              onClick={() => {
                set(name);
                window.scrollTo(0, 0);
              }}
              accessKey={String(i + 1)}
              aria-keyshortcuts={"Alt+Shift+" + (i + 1)}
            >
              <Icon index={i} />
              {name}
            </button>
          ))}
        </nav>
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
        <div className="context pair">
          <b>Simulated T20 · Game {f.game}</b>
          <span
            className="sample"
            data-online={status === "Connected"}
            role="status"
          >
            {status}
          </span>
        </div>

        {!matchView && (
          <div className="compact">
            <span>
              {f.teams[0]} <b>{f.score}</b> ({f.time} ov)
            </span>
            <span>{f.equation}</span>
          </div>
        )}
        {status.startsWith("Offline") && (
          <p role="status">
            Last known score ·{" "}
            {stats.last
              ? new Date(stats.last).toLocaleString()
              : "Time unavailable"}
          </p>
        )}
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
              window.scrollTo(0, 0);
            }}
          >
            Replay #{frozen.seq} · Return to Live (
            {(live?.seq ?? frozen.seq) - frozen.seq} newer)
          </button>
        )}
        {missed.length > 0 && (
          <section className="catchup">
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
        {matchView && <Board f={f} />}
        <div className="layout" data-match-view={matchView}>
          <aside>
            {!saving && (
              <section>
                <h2>Match Pulse</h2>
                <p>
                  {f.phase} · {f.runs} runs across {f.legal} recent legal balls
                  and extras
                </p>
                {f.partnership !== null && <p>Partnership · {f.partnership}</p>}
                <Row a="Wickets" b={f.state.wickets} />
                <Row a="Extras" b={f.state.extras} />
                <h3>Runs by completed over</h3>
                {!f.overs.length && <p>No completed overs loaded</p>}
                <div className="bars">
                  {f.overs.map((runs, i) => (
                    <div key={i}>
                      <b>{runs}</b>
                      <div
                        style={{
                          height: (runs * 96) / Math.max(1, ...f.overs),
                        }}
                      />
                      Ov {f.start + i}
                    </div>
                  ))}
                </div>
              </section>
            )}
            <section>
              <h2>Run rates</h2>
              {f.target !== "—" && <Row a="Target" b={f.target} />}
              {f.required !== "—" && <Row a="Required rate" b={f.required} />}
              {f.rate !== "—" ? (
                <Row a="Current rate" b={f.rate} />
              ) : (
                <p>Waiting for a legal ball</p>
              )}
            </section>
          </aside>
          {matchView && (
            <article>
              <section className="playFeed">
                <div className="pair recentHeading">
                  <h2>Recent balls</h2>
                  <span>{f.balls.length ? "Select to replay" : ""}</span>
                </div>
                {!f.balls.length && <p>No deliveries loaded</p>}
                <div className="balls">
                  {f.balls.map((ball, i) => (
                    <React.Fragment key={f.seq - f.balls.length + i}>
                      {f.breaks.includes(i) && (
                        <span aria-label="End of over">|</span>
                      )}
                      <button
                        type="button"
                        data-run={ball}
                        title={
                          "Replay delivery #" + (f.seq - f.balls.length + i + 1)
                        }
                        aria-label={
                          "Replay delivery " +
                          (f.seq - f.balls.length + i + 1) +
                          ", " +
                          ball
                        }
                        onClick={() => seek(f.seq - f.balls.length + i + 1)}
                      >
                        {ball}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
                <div className="latestPlay">
                  <h3>{frozen ? "Selected delivery" : "Latest delivery"}</h3>
                  <p>{f.latest}</p>
                  <Commentary seq={f.seq} saving={saving} />
                </div>
                <div className="batLine batHead">
                  <span>Batting</span>
                  <span>Runs (balls)</span>
                  <abbr title="Runs per 100 balls">SR</abbr>
                </div>
                {f.batters.map(([name, r, b]) => (
                  <div className="batLine" key={name}>
                    <span>{String(name).replace(" *", " · Striker")}</span>
                    <strong>
                      {r} ({b})
                    </strong>
                    <span>
                      {Number(b)
                        ? ((100 * Number(r)) / Number(b)).toFixed(1)
                        : "—"}
                    </span>
                  </div>
                ))}
                <Row
                  a={
                    f.bowler +
                    (f.batters.length ? " · Bowling" : " · Final figures")
                  }
                  b={f.figures}
                />
              </section>
              {tab === "Match" && <Scorecard f={f} />}
            </article>
          )}
          <div className="side">
            <section>
              <h2>
                {tab === "Ask"
                  ? "Ask the Match"
                  : tab === "Live"
                    ? "Next prediction"
                    : tab === "Match"
                      ? "Time Machine"
                      : tab}
              </h2>
              {tab === "Live" || tab === "Predict" ? (
                <>
                  <h3>{f.prompt}</h3>
                  {f.over > 0 && f.over <= 20 && (
                    <p>
                      Locks on the first ball, including wides and no-balls.
                    </p>
                  )}
                  <Picks
                    key={fan?.user.name ?? "guest"}
                    fan={fan}
                    profile={openProfile}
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
                  profile={openProfile}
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
                  <button
                    className="jump"
                    onClick={() => {
                      const card = document.getElementById("scorecard");
                      card?.focus({ preventScroll: true });
                      card?.scrollIntoView();
                    }}
                  >
                    View scorecard ↓
                  </button>
                  <Row a="Game" b={f.game} />
                  <Row a="Delivery sequence" b={f.seq} />
                  <Timeline
                    selected={frozen?.seq}
                    saving={saving}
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
              <button
                title="Defer charts and older commentary while keeping every score update"
                aria-pressed={saving}
                onClick={() => save(!saving)}
              >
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
