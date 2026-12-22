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
  const pending = useRef<AbortController | null>(null);
  const turn = useRef(0);
  const [failed, fail] = useState("");
  const [asked, remember] = useState({ question: "", at: 0 });
  useEffect(() => () => pending.current?.abort(), []);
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
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(text);
        }}
      >
        <label>
          Ask about this innings
          <input
            value={text}
            onChange={(e) => edit(e.target.value)}
            maxLength={240}
            required
          />
        </label>
        <button disabled={busy}>{busy ? "Checking…" : "Ask"}</button>
      </form>
      {busy && <button onClick={() => pending.current?.abort()}>Cancel</button>}
      {failed && (
        <p role="alert">
          {failed}{" "}
          <button onClick={() => void ask(asked.question, asked.at)}>
            Retry
          </button>
        </p>
      )}
      <Voice draft={text} edit={edit} />
      <div aria-live="polite" aria-relevant="additions">
        {history.slice(0, 1).map((result) => (
          <Answer key={result.id} result={result} seek={seek} />
        ))}
      </div>
      {history.length > 1 && (
        <details className="previous">
          <summary>Earlier questions ({history.length - 1})</summary>
          {history.slice(1).map((result) => (
            <Answer key={result.id} result={result} seek={seek} />
          ))}
        </details>
      )}
      <p>Try a question</p>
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
          className="suggestion"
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
    </>
  );
}

function Answer({
  result,
  seek,
}: {
  result: z.infer<typeof reply> & { question: string };
  seek: (seq: number) => void;
}) {
  return (
    <div className="answer">
      <b>{result.question}</b>
      <p>
        {result.answer} · As of #{result.seq}
      </p>
      {result.evidence.length > 0 && (
        <details>
          <summary>Supporting deliveries ({result.evidence.length})</summary>
          {result.evidence.map((id) => (
            <button key={id} onClick={() => seek(id)}>
              #{id}
            </button>
          ))}
        </details>
      )}
    </div>
  );
}
