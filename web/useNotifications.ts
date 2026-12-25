import { useState, useEffect, useRef, useCallback } from "react";
import { ended, type Score } from "../src/cricket";
import { DEFAULT_NOTIFY_PREFS, type NotifyPrefs } from "./useAuth";

export type AlertKind =
  | "four"
  | "six"
  | "wicket"
  | "fifty"
  | "century"
  | "hatTrick"
  | "innings"
  | "match"
  | "settlement";

export type AppAlert = {
  id: string;
  kind: AlertKind;
  title: string;
  body: string;
  seq?: number;
  time: number;
  read: boolean;
};

type LiveViewLike = {
  game: number;
  number: number;
  seq: number;
  score: string;
  teams: string[];
  state: Score;
  plays: { seq: number; value: string | number }[];
};

const STORAGE_PREFS_KEY = "krik_notify_prefs";
const STORAGE_SEEN_KEY = "krik_seen_alerts";

function readInitialPrefs(): NotifyPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_PREFS_KEY);
    if (raw) {
      return { ...DEFAULT_NOTIFY_PREFS, ...JSON.parse(raw) };
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_NOTIFY_PREFS;
}

function readSeen(): Set<string> {
  try {
    const raw = sessionStorage.getItem(STORAGE_SEEN_KEY);
    if (raw) return new Set(JSON.parse(raw));
  } catch {
    /* ignore */
  }
  return new Set();
}

function playTone(kind: AlertKind) {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === "wicket" ? "triangle" : "sine";
    const freq =
      kind === "wicket"
        ? 310
        : kind === "six"
          ? 660
          : kind === "four"
            ? 520
            : 440;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.04, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
    osc.onended = () => void ctx.close();
  } catch {
    /* Audio blocked or unavailable */
  }
}

