import { randomUUID } from "node:crypto";
import { clearHubPresence, updateHubPresence } from "./quota.js";
import { accepts } from "./security.js";
import { messages } from "./chat.js";
import { leaderboard } from "./predictions.js";
import { createServer } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import type { Database } from "./db.js";
import { createApp, cursor } from "./app.js";
import { page, snapshot, writeBall } from "./store.js";
export function liveServer(db: Database, automatic = true) {
  const server = createServer(createApp(db));
  const hub = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const peers = new Map<WebSocket, number>();
  const instanceId = randomUUID();
  const reportPresence = () => {
    void updateHubPresence(db, instanceId, peers.size).catch(() => {});
  };
  const presenceTimer = setInterval(reportPresence, 5000);
  server.once("close", () => {
    clearInterval(presenceTimer);
    void clearHubPresence(db, instanceId).catch(() => {});
  });
  let high = 0;
  const pendingPong = new WeakSet<WebSocket>();
  const heartbeat = setInterval(() => {
    for (const ws of peers.keys()) {
      if (pendingPong.has(ws)) {
        ws.terminate();
        continue;
      }
      if (ws.readyState === WebSocket.OPEN) {
        pendingPong.add(ws);
        ws.ping();
      }
    }
  }, 20000);
  server.once("close", () => clearInterval(heartbeat));
  server.headersTimeout = 10000;
  server.requestTimeout = 15000;
  const busy = new Set<WebSocket>();
  // Readers with the same bounds share one query and one serialization per ball.
  const inFlight = new Map<string, Promise<string[]>>();
  function frames(since: number, through: number) {
    const key = since + ":" + through;
    const active = inFlight.get(key);
    if (active) return active;
    const batch = page(db, since, through)
      .then((rows) => rows.map((row) => JSON.stringify(row)))
      .finally(() => inFlight.delete(key));
    inFlight.set(key, batch);
    return batch;
  }
  // A single ordered drain per socket handles replay and new commits alike.
  async function drain(ws: WebSocket) {
    if (busy.has(ws)) return;
    busy.add(ws);
    try {
      let seq = peers.get(ws);
      if (seq === undefined) return;
      while (seq < high && ws.readyState === WebSocket.OPEN) {
        const rows = await frames(seq, high);
        if (!rows.length) throw Error("Gap");
        for (const ball of rows) {
          if (ws.readyState !== WebSocket.OPEN) return;
          if (ws.bufferedAmount > 512 * 1024) {
            ws.close(1013, "Replay required");
            return;
          }
          ws.send(ball);
          peers.set(ws, ++seq);
        }
      }
    } catch {
      ws.close(1011, "Replay failed");
    } finally {
      busy.delete(ws);
    }
  }
  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => socket.destroy());
    const reject = (code: number) =>
      socket.end("HTTP/1.1 " + code + " Rejected\r\nConnection: close\r\n\r\n");
    if (!accepts(req.headers.origin, req.headers.host)) return reject(403);
    if (peers.size >= 150) return reject(429);
    if (!req.url?.startsWith("/ws?") || req.url.length > 512)
      return reject(400);
    let url: URL;
    try {
      url = new URL(req.url ?? "", "http://localhost");
    } catch {
      return reject(400);
    }
    if (
      url.pathname !== "/ws" ||
      url.searchParams.getAll("matchId").join() !== "demo"
    )
      return reject(404);
    snapshot(db)
      .then((state) => {
        high = Math.max(high, state.seq);
        const since = cursor(url, state.seq);
        if (since === null) return reject(422);
        if (socket.destroyed) return;
        if (peers.size >= 150) return reject(429);
        hub.handleUpgrade(req, socket, head, (ws) => {
          ws.on("pong", () => pendingPong.delete(ws));
          ws.on("error", () => ws.terminate());
          ws.on("close", () => {
            peers.delete(ws);
            reportPresence();
          });

          let lastProbe = -Infinity;
          ws.on("message", (data, binary) => {
            const now = performance.now();
            if (
              binary ||
              data.toString() !== "ping" ||
              now - lastProbe < 1000
            ) {
              ws.close(1008, "Read only");
              return;
            }
            lastProbe = now;
            ws.send(JSON.stringify({ type: "pong" }));
          });
          peers.set(ws, since);
          reportPresence();
          void drain(ws);
        });
      })
      .catch(() => socket.destroy());
  });

  let chatId: string | undefined,
    fetching = false;
  async function relayChat() {
    if (fetching) return;
    fetching = true;
    try {
      if (chatId === undefined) {
        const latest = await db.query(
          "select coalesce(max(id),0)::text as id from chat_messages where match_id='demo'",
        );
        chatId = String(latest.rows[0]?.id ?? "0");
        return;
      }
      if (!peers.size) return;
      for (const m of await messages(db, chatId)) {
        const wire = JSON.stringify({
          type: "chat",
          matchId: "demo",
          message: m,
        });
        for (const ws of peers.keys())
          if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 524288)
            ws.send(wire);
        chatId = String(m.id);
      }
    } catch {
      console.error("Chat relay unavailable");
    } finally {
      fetching = false;
    }
  }
  void relayChat();
  const chatTimer = setInterval(relayChat, 400);
  server.once("close", () => clearInterval(chatTimer));
  let published = 0;
  let ticking = false;
  async function tick() {
    if (ticking) return;
    ticking = true;
    try {
      const current = await snapshot(db);
      const ball = automatic ? await writeBall(db, current.seq) : null;
      high = Math.max(high, ball?.seq ?? current.seq);
      for (const [ws, seq] of peers) if (seq < high) void drain(ws);
      if (high > published) {
        const settled = await db.query(
          "select 1 from predictions where settled_seq>$1 and settled_seq<=$2 limit 1",
          [published, high],
        );
        if (settled.rows.length) {
          const message = JSON.stringify({
            type: "leaderboard",
            leaderboard: await leaderboard(db),
          });
          for (const ws of peers.keys())
            if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 524288)
              ws.send(message);
        }
        published = high;
      }
    } catch {
      console.error("Demo tick failed");
    } finally {
      ticking = false;
    }
  }
  const timer = setInterval(tick, automatic ? 100 : 300);
  server.on("close", () => clearInterval(timer));
  return {
    server,
    wake: () => {
      void tick();
    },
    stop: () => {
      clearInterval(timer);
      for (const ws of peers.keys()) ws.terminate();
      server.close();
    },
  };
}
