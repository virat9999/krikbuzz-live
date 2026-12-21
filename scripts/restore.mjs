import assert from "node:assert/strict";
import { once } from "node:events";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { localDatabase } from "../dist/database.js";
import { snapshot, writeBall } from "../dist/store.js";
import { liveServer } from "../dist/live.js";

// Accelerate only the isolated fixture. Never read or modify the demo directory.
const root = await mkdtemp(join(tmpdir(), "krik-restore-"));
const source = join(root, "source"),
  backup = join(root, "backup"),
  target = join(root, "restored");
async function append(db, seq) {
  await db.exec("update matches set next_due_at=now()");
  const ball = await writeBall(db, seq);
  assert(ball);
  return ball;
}
async function checkpoint(path) {
  const db = await localDatabase(path);
  try {
    const balls = [];
    for (let i = 0; i < 270; i++) balls.push(await append(db, i));
    const state = await snapshot(db);
    assert(state.score.game > 1);
    return { balls, state };
  } finally {
    await db.close();
  }
}
try {
  const { balls, state } = await checkpoint(source);
  await cp(source, backup, { recursive: true });
  await cp(backup, target, { recursive: true });
  const db = await localDatabase(target);
  const { server, stop, wake } = liveServer(db, false);
  const sockets = [];
  try {
    assert.deepEqual(await snapshot(db), state);
    for (const table of ["outbox", "commentary_jobs"])
      assert.equal(
        (await db.query("select count(*)::int as n from " + table)).rows[0].n,
        state.seq,
      );
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const host = "127.0.0.1:" + server.address().port;
    const response = await fetch(
      "http://" + host + "/api/matches/demo/balls?since=0",
    );
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).balls, balls);
    function connect(since) {
      const ws = new WebSocket(
        "ws://" + host + "/ws?matchId=demo&since=" + since,
      );
      sockets.push(ws);
      return ws;
    }
    const slow = connect(0);
    slow.once("open", () => slow.pause());
    await once(slow, "open");
    const fast = connect(1);
    const received = [];
    const done = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("Replay timed out")), 10000);
      fast.on("error", reject);
      fast.on("message", (data) => {
        const frame = JSON.parse(data.toString());
        if (frame.type === "ball") received.push(frame);
        if (frame.seq === 271) {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    await once(fast, "open");
    balls.push(await append(db, 270));
    wake();
    await done;
    assert.deepEqual(received, balls.slice(1));
    console.log({
      restored: state.seq,
      game: state.score.game,
      received: received.length,
      last: received.at(-1).seq,
    });
  } finally {
    for (const ws of sockets) ws.terminate();
    stop();
    await db.close();
  }
} finally {
  await rm(root, { recursive: true, force: true });
}
