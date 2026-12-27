import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { z } from "zod";
const message = z.object({
  id: z.string().regex(/^[0-9]+$/),
  seq: z.int().nullable(),
  reply_id: z.string().nullable(),
  reaction: z.string().nullable(),
  name: z.string(),
  text: z.string(),
  sent_at: z.string(),
  game: z.int(),
});
type Message = z.infer<typeof message>;
const EXCLUDED_TEST_MESSAGES: ReadonlyArray<Message> = [
  {
    id: "1",
    seq: null,
    reply_id: null,
    reaction: null,
    name: "Hosted Verifier",
    text: "Hello!",
    game: 1,
    sent_at: "2026-12-27T04:35:36.806Z",
  },
  {
    id: "2",
    seq: 1,
    reply_id: null,
    reaction: null,
    name: "M5 Check",
    text: "Great line and length in this over",
    game: 53,
    sent_at: "2026-12-27T14:03:06.023Z",
  },
  {
    id: "3",
    seq: null,
    reply_id: "2",
    reaction: null,
    name: "M5 Check",
    text: "Agreed, tight bowling!",
    game: 53,
    sent_at: "2026-12-27T14:03:07.123Z",
  },
  {
    id: "4",
    seq: null,
    reply_id: "2",
    reaction: "Applause",
    name: "M5 Check",
    text: "Applause",
    game: 53,
    sent_at: "2026-12-27T14:03:07.630Z",
  },
];
function isExcludedTestMessage(m: Message): boolean {
  return EXCLUDED_TEST_MESSAGES.some(
    (x) =>
      m.id === x.id &&
      m.game === x.game &&
      m.name === x.name &&
      m.text === x.text &&
      m.sent_at === x.sent_at &&
      m.seq === x.seq &&
      m.reply_id === x.reply_id &&
      m.reaction === x.reaction,
  );
}
function merge(previous: Message[], incoming: Message[]) {
  const all = new Map(
    [...previous, ...incoming]
      .filter((m) => !isExcludedTestMessage(m))
      .map((m) => [m.id, m]),
  );
  return [...all.values()]
    .sort((a, b) => Number(BigInt(a.id) - BigInt(b.id)))
    .slice(-50);
}
export type ChatFan = {
  user: { name: string };
  token?: string;
};

