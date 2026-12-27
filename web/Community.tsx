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
function isExcludedTestMessage(m: Message): boolean {
  return (
    m.id === "1" &&
    m.game === 1 &&
    m.name === "Hosted Verifier" &&
    m.text === "Hello!" &&
    m.sent_at === "2026-12-27T04:35:36.806Z"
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
    <>
      {!saving && visible.length >= 50 && !oldest && (
        <button disabled={loading} onClick={older}>
          Load older messages
        </button>
      )}
      {(paused || earlier.length > 0) && (
        <button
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
      <div
        ref={list}
        onScroll={remember}
        className="messages"
        tabIndex={0}
        aria-label="Recent chat"
      >
        {visible.length ? (
          visible.map((m) => (
            <div key={m.id} id={"chat-" + m.id}>
              <p>
                <strong>{m.name}</strong>{" "}
                <time dateTime={m.sent_at}>
                  {new Date(m.sent_at).toLocaleTimeString()}
                </time>
                <br />
                {m.reply_id && <span>Reply to #{m.reply_id} · </span>}
                {m.text}
              </p>
              {m.seq && (
                <button onClick={() => seek(m.seq!)}>Replay #{m.seq}</button>
              )}
              {fan && available && (
                <button
                  disabled={busy}
                  onClick={() => {
                    respond(m);
                    react(undefined);
                  }}
                >
                  Reply to #{m.id}
                </button>
              )}
            </div>
          ))
        ) : (
          <p>No approved messages yet.</p>
        )}
      </div>
      {!available ? (
        <p>Chat is temporarily unavailable. Please try again later.</p>
      ) : !fan ? (
        <button className="primary" onClick={profile}>
          Sign in to chat
        </button>
      ) : (
        <form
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
          {reply && (
            <>
              <button
                type="button"
                onClick={() => {
                  respond(undefined);
                  react(undefined);
                }}
              >
                Cancel reply to {reply.name}
              </button>
              {!saving && (
                <select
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
            </>
          )}
          {seq > 0 && (
            <button
              type="button"
              onClick={() => link(reference ? undefined : seq)}
            >
              {reference
                ? "Remove delivery #" + reference
                : "Attach delivery #" + seq}
            </button>
          )}
          <label>
            Message
            <input
              required
              maxLength={400}
              value={reaction ?? text}
              disabled={busy || !!reaction}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          <button disabled={busy || status !== "Connected"}>Send</button>
        </form>
      )}
      <p role="status">{notice}</p>
    </>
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
