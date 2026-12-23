import { once } from "node:events";
import { execFileSync, fork } from "node:child_process";
import { WebSocket } from "ws";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { liveServer } from "../dist/live.js";
import { postgres } from "../dist/postgres.js";
import { writeBall } from "../dist/store.js";
import { subscribe } from "./redis.mjs";
import { testRedis, until } from "./test-redis.mjs";

// The parent passes only disposable runtime credentials to each test process.
if (process.send && process.argv[2] === "hub") {
  const { db } = postgres(process.env.DATABASE_URL);
  const { server, stop, wake } = liveServer(db, false);
  if (process.env.REDIS_URL)
    server.once(
      "close",
      subscribe((seq) => {
        if (process.connected) process.send({ hint: seq });
        wake();
      }),
    );
  process.once("disconnect", stop);
  server.once("close", () => void db.close());
  server.listen(0, "127.0.0.1", () => process.send(server.address().port));
}
export async function verifyHubs(db, url, secret, redisBinary) {
  const bus = redisBinary ? await testRedis(redisBinary) : null;
  const hints = [[], []],
    ports = [];
  let publisher;
  const children = [],
    sockets = [];
  try {
    if (bus) {
      await bus.start();
      execFileSync(process.execPath, ["scripts/preflight.mjs", "redis"], {
        env: { REDIS_URL: bus.url, SystemRoot: process.env.SystemRoot },
        stdio: "inherit",
        timeout: 12000,
      });
    }
    const streams = await Promise.all(
      [0, 1].map(async (index) => {
        const child = fork(new URL(import.meta.url), ["hub"], {
          windowsHide: true,
          env: {
            SystemRoot: process.env.SystemRoot,
            DATABASE_URL: url,
            JWT_SECRET_HEX: secret,
            ...(bus ? { REDIS_URL: bus.url } : {}),
          },
        });
        children.push(child);
        child.on("message", (m) => {
          if (m.hint) hints[index].push(m.hint);
        });
        const [port] = await once(child, "message", {
          signal: AbortSignal.timeout(20000),
        });
        ports.push(port);
        const socket = new WebSocket(
          "ws://127.0.0.1:" + port + "/ws?matchId=demo&since=0",
        );
        sockets.push(socket);
        const stream = [];
        socket.on("message", (data) => stream.push(JSON.parse(String(data))));
        await once(socket, "open", { signal: AbortSignal.timeout(5000) });
        return stream;
      }),
    );
    await until(() => streams.every((s) => s.length === 2), "initial replay");
    if (bus) {
      await bus.subscribed();
      publisher = fork(new URL("./publish.mjs", import.meta.url), [], {
        windowsHide: true,
        env: {
          SystemRoot: process.env.SystemRoot,
          DATABASE_URL: url,
          REDIS_URL: bus.url,
        },
      });
    }
    const deadline = AbortSignal.timeout(6000);
    while (!(await writeBall(db, 2))) {
      deadline.throwIfAborted();
      await delay(100);
    }
    for (let i = 0; i < 50 && streams.some((s) => s.length < 3); i++)
      await delay(100);
    assert.deepEqual(streams[0], streams[1]);
    assert.deepEqual(
      streams[0].map((x) => x.seq),
      [1, 2, 3],
    );
    console.log("Two API processes replayed 1,2 and received 3");
    if (bus) {
      await until(
        () => hints.every((h) => h.includes(3)),
        "sequence 3 via Redis",
      );
      await bus.stop();
      // Exercise the actual HTTP limit across both processes without the bus.
      const statuses = await Promise.all(
        Array.from({ length: 22 }, async (_, i) => {
          const r = await fetch(
            "http://127.0.0.1:" + ports[i % 2] + "/api/matches/demo/ask",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ question: "Top scorer", seq: 3 }),
              signal: AbortSignal.timeout(8000),
            },
          );
          const body = await r.json();
          if (r.ok) assert.equal(body.seq, 3);
          return r.status;
        }),
      );
      assert.equal(statuses.filter((x) => x === 200).length, 20);
      assert.equal(statuses.filter((x) => x === 429).length, 2);
      console.log(
        "Across both hubs during outage, 20 Ask requests accepted and 2 rate limited",
      );
      await until(() => writeBall(db, 3), "write during Redis outage");
      await until(
        () => streams.every((s) => s.length === 4),
        "database fallback",
      );
      const pending = async () =>
        (
          await db.query(
            "select seq::int from outbox where match_id='demo' and published_at is null order by seq",
          )
        ).rows;
      assert.deepEqual(await pending(), [{ seq: 4 }]);
      assert(hints.every((h) => !h.includes(4)));
      await bus.start();
      await bus.subscribed();
      await until(() => writeBall(db, 4), "write after Redis restart");
      await until(
        () =>
          hints.every((h) => h.includes(5)) &&
          streams.every((s) => s.length >= 5),
        "resubscription and delivery",
      );
      await until(async () => !(await pending()).length, "outbox drain");
      await delay(650);
      assert.deepEqual(streams[0], streams[1]);
      assert.deepEqual(
        streams[0].map((x) => x.seq),
        [1, 2, 3, 4, 5],
      );
      console.log(
        "Redis hints",
        hints,
        "Both sockets received 1..5 once, 4 during outage. Outbox drained.",
      );
    }
  } finally {
    if (publisher && publisher.exitCode === null) {
      const exit = once(publisher, "exit", {
        signal: AbortSignal.timeout(7000),
      });
      publisher.kill("SIGTERM");
      await exit;
    }
    for (const s of sockets) s.close();
    await Promise.all(
      children.map(async (c) => {
        if (!c.connected) return;
        const exit = once(c, "exit", { signal: AbortSignal.timeout(8000) });
        c.disconnect();
        await exit;
      }),
    ).finally(() => bus?.stop());
  }
}
