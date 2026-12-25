import { useEffect, useState } from "react";
import { z } from "zod";
const row = z.object({
  over: z.int(),
  innings: z.int(),
  bucket: z.string(),
  state: z.string(),
  points: z.int().nullable(),
});
const form = z.object({
  game: z.int(),
  rank: z.int().nullable(),
  change: z.int().nullable(),
  accuracy: z.int().nullable(),
  streak: z.int(),
  results: z.array(row),
  open: z.array(row),
  community: z.array(
    z.object({
      over: z.int(),
      innings: z.int(),
      bucket: z.string(),
      votes: z.int(),
    }),
  ),
});
export function Form({
  token,
  revision,
  game,
  details,
}: {
  token?: string;
  revision: string;
  game: number;
  details: boolean;
}) {
  const [data, set] = useState<z.infer<typeof form>>();
  useEffect(() => {
    const c = new AbortController();
    let generation = 0;
    function load(e?: Event) {
      if (
        e &&
        (!(e instanceof CustomEvent) || e.detail?.type !== "leaderboard")
      )
        return;
      const current = ++generation;
      fetch("/api/matches/demo/predictions/me", {
        credentials: "same-origin",
        headers: token ? { Authorization: "Bearer " + token } : undefined,
        signal: c.signal,
        cache: "no-store",
      })
        .then((r) => r.json())
        .then((raw) => {
          if (!c.signal.aborted && current === generation) set(form.parse(raw));
        })
        .catch(() => {
          if (!c.signal.aborted && current === generation) set(undefined);
        });
    }
    load();
    window.addEventListener("match-update", load);
    return () => {
      c.abort();
      window.removeEventListener("match-update", load);
    };
  }, [token, revision, game]);
  if (!data || data.game !== game) return null;
  const total = data.community.reduce((n, r) => n + r.votes, 0);
  return (
    <>
      {data.open.map((p) => (
        <p key={p.over}>
          Over {p.over} · {p.bucket} ·{" "}
          {p.state === "locked" ? "Locked" : "Pending"}
        </p>
      ))}
      {details && (
        <>
          <h2>Your form</h2>
          <p>
            Rank {data.rank ?? "–"}{" "}
            {data.change === null
              ? ""
              : data.change > 0
                ? "↑ " + data.change
                : data.change < 0
                  ? "↓ " + -data.change
                  : "unchanged"}{" "}
            · Exact picks {data.accuracy === null ? "–" : data.accuracy + "%"} ·
            Streak {data.streak}
          </p>
          {data.results.map((p) => (
            <p key={p.innings + "-" + p.over}>
              Innings {p.innings}, over {p.over} · {p.bucket} ·{" "}
              {p.points === 10 ? "Won" : "Closed"} · {p.points} pts
            </p>
          ))}
          {total > 0 && (
            <>
              <h2>Community picks</h2>
              <p>
                Innings {data.community[0]?.innings}, over{" "}
                {data.community[0]?.over} · {total} picks
              </p>
              {data.community.map((p) => (
                <p key={p.bucket}>
                  {p.bucket} runs · {Math.round((100 * p.votes) / total)}%
                </p>
              ))}
            </>
          )}
        </>
      )}
    </>
  );
}
