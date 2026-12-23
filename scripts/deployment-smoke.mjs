import assert from "node:assert/strict";
import { on } from "node:events";
import { WebSocket } from "ws";

const origin = new URL(process.argv[2]);
assert(
  origin.protocol === "https:" ||
    (origin.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(origin.hostname)),
  "Use an HTTPS origin or local loopback",
);
assert.equal(origin.href, origin.origin + "/");
const signal = AbortSignal.timeout(20000);
function request(path) {
  return fetch(new URL(path, origin), { signal, redirect: "error" });
}
async function json(path) {
  const response = await request(path);
  assert.equal(response.status, 200, path);
  assert.match(response.headers.get("content-type") ?? "", /application\/json/);
  return response.json();
}
const index = await request("/");
assert.equal(index.status, 200);
assert.match(index.headers.get("content-type") ?? "", /text\/html/);
const html = await index.text();
const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)];
assert(assets.length >= 2, "Expected the built JavaScript and CSS assets");
for (const [, path] of assets) {
  const asset = await request(path);
  assert.equal(asset.status, 200, path);
  assert.match(asset.headers.get("content-type") ?? "", /javascript|text\/css/);
  await asset.body?.cancel();
}
for (const path of [
  "/api/missing",
  "/server.js",
  "/web/index.html",
  "/AGENTS.md",
  "/PROGRESS.md",
  "/REQUIREMENTS.md",
  "/Krikbuzz_Live_Checkpoint_Audit.txt",
  "/.env",
]) {
  const response = await request(path);
  if (path === "/api/missing") assert.equal(response.status, 404, path);
  else assert([403, 404].includes(response.status), path);
  await response.body?.cancel();
}
assert.deepEqual(await json("/api/health"), { status: "ok" });
assert.deepEqual(await json("/api/ready"), { status: "ready" });
const base = "/api/matches/demo";
const snapshot = await json(base + "/snapshot");
assert.equal(snapshot.id, "demo");
assert(Number.isSafeInteger(snapshot.seq) && snapshot.seq >= 2);
const since = snapshot.seq - 2;
const socketUrl = new URL("/ws?matchId=demo&since=" + since, origin);
socketUrl.protocol = origin.protocol === "https:" ? "wss:" : "ws:";
const socket = new WebSocket(socketUrl, { origin: origin.origin });
try {
  let received = since;
  for await (const [payload] of on(socket, "message", {
    signal,
    close: ["close"],
  })) {
    const frame = JSON.parse(payload.toString());
    if (frame.type === "chat" || frame.type === "leaderboard") continue;
    assert.equal(frame.type, "ball");
    assert.equal(frame.matchId, "demo");
    assert.equal(frame.seq, ++received);
    if (received === snapshot.seq + 1) {
      const { balls } = await json(base + "/balls?since=" + (received - 1));
      assert.deepEqual(balls[0], frame);
      console.log(
        "Assets and API verified. Socket replay and next committed delivery matched.",
      );
      break;
    }
  }
  assert.equal(received, snapshot.seq + 1);
} finally {
  socket.close();
}
