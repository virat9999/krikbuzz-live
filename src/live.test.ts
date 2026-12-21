import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { WebSocket } from "ws";
import { localDatabase } from "./database.js";
import { liveServer } from "./live.js";
import { snapshot } from "./store.js";
test(
  "unattended demo plus 50 local clients replay before live",
  { timeout: 25000 },
  async (t) => {
    const db = await localDatabase();
    const { server, stop } = liveServer(db);
    t.after(async () => {
      stop();
      await db.close();
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    const host = "127.0.0.1:" + address.port;
    const api = "http://" + host + "/api/matches";
    await delay(500);
    assert.equal((await fetch("http://" + host + "/api/ready")).status, 200);
    const bad = new WebSocket("ws://" + host + "/ws?matchId=demo", {
      origin: "https://other.invalid",
    });
    await assert.rejects(once(bad, "open"), /403/);
    assert.equal((await snapshot(db)).seq, 1);
    for (const raw of ["-1", "1.2", "2", "", "1&since=1", "01"])
      assert.equal((await fetch(api + "/demo/balls?since=" + raw)).status, 422);
    assert.equal((await fetch(api + "/other/balls")).status, 404);
    for (const route of [
      "",
      "/demo/leaderboard",
      "/demo/snapshot",
      "/demo/history/1",
    ])
      assert.equal((await fetch(api + route)).status, 200);
    const probe = new WebSocket("ws://" + host + "/ws?matchId=demo&since=1");
    await once(probe, "open");
    const response = once(probe, "message");
    probe.send("ping");
    assert.deepEqual(JSON.parse(String((await response)[0])), { type: "pong" });
    const closed = once(probe, "close");
    probe.send("write");
    assert.equal((await closed)[0], 1008);
    const read = (since: number, end: number) =>
      new Promise<number[]>((resolve, reject) => {
        const ws = new WebSocket(
          "ws://" + host + "/ws?matchId=demo&since=" + since,
        );
        const seen: number[] = [];
        ws.on("error", reject);
        ws.on("message", (data) => {
          const b = JSON.parse(data.toString());
          seen.push(b.seq);
          if (b.seq === end) {
            ws.close();
            resolve(seen);
          }
        });
      });
    const clients = await Promise.all(
      Array.from({ length: 50 }, () => read(0, 3)),
    );
    for (const seen of clients) assert.deepEqual(seen, [1, 2, 3]);
    assert.deepEqual(await read(1, 3), [2, 3]);
    const recovery = await (await fetch(api + "/demo/balls?since=1")).json();
    assert.deepEqual(
      recovery.balls.map((b: { seq: number }) => b.seq),
      [2, 3],
    );
  },
);
