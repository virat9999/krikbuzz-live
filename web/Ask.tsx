import { Voice } from "./Voice";
import { useState, useRef, useEffect } from "react";
import { z } from "zod";
const reply = z.object({
  answer: z.string(),
  seq: z.int(),
  evidence: z.array(z.int()),
});
export function Ask({
  seek,
  seq,
}: {
  seek: (seq: number) => void;
  seq: number;
}) {
  const [text, edit] = useState(""),
    [history, show] = useState<
      (z.infer<typeof reply> & { question: string; id: number })[]
    >([]),
    [busy, set] = useState(false);
  const [speaking, setSpeaking] = useState<number | null>(null);
  const pending = useRef<AbortController | null>(null);
  const turn = useRef(0);
  const [failed, fail] = useState("");
  const [asked, remember] = useState({ question: "", at: 0 });
  const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;

  useEffect(
    () => () => {
      pending.current?.abort();
      if (canSpeak) window.speechSynthesis.cancel();
    },
    [canSpeak],
  );

  function speak(id: number, content: string) {
    if (!canSpeak) return;
    if (speaking === id) {
      window.speechSynthesis.cancel();
      setSpeaking(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(content);
    utt.onend = () => setSpeaking(null);
    utt.onerror = () => setSpeaking(null);
    setSpeaking(id);
    window.speechSynthesis.speak(utt);
  }

  async function ask(question: string, at = seq) {
    if (pending.current || !question.trim()) return;
    const controller = new AbortController();
    pending.current = controller;
    fail("");
    remember({ question, at });
    set(true);
    try {
      const r = await fetch("/api/matches/demo/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, seq: at }),
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(10000),
        ]),
      });
      if (r.status === 429) {
        fail("Question limit reached. Try again in a minute.");
        return;
      }
      if (!r.ok) throw Error();
      const response = reply.parse(await r.json());
      if (
        response.seq !== at ||
        response.evidence.some((id) => id < 1 || id > at)
      )
        throw Error();
      if (controller.signal.aborted) return;
      const item = { ...response, question, id: ++turn.current };
      show((previous) => [item, ...previous.slice(0, 9)]);
      edit((current) => (current === question ? "" : current));
    } catch {
      if (!controller.signal.aborted) fail("Question unavailable. Try again.");
    } finally {
      pending.current = null;
      set(false);
    }
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <form
        className="auth-form"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(text);
        }}
      >
        <label className="field">
          Ask about this innings
          <input
            className="input"
            value={text}
            onChange={(e) => edit(e.target.value)}
            maxLength={240}
            placeholder="e.g. Who is the top scorer?"
            required
          />
        </label>
        <div className="btn-row">
          <button className="btn primary" disabled={busy}>
            {busy ? "Checking…" : "Ask AI"}
          </button>
          {busy && (
            <button
              type="button"
              className="btn"
              onClick={() => pending.current?.abort()}
            >
              Cancel
            </button>
          )}
        </div>
      </form>
      {failed && (
        <div className="alert-banner error" role="alert">
          <span>{failed}</span>
          <button
            type="button"
            className="btn small"
            onClick={() => void ask(asked.question, asked.at)}
          >
            Retry
          </button>
        </div>
      )}
      <Voice draft={text} edit={edit} />
      <div aria-live="polite" aria-relevant="additions">
        {history.slice(0, 1).map((result) => (
          <Answer
            key={result.id}
            result={result}
            seek={seek}
            canSpeak={canSpeak}
            isSpeaking={speaking === result.id}
            onSpeak={() => speak(result.id, result.answer)}
          />
        ))}
      </div>
      {history.length > 1 && (
        <details className="card" style={{ padding: 12 }}>
          <summary style={{ cursor: "pointer", fontWeight: 600 }}>
            Earlier questions ({history.length - 1})
          </summary>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 10,
              marginTop: 10,
            }}
          >
            {history.slice(1).map((result) => (
              <Answer
                key={result.id}
                result={result}
                seek={seek}
                canSpeak={canSpeak}
                isSpeaking={speaking === result.id}
                onSpeak={() => speak(result.id, result.answer)}
              />
            ))}
          </div>
        </details>
      )}
      <div>
        <span className="muted" style={{ display: "block", marginBottom: 6 }}>
          Suggested questions
        </span>
        <div className="btn-row">
          {[
            "Top scorer",
            "Sixes",
            "Wickets",
            "Partnership",
            "Last five overs",
            "Most expensive over",
            "Chase",
            "What if add 6 runs",
          ].map((q) => (
            <button
              type="button"
              className="btn small"
              key={q}
              disabled={busy}
              onClick={() => {
                edit(q);
                void ask(q);
              }}
            >
              {q}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Answer({
  result,
  seek,
  canSpeak,
  isSpeaking,
  onSpeak,
}: {
  result: z.infer<typeof reply> & { question: string };
  seek: (seq: number) => void;
  canSpeak: boolean;
  isSpeaking: boolean;
  onSpeak: () => void;
}) {
  return (
    <div className="feed-item" style={{ gap: 8 }}>
      <div className="feed-row">
        <strong>{result.question}</strong>
        {canSpeak && (
          <button type="button" className="btn small" onClick={onSpeak}>
            {isSpeaking ? "Stop" : "Read aloud"}
          </button>
        )}
      </div>
      <p style={{ margin: 0 }}>
        {result.answer}{" "}
        <span className="muted" title={`Based on delivery #${result.seq}`}>
          · Verified from match data
        </span>
      </p>
      {result.evidence.length > 0 && (
        <details>
          <summary className="muted" style={{ cursor: "pointer" }}>
            Supporting deliveries ({result.evidence.length})
          </summary>
          <div className="btn-row" style={{ marginTop: 6 }}>
            {result.evidence.map((id) => (
              <button
                type="button"
                className="btn small"
                key={id}
                onClick={() => seek(id)}
              >
                #{id}
              </button>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
