import { battingCard } from "../src/card";
import { pulse, label, type Play } from "../src/pulse";
import { saved } from "./storage";
import { summarize } from "../src/catchup";
import { useState, useEffect, useRef } from "react";
import { z } from "zod";
import {
  scoreSchema,
  deliver,
  next,
  rate,
  overs,
  outcome,
  ended,
  result,
  type Score,
} from "../src/cricket";
const snapshot = z.object({
  savedAt: z.int().positive().optional(),
  id: z.literal("demo"),
  seq: z.int().nonnegative(),
  score: scoreSchema,
});
const event = z.object({
  type: z.literal("ball"),
  matchId: z.literal("demo"),
  seq: z.int().positive(),
  value: outcome,
  total: z.int(),
  wickets: z.int(),
  legalCount: z.int(),
  game: z.int(),
  innings: z.int(),
});
function viewOf(s: Score, seq: number, plays: Play[], totals: number[]) {
  const { window: recent, partnership, legal, runs } = pulse(plays);
  const complete =
    plays.length === 0
      ? s.legal === 0 && s.ordinal === 0
      : plays[0]?.over === 1 && plays[0]?.ordinal === 1;

  const left = 120 - s.legal;
  const need = s.target === null ? null : s.target - s.runs;
  const teams = ["Coastal Kings", "Deccan Hawks"];
  if (s.innings === 2) teams.reverse();
  const bowl =
    Math.floor(Math.max(0, s.legal - (s.ordinal === 0 ? 1 : 0)) / 6) % 5;
  const arm = s.bowlers[bowl]!;
  const finished = ended(s);
  const outcome = result(s);
  const over = Math.floor(s.legal / 6) + (s.ordinal ? 2 : 1);
  return {
    state: s,
    card: battingCard(
      s,
      plays,
      complete && plays.every((p) => p.batter !== undefined),
    ),
    game: s.game,
    over: finished ? 0 : over,
    number: s.innings,
    seq,
    teams,
    innings: s.innings === 1 ? "1st innings" : "2nd innings",
    target: s.target ?? "—",
    score: s.runs + "/" + s.wickets,
    time: overs(s.legal),
    rate: rate(s.runs, s.legal) ?? "—",
    required: need === null || finished ? "—" : rate(need, left),
    equation: finished
      ? outcome === "tie"
        ? "Match tied"
        : outcome === "chased"
          ? "Target reached"
          : outcome === "defended"
            ? "Target defended"
            : "Innings complete"
      : need === null
        ? left + " balls remaining"
        : "Need " + need + " from " + left + " balls",
    opponent: s.target === null ? "Yet to bat" : s.target - 1 + " runs",
    plays,
    partnership: complete ? partnership : null,
    legal,
    runs,
    phase:
      s.legal < 36
        ? "Powerplay"
        : s.legal < 90
          ? "Middle overs"
          : "Death overs",
    balls: recent.map((r) => label(r.value)),
    breaks: recent.flatMap((r, i) => (r.ordinal === 1 && i ? [i] : [])),
    overs: totals,
    start: Math.floor(s.legal / 6) - totals.length + 1,
    batters: finished
      ? []
      : [s.striker, s.partner].map((i, index) => [
          "Batter " + (i + 1) + (index ? "" : " *"),
          s.batters[i]!.runs,
          s.batters[i]!.balls,
        ]),
    bowler: "Bowler " + (bowl + 1),
    figures: arm.wickets + "/" + arm.runs + " (" + overs(arm.balls) + ")",
    latest: recent.length
      ? "#" + seq + " · " + label(recent.at(-1)!.value)
      : "Waiting for next ball",
    prompt:
      over > 20 || finished
        ? "No upcoming over"
        : "How many runs in over " + over + "?",
  };
}