export function Chat({
  seq,
  seek,
  saving,
  fan,
  profile,
  status,
}: {
  seq: number;
  seek: (n: number) => void;
  saving: boolean;
  fan?: ChatFan;
  profile: () => void;
  status: string;
}) {
  const [reply, respond] = useState<Message>(),
    [reference, link] = useState<number>(),
    [reaction, react] = useState<string>();
  const list = useRef<HTMLDivElement>(null);
  const [earlier, archive] = useState<Message[]>([]);
  const [loading, load] = useState(false);
  const [oldest, end] = useState(false);
  const follow = useRef(true);
  const [paused, pause] = useState(false);
  const anchor = useRef<{ id: string; offset: number } | null>(null);
  const [items, show] = useState<Message[]>([]),
    [available, enable] = useState(false),
    [notice, say] = useState(""),
    [text, edit] = useState(""),
    [busy, set] = useState(false);
  const visible = earlier.length ? earlier : items;
  function remember() {
    const box = list.current;
    if (!box) return;
    follow.current =
      earlier.length === 0 &&
      box.scrollHeight - box.clientHeight - box.scrollTop <= 4;
    pause(!follow.current);
    const top = box.getBoundingClientRect().top;
    const first = Array.from(box.children).find(
      (row) => row.getBoundingClientRect().bottom > top,
    );
    anchor.current = first
      ? { id: first.id, offset: first.getBoundingClientRect().top - top }
      : null;
  }
  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    const saved = anchor.current;
    const row = saved && document.getElementById(saved.id);
    if (follow.current) box.scrollTop = box.scrollHeight;
    else if (row)
      box.scrollTop +=
        row.getBoundingClientRect().top -
        box.getBoundingClientRect().top -
        saved.offset;
    else box.scrollTop = 0;
  }, [visible]);
  async function older() {
    const before = visible[0]?.id;
    if (!before || loading) return;
    load(true);
    try {
      const r = await fetch("/api/matches/demo/chat?before=" + before, {
        signal: AbortSignal.timeout(6000),
      });
      if (!r.ok) throw Error();
      const page = z
        .object({ messages: z.array(message) })
        .parse(await r.json())
        .messages.filter((m) => !isExcludedTestMessage(m));
      end(page.length < 50);
      if (page.length) {
        remember();
        follow.current = false;
        archive([...page, ...visible].slice(0, 150));
      }
    } catch {
      say("Older messages unavailable. Try again.");
    } finally {
      load(false);
    }
  }
  useEffect(() => {
    const c = new AbortController();
    function receive(e: Event) {
      if (!(e instanceof CustomEvent) || e.detail?.type !== "chat") return;
      const m = message.safeParse(e.detail.message);
      if (m.success) show((prev) => merge(prev, [m.data]));
    }
    window.addEventListener("match-update", receive);
    fetch("/api/matches/demo/chat", { signal: c.signal, cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        const history = z
          .object({ messages: z.array(message), configured: z.boolean() })
          .parse(data);
        show((prev) => merge(prev, history.messages));
        enable(history.configured);
      })
      .catch(() => {
        if (!c.signal.aborted) say("History unavailable.");
      });
    return () => {
      c.abort();
      window.removeEventListener("match-update", receive);
    };
  }, [status]);
  return (
    <div className="fz-chat">
      {((!saving && visible.length >= 50 && !oldest) ||
        paused ||
        earlier.length > 0) && (
        <div className="fz-history-bar">
          {!saving && visible.length >= 50 && !oldest && (
            <button
              type="button"
              className="fz-list-btn"
              disabled={loading}
              onClick={older}
            >
              {loading ? "Loading…" : "Load older messages"}
            </button>
          )}
          {(paused || earlier.length > 0) && (
            <button
              type="button"
              className="fz-list-btn"
              disabled={loading}
              onClick={() => {
                follow.current = true;
                pause(false);
                if (list.current)
                  list.current.scrollTop = list.current.scrollHeight;
                archive([]);
                end(false);
              }}
            >
              Return to latest chat
            </button>
          )}
        </div>
      )}
      <div
        ref={list}
        onScroll={remember}
        className="fz-messages messages"
        role="log"
        aria-live="polite"
        tabIndex={0}
        aria-label="Recent chat"
      >
        {visible.length ? (
          visible.map((m) => {
            const parent = m.reply_id
              ? visible.find((x) => x.id === m.reply_id)
              : undefined;
            const hasActions = Boolean(m.seq) || (Boolean(fan) && available);
            return (
              <article key={m.id} id={"chat-" + m.id} className="fz-row">
                <div className="fz-row-head">
                  <strong className="fz-author">{m.name}</strong>
                  <time className="fz-time" dateTime={m.sent_at}>
                    {new Date(m.sent_at).toLocaleTimeString([], {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </time>
                </div>
                {m.reply_id && (
                  <div className="fz-reply-ref">
                    {parent
                      ? `Replying to ${parent.name}`
                      : "In reply to an earlier message"}
                  </div>
                )}
                <p className="fz-body">
                  {m.reaction ? (
                    <span className="fz-reaction">{m.reaction}</span>
                  ) : (
                    m.text
                  )}
                </p>
                {hasActions && (
                  <div className="fz-actions">
                    {m.seq && (
                      <button
                        type="button"
                        className="fz-action"
                        aria-label={`Replay delivery ${m.seq}`}
                        title={`Replay delivery #${m.seq}`}
                        onClick={() => seek(m.seq!)}
                      >
                        Replay ball
                      </button>
                    )}
                    {fan && available && (
                      <button
                        type="button"
                        className="fz-action"
                        aria-label={`Reply to ${m.name}`}
                        disabled={busy}
                        onClick={() => {
                          respond(m);
                          react(undefined);
                        }}
                      >
                        Reply
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })
        ) : (
          <div className="fz-empty">Start the conversation.</div>
        )}
      </div>
      {!available ? (
        <p className="fz-unavailable">
          Chat is temporarily unavailable. Please try again later.
        </p>
      ) : !fan ? (
        <div className="fz-guest">
          <button type="button" className="btn primary" onClick={profile}>
            Sign in to chat
          </button>
        </div>
      ) : (
        <form
          className="fz-composer"
          onSubmit={async (e) => {
            e.preventDefault();
            set(true);
            try {
              const r = await fetch("/api/matches/demo/chat", {
                method: "POST",
                credentials: "same-origin",
                headers: {
                  "Content-Type": "application/json",
                  ...(fan.token
                    ? { Authorization: "Bearer " + fan.token }
                    : {}),
                },
                body: JSON.stringify({
                  text: reaction ?? text,
                  seq: reference,
                  replyId: reply?.id,
                  reaction,
                }),
              });
              if (r.ok) {
                edit("");
                respond(undefined);
                link(undefined);
                react(undefined);
                say("Sent.");
              } else
                say(
                  r.status === 429
                    ? "Slow down. Try again shortly."
                    : r.status === 422
                      ? "Message rejected."
                      : r.status === 401
                        ? "Sign in again."
                        : "Moderation unavailable.",
                );
            } catch {
              say("Delivery unconfirmed.");
            } finally {
              set(false);
            }
          }}
        >
          {(reply || reference !== undefined) && (
            <div className="fz-context">
              {reply && (
                <span className="fz-chip">
                  <span className="fz-chip-label">
                    Replying to {reply.name}
                  </span>
                  {!saving && (
                    <select
                      className="fz-select"
                      aria-label="Reaction"
                      value={reaction ?? ""}
                      onChange={(e) => react(e.target.value || undefined)}
                    >
                      <option value="">Write a reply</option>
                      {["Applause", "Wow", "Great play"].map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    className="fz-cancel"
                    aria-label={`Cancel reply to ${reply.name}`}
                    title="Cancel reply"
                    onClick={() => {
                      respond(undefined);
                      react(undefined);
                    }}
                  >
                    ×
                  </button>
                </span>
              )}
              {reference !== undefined && (
                <span className="fz-chip">
                  <span className="fz-chip-label">Ball attached</span>
                  <button
                    type="button"
                    className="fz-cancel"
                    aria-label="Remove attached delivery"
                    title="Remove attachment"
                    onClick={() => link(undefined)}
                  >
                    ×
                  </button>
                </span>
              )}
            </div>
          )}
          <div className="fz-composer-row">
            <input
              className="fz-input"
              type="text"
              required
              maxLength={400}
              placeholder="Write a message..."
              aria-label="Message"
              value={reaction ?? text}
              disabled={busy || !!reaction}
              onChange={(e) => edit(e.target.value)}
            />
            {seq > 0 && (
              <button
                type="button"
                className="fz-attach"
                aria-pressed={reference !== undefined}
                aria-label={
                  reference !== undefined
                    ? "Detach current delivery"
                    : "Attach current delivery"
                }
                title={
                  reference !== undefined
                    ? "Detach current delivery"
                    : "Attach current delivery"
                }
                onClick={() => link(reference !== undefined ? undefined : seq)}
              >
                <svg
                  aria-hidden="true"
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                </svg>
              </button>
            )}
            <button
              type="submit"
              className="btn primary fz-send"
              disabled={busy || status !== "Connected"}
            >
              {busy ? "Sending…" : "Send"}
            </button>
          </div>
        </form>
      )}
      {notice && (
        <p className="fz-notice" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}
export function Commentary({ seq, saving }: { seq: number; saving: boolean }) {
  const [record, show] = useState<{
    seq: number;
    line: string | null;
    configured: boolean;
    pending: boolean;
  }>();
  useEffect(() => {
    if (!seq || saving) return;
    const c = new AbortController();
    let timer = 0;
    async function read() {
      try {
        const r = await fetch("/api/matches/demo/commentary/" + seq, {
          signal: c.signal,
          cache: "no-store",
        });
        const data = z
          .object({
            seq: z.literal(seq),
            line: z.string().nullable(),
            configured: z.boolean(),
            pending: z.boolean(),
          })
          .parse(await r.json());
        if (c.signal.aborted) return;
        show(data);
        if (!data.line && data.configured && data.pending)
          timer = window.setTimeout(read, 1500);
      } catch {
        if (!c.signal.aborted)
          show({
            seq,
            line: "Commentary unavailable",
            configured: false,
            pending: false,
          });
      }
    }
    void read();
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [seq, saving]);
  if (saving || !seq) return null;
  return (
    <p className="commentary">
      {record?.seq === seq
        ? (record.line ??
          (record.configured && record.pending
            ? "Commentary updating…"
            : "Commentary unavailable right now."))
        : null}
    </p>
  );
}