export function useNotifications(
  live: LiveViewLike | undefined,
  status: string,
) {
  const [prefs, setPrefsState] = useState<NotifyPrefs>(readInitialPrefs);
  const [history, setHistory] = useState<AppAlert[]>([]);
  const [toasts, setToasts] = useState<AppAlert[]>([]);
  const [flash, setFlash] = useState<"" | "four" | "six" | "wicket">("");
  const seenRef = useRef<Set<string>>(readSeen());
  const prevRef = useRef<{
    seq: number;
    game: number;
    innings: number;
    batters: number[];
    ended: boolean;
  } | null>(null);
  const mountedRef = useRef(false);

  const setPrefs = useCallback((next: NotifyPrefs) => {
    setPrefsState(next);
    try {
      localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }, []);

  const pushAlert = useCallback(
    (item: Omit<AppAlert, "time" | "read">) => {
      if (seenRef.current.has(item.id)) return;
      seenRef.current.add(item.id);
      if (seenRef.current.size > 400) {
        const trimmed = [...seenRef.current].slice(-250);
        seenRef.current = new Set(trimmed);
      }
      try {
        sessionStorage.setItem(
          STORAGE_SEEN_KEY,
          JSON.stringify([...seenRef.current]),
        );
      } catch {
        /* ignore */
      }
      if (!prefs[item.kind]) return;
      const alert: AppAlert = { ...item, time: Date.now(), read: false };
      setHistory((prev) => [alert, ...prev].slice(0, 40));
      setToasts((prev) => [alert, ...prev].slice(0, 3));
      if (prefs.sound) playTone(item.kind);
      if (
        item.kind === "four" ||
        item.kind === "six" ||
        item.kind === "wicket"
      ) {
        setFlash(item.kind);
        window.setTimeout(() => setFlash(""), 900);
      }
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== alert.id));
      }, 4500);
    },
    [prefs],
  );

  // Listen for verified prediction settlement broadcasts
  useEffect(() => {
    function onUpdate(e: Event) {
      if (!(e instanceof CustomEvent) || e.detail?.type !== "leaderboard")
        return;
      const seq = Number(e.detail.seq ?? 0);
      pushAlert({
        id: "settlement:" + (seq || Date.now()),
        kind: "settlement",
        title: "Predictions settled",
        body: "Leaderboard standings have been updated.",
      });
    }
    window.addEventListener("match-update", onUpdate);
    return () => window.removeEventListener("match-update", onUpdate);
  }, [pushAlert]);

  // Detect verified single-step committed deliveries only (never replay/reconnect!)
  useEffect(() => {
    if (!live || status !== "Connected") return;
    const batterRuns = live.state.batters.map((b) => b.runs);
    const isEnded = ended(live.state);
    const prev = prevRef.current;

    if (!mountedRef.current || !prev) {
      mountedRef.current = true;
      prevRef.current = {
        seq: live.seq,
        game: live.game,
        innings: live.number,
        batters: batterRuns,
        ended: isEnded,
      };
      return;
    }

    // Only emit live alerts on sequential advance (skip reconnect jumps)
    if (live.seq === prev.seq + 1) {
      const last = live.plays.at(-1);
      if (last) {
        if (last.value === 4) {
          pushAlert({
            id: `demo:${live.seq}:four`,
            kind: "four",
            title: "FOUR!",
            body: `${live.teams[0]} move to ${live.score} (#${live.seq})`,
            seq: live.seq,
          });
        } else if (last.value === 6) {
          pushAlert({
            id: `demo:${live.seq}:six`,
            kind: "six",
            title: "SIX!",
            body: `${live.teams[0]} clear the rope — ${live.score} (#${live.seq})`,
            seq: live.seq,
          });
        } else if (last.value === "wicket") {
          pushAlert({
            id: `demo:${live.seq}:wicket`,
            kind: "wicket",
            title: "WICKET!",
            body: `${live.teams[0]} now ${live.score} (#${live.seq})`,
            seq: live.seq,
          });
          // Hat-trick: 3 consecutive legal wickets
          const legalTail = live.plays
            .filter((p) => p.value !== "wide" && p.value !== "noBall")
            .slice(-3);
          if (
            legalTail.length === 3 &&
            legalTail.every((p) => p.value === "wicket")
          ) {
            pushAlert({
              id: `demo:${live.seq}:hatTrick`,
              kind: "hatTrick",
              title: "HAT-TRICK!",
              body: `Three wickets in three legal balls (#${live.seq})`,
              seq: live.seq,
            });
          }
        }
      }

      // Batter milestones (50 / 100)
      if (live.game === prev.game && live.number === prev.innings) {
        batterRuns.forEach((runs, idx) => {
          const before = prev.batters[idx] ?? 0;
          if (before < 50 && runs >= 50) {
            pushAlert({
              id: `demo:${live.game}:${live.number}:b${idx}:50`,
              kind: "fifty",
              title: "Half-century!",
              body: `Batter ${idx + 1} reaches ${runs} runs (#${live.seq})`,
              seq: live.seq,
            });
          }
          if (before < 100 && runs >= 100) {
            pushAlert({
              id: `demo:${live.game}:${live.number}:b${idx}:100`,
              kind: "century",
              title: "Century!",
              body: `Batter ${idx + 1} brings up ${runs} runs (#${live.seq})`,
              seq: live.seq,
            });
          }
        });
      }

      // Innings / Match completion
      if (isEnded && !prev.ended) {
        if (live.number === 1) {
          pushAlert({
            id: `demo:${live.game}:innings1`,
            kind: "innings",
            title: "Innings complete",
            body: `${live.teams[0]} finish on ${live.score}. Target set: ${live.state.runs + 1}.`,
            seq: live.seq,
          });
        } else {
          pushAlert({
            id: `demo:${live.game}:match`,
            kind: "match",
            title: "Match complete",
            body: `Game ${live.game} finished — ${live.teams[0]} ${live.score}.`,
            seq: live.seq,
          });
        }
      }
    }

    prevRef.current = {
      seq: live.seq,
      game: live.game,
      innings: live.number,
      batters: batterRuns,
      ended: isEnded,
    };
  }, [live, status, pushAlert]);

  const unreadCount = history.filter((a) => !a.read).length;

  const markAllRead = useCallback(() => {
    setHistory((prev) => prev.map((a) => ({ ...a, read: true })));
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearHistory = useCallback(() => setHistory([]), []);

  return {
    prefs,
    setPrefs,
    history,
    toasts,
    unreadCount,
    flash,
    markAllRead,
    dismissToast,
    clearHistory,
  };
}
