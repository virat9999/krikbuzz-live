import { useEffect, useRef, useState } from "react";
interface Speech {
  lang: string;
  start(): void;
  abort(): void;
  onresult: (event: {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
}
type SpeechClass = new () => Speech;
declare global {
  interface Window {
    SpeechRecognition?: SpeechClass;
    webkitSpeechRecognition?: SpeechClass;
  }
}
export function Voice({
  edit,
  draft,
}: {
  edit: (text: string) => void;
  draft: string;
}) {
  const SpeechAPI = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  const [notice, set] = useState("");
  const active = useRef<Speech | null>(null);
  function cancel() {
    const session = active.current;
    active.current = null;
    try {
      session?.abort();
    } catch {
      /* Some engines already ended the session. */
    }
  }
  useEffect(() => {
    set((current) =>
      current === "Listening..." ? "Stopped. Review your question." : current,
    );
    return cancel;
  }, [draft]);
  if (!SpeechAPI) return <p>Voice unavailable. Type your question.</p>;
  function listen() {
    if (!SpeechAPI) return;
    if (active.current) {
      cancel();
      set("Stopped. Type or try again.");
      return;
    }
    try {
      const r = new SpeechAPI();
      active.current = r;
      r.lang = "en-IN";
      r.onresult = (e) => {
        if (active.current !== r) return;
        const text = e.results[0]?.[0]?.transcript;
        if (text) {
          cancel();
          edit(text.slice(0, 240));
          set("Review the transcript before sending.");
        }
      };
      r.onerror = (e) => {
        if (active.current !== r) return;
        active.current = null;
        set(
          e.error === "not-allowed" || e.error === "service-not-allowed"
            ? "Microphone denied. Type instead."
            : "Voice unavailable. Type instead.",
        );
      };
      r.onend = () => {
        if (active.current !== r) return;
        active.current = null;
        set((text) =>
          text === "Listening..." ? "Stopped. Type or try again." : text,
        );
      };
      set("Listening...");
      r.start();
    } catch {
      active.current = null;
      set("Voice unavailable. Type instead.");
    }
  }
  return (
    <div className="btn-row">
      <button type="button" className="btn small" onClick={listen}>
        {notice === "Listening..." ? "Stop listening" : "Use microphone"}
      </button>
      <span className="muted" role="status">
        {notice || "Your browser may process audio online."}
      </span>
    </div>
  );
}
