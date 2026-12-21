import { Voice } from "./Voice";
import { useState } from "react";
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
    [result, show] = useState<z.infer<typeof reply>>(),
    [busy, set] = useState(false);
  async function ask(question: string) {
    set(true);
    try {
      const r = await fetch("/api/matches/demo/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, seq }),
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw Error();
      show(reply.parse(await r.json()));
    } catch {
      show({
        answer: "Question unavailable. Try again later.",
        seq,
        evidence: [],
      });
    } finally {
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
      <Voice draft={text} edit={edit} />
      {result && (
        <div role="status">
          <p>
            {result.answer} · As of #{result.seq}
          </p>
          {result.evidence.map((id) => (
            <button key={id} onClick={() => seek(id)}>
              #{id}
            </button>
          ))}
        </div>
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