const historySchema = z.object({
  seq: z.int(),
  score: scoreSchema,
  plays: z.array(
    z.object({
      seq: z.int(),
      value: outcome,
      over: z.int(),
      ordinal: z.int(),
      batter: z.int().min(0).max(10),
      completed: z.int().nullable(),
    }),
  ),
});
export async function restore(seq: number) {
  const response = await fetch("/api/matches/demo/history/" + seq, {
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw Error("No delivery");
  const h = historySchema.parse(await response.json());
  if (h.seq !== seq) throw Error("Invalid history");
  return viewOf(
    h.score,
    h.seq,
    h.plays,
    h.plays
      .flatMap((p) => (p.completed === null ? [] : [p.completed]))
      .slice(-4),
  );
}
export function useGame(saver: boolean) {
  const saving = useRef(saver);
  saving.current = saver;
  const [missed, report] = useState<ReturnType<typeof summarize>>([]);
  const [stats, update] = useState({
    rtt: null as number | null,
    last: 0,
    recovered: 0,
    gaps: 0,
  });
  const pause = useRef<() => void>(() => {});
  const [storageError, warn] = useState(false);

  const [view, show] = useState<ReturnType<typeof viewOf>>();
  const [status, set] = useState("Loading match");
  useEffect(() => {
    let trustCache = true,
      offlineUntil = 0;
    pause.current = () => {
      if (ws?.readyState === WebSocket.OPEN) {
        offlineUntil = Date.now() + 7000;
        set("Reconnect demo");
        ws.close(1000, "Local demo");
      }
    };

    let boundary = 0;
    let backlog: z.infer<typeof event>[] = [];
    let stopped = false,
      ws: WebSocket | undefined,
      timer = 0,
      attempt = 0;
    let state: { id: string; seq: number; score: Score } | undefined;
    let recent: Play[] = [],
      totals: number[] = [];
    function retry() {
      if (stopped) return;
      set("Offline · Reconnecting");
      timer = window.setTimeout(
        connect,
        Math.max(
          offlineUntil - Date.now(),
          Math.min(15000, 500 * 2 ** attempt++) * (0.75 + 0.5 * Math.random()),
        ),
      );
    }
    async function connect() {
      try {
        {
          const cached = await saved().catch(() => warn(true));
          if (stopped) return;
          const stored = snapshot.safeParse(cached);
          if (!state && stored.success && trustCache) {
            show(viewOf(stored.data.score, stored.data.seq, [], []));
            const last = stored.data.savedAt ?? 0;
            update((s) => ({ ...s, last }));
            set("Offline · Checking saved score");
          }
          const response = await fetch("/api/matches/demo/snapshot", {
            cache: "no-store",
            signal: AbortSignal.timeout(8000),
          });
          if (!response.ok) throw Error("Snapshot unavailable");
          const head = snapshot.parse(await response.json());
          if (!state) {
            state =
              trustCache && stored.success && stored.data.seq < head.seq
                ? stored.data
                : head;
          }
          if (state.seq > head.seq) {
            state = head;
            recent = [];
            totals = [];
            backlog = [];
          }
          boundary = head.seq;
          if (!saving.current && state.seq === boundary && boundary > 0) {
            const initial = await restore(boundary);
            if (stopped) return;
            show(initial);
            recent = initial.plays;
            totals = initial.overs;
          }
          void saved(state, state.seq === boundary ? cached : undefined).catch(
            () => warn(true),
          );

          if (stopped) return;
          show(viewOf(state.score, state.seq, recent, totals));
        }
        set("Syncing");
        const rawWs = (
          import.meta as unknown as {
            env?: Record<string, string | undefined>;
          }
        ).env?.VITE_WS_ORIGIN;
        const wsBase = rawWs
          ? rawWs
              .replace(/^https:\/\//, "wss://")
              .replace(/^http:\/\//, "ws://")
          : (location.protocol === "https:" ? "wss://" : "ws://") +
            location.host;
        const socket = new WebSocket(
          wsBase.replace(/\/$/, "") + "/ws?matchId=demo&since=" + state.seq,
        );
        ws = socket;
        let sent = 0,
          probeTimer = 0;
        socket.onopen = () => {
          const probe = () => {
            if (socket.readyState === WebSocket.OPEN && !sent) {
              sent = performance.now();
              socket.send("ping");
            }
          };
          probe();
          probeTimer = window.setInterval(probe, 15000);
        };
        const watchdog = () => {
          clearTimeout(timer);
          timer = window.setTimeout(() => {
            set("Connection stalled");
            socket.close();
          }, 8500);
        };
        watchdog();
        socket.onclose = () => {
          clearInterval(probeTimer);
          update((s) => ({ ...s, rtt: null }));
          clearTimeout(timer);
          retry();
        };
        socket.onmessage = (e) => {
          if (stopped || !state || socket.readyState !== WebSocket.OPEN) return;
          try {
            const data = JSON.parse(e.data);
            if (data?.type === "pong") {
              if (sent) {
                const rtt = Math.round((performance.now() - sent) * 10) / 10;
                update((s) => ({ ...s, rtt }));
                sent = 0;
              }
              return;
            }
            if (data?.type === "leaderboard" || data?.type === "chat") {
              window.dispatchEvent(
                new CustomEvent("match-update", { detail: data }),
              );
              return;
            }
            const b = event.parse(data);
            if (b.seq <= state.seq) return;
            if (b.seq !== state.seq + 1) {
              update((s) => ({ ...s, gaps: s.gaps + 1 }));
              socket.close();
              return;
            }
            const before = next(state.score);
            const ball = deliver(before, b.value);
            const s = ball.score;
            if (
              b.total !== s.runs ||
              b.legalCount !== s.legal ||
              b.wickets !== s.wickets ||
              s.game !== b.game ||
              s.innings !== b.innings
            )
              throw Error("Score mismatch");
            if (before !== state.score) {
              recent = [];
              totals = [];
            }
            recent = [
              ...recent,
              {
                seq: b.seq,
                value: b.value,
                batter: ball.batter,
                ordinal: ball.ordinal,
                over: ball.over,
              },
            ];
            if (ball.completedRuns !== null)
              totals = [...totals, ball.completedRuns].slice(-4);
            state = { id: "demo", seq: b.seq, score: s };
            show(viewOf(s, b.seq, recent, totals));
            if (b.seq <= boundary) backlog.push(b);
            if (b.seq >= boundary) {
              const recovered = backlog.length;
              const synced = Date.now();
              update((previous) => ({
                ...previous,
                last: synced,
                recovered: previous.recovered + recovered,
              }));
              if (backlog.length) {
                report(summarize(backlog));
                backlog = [];
              }
              set("Connected");
              void saved(state).catch(() => warn(true));
            }
            attempt = 0;
            watchdog();
          } catch {
            trustCache = false;
            backlog = [];
            state = undefined;
            recent = [];
            totals = [];
            socket.close();
          }
        };
      } catch {
        retry();
      }
    }
    function lost() {
      set("Offline · Reconnecting");
      ws?.close();
    }
    function resume() {
      if (
        document.visibilityState === "visible" &&
        ws?.readyState === WebSocket.OPEN
      ) {
        set("Syncing");
      }
    }
    window.addEventListener("offline", lost);
    document.addEventListener("visibilitychange", resume);
    void connect();
    return () => {
      window.removeEventListener("offline", lost);
      document.removeEventListener("visibilitychange", resume);
      stopped = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, []);
  return {
    view,
    status,
    missed,
    storageError,
    stats,
    disconnect: () => pause.current(),
    dismiss: () => report([]),
  };
}
