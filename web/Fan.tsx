import { Form } from "./Form";
import { useState, useEffect } from "react";
import { z } from "zod";
const account = z.object({
  token: z.string(),
  user: z.object({ name: z.string() }),
});
export type Fan = z.infer<typeof account>;
export function Profile({
  fan,
  change,
}: {
  fan?: Fan;
  change: (fan?: Fan) => void;
}) {
  const [register, mode] = useState(false),
    [busy, set] = useState(false),
    [notice, say] = useState("");
  if (fan)
    return (
      <p>
        {fan.user.name}{" "}
        <button disabled={busy} onClick={() => change()}>
          Sign out
        </button>
        <button
          disabled={busy}
          onClick={async () => {
            if (
              !window.confirm(
                "Sign out on all devices? Wicket alert subscriptions will stay active.",
              )
            )
              return;
            set(true);
            try {
              const result = await fetch("/api/auth/revoke", {
                method: "POST",
                headers: { Authorization: "Bearer " + fan.token },
                signal: AbortSignal.timeout(8000),
              });
              if (result.status === 204) {
                say("Signed out on all devices.");
                change();
              } else if (result.status === 401) {
                say("Sign in again to end other sessions.");
                change();
              } else say("Could not end other sessions. Try again.");
            } catch {
              say("Unable to confirm sign-out. Check your connection.");
            } finally {
              set(false);
            }
          }}
        >
          Sign out everywhere
        </button>
        {notice && <span role="status">{notice}</span>}
      </p>
    );
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(e.currentTarget));
        set(true);
        say("");
        try {
          const r = await fetch(
            "/api/auth/" + (register ? "signup" : "login"),
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            },
          );
          if (r.ok) change(account.parse(await r.json()));
          else
            say(
              r.status === 429
                ? "Try again in a minute."
                : r.status === 409
                  ? "Email unavailable."
                  : r.status === 422
                    ? "Check your name, email and password."
                    : "Sign-in failed.",
            );
        } catch {
          say("Service unavailable.");
        } finally {
          set(false);
        }
      }}
    >
      {register && (
        <label>
          Display name
          <input autoComplete="nickname" name="name" maxLength={48} required />
        </label>
      )}
      <label>
        Email
        <input name="email" autoComplete="email" type="email" required />
      </label>
      <label>
        Password (12+ characters)
        <input
          name="password"
          type="password"
          minLength={12}
          maxLength={128}
          autoComplete={register ? "new-password" : "current-password"}
          required
        />
      </label>
      <button disabled={busy}>{register ? "Create account" : "Sign in"}</button>{" "}
      <button type="button" disabled={busy} onClick={() => mode(!register)}>
        {register ? "Use existing account" : "Register"}
      </button>
      <p role="status">{notice}</p>
    </form>
  );
}
const rankings = z.object({
  leaderboard: z.array(
    z.object({ rank: z.int(), name: z.string(), points: z.int() }),
  ),
});
export function Picks({
  fan,
  profile,
  game,
  innings,
  over,
  enabled,
  standings,
}: {
  fan?: Fan;
  profile: () => void;
  game: number;
  innings: number;
  over: number;
  enabled: boolean;
  standings: boolean;
}) {
  const [rows, show] = useState<z.infer<typeof rankings>["leaderboard"]>(),
    [failure, fail] = useState(false);
  const [message, say] = useState(""),
    [busy, set] = useState(false);
  useEffect(() => {
    if (!standings) return;
    let alive = true;
    let revision = 0;
    function load(e?: Event) {
      if (
        e &&
        (!(e instanceof CustomEvent) || e.detail?.type !== "leaderboard")
      )
        return;
      const current = ++revision;
      fetch("/api/matches/demo/leaderboard")
        .then((r) => r.json())
        .then((data) => {
          if (alive && revision === current) {
            show(rankings.parse(data).leaderboard);
            fail(false);
          }
        })
        .catch(() => {
          if (alive && revision === current) fail(true);
        });
    }
    load();
    window.addEventListener("match-update", load);
    return () => {
      alive = false;
      window.removeEventListener("match-update", load);
    };
  }, [game, standings, enabled]);
  const [picked, pick] = useState("");
  const market = [game, innings, over].join("/");
  const [version, bump] = useState(0);
  useEffect(() => say(""), [game, innings, over]);
  async function submit(bucket: string) {
    if (!fan || busy || !enabled || picked === market) return;
    set(true);
    try {
      const response = await fetch("/api/matches/demo/predictions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + fan.token,
        },
        body: JSON.stringify({ game, innings, over, bucket }),
      });
      if (response.ok) {
        pick(market);
        bump((v) => v + 1);
      }
      say(
        response.ok
          ? ""
          : response.status === 401
            ? "Session expired. Sign in again."
            : response.status === 409
              ? "Locked or already picked."
              : "Pick rejected.",
      );
    } catch {
      say("Connection lost. Pick unconfirmed.");
    } finally {
      set(false);
    }
  }
  return (
    <>
      <div className="flex gap-2 flex-wrap">
        {["0-5", "6-10", "11+"].map((n) => (
          <button
            key={n}
            disabled={!enabled || !fan || busy || picked === market}
            onClick={() => submit(n)}
          >
            {n}
          </button>
        ))}
      </div>
      {!fan && (
        <button className="primary" onClick={profile}>
          Sign in to predict
        </button>
      )}
      <p className="rules">Exact +10 · Adjacent +3 · Miss 0</p>
      <p role="status">{message}</p>
      {fan && (
        <Form
          token={fan.token}
          revision={[innings, over, version, enabled].join("-")}
          game={game}
          details={standings}
        />
      )}
      {standings && (
        <>
          <h2>Standings</h2>
          {failure
            ? "Standings unavailable"
            : !rows
              ? "Loading"
              : rows.length
                ? rows.map((r, i) => (
                    <p className="pair" key={i}>
                      #{r.rank} {r.name} <b>{r.points} pts</b>
                    </p>
                  ))
                : "No settled picks yet."}
        </>
      )}
    </>
  );
}
