import { predict, leaderboard } from "./predictions.js";
import { form } from "./form.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { WebSocket } from "ws";
import { localDatabase } from "./database.js";
import { writeBall } from "./store.js";
import { liveServer } from "./live.js";
import { relayOnce, channel } from "./relay.js";
test("two hubs on embedded DB, fixture wakeup and lost notification", async (t) => {
  const db = await localDatabase();
  const hubs = [liveServer(db, false), liveServer(db, false)];
  t.after(async () => {
    for (const hub of hubs) hub.stop();
    await db.close();
  });
  const sockets = await Promise.all(
    hubs.map(async ({ server }) => {
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const a = server.address();
      assert(a && typeof a === "object");
      const ws = new WebSocket(
        "ws://127.0.0.1:" + a.port + "/ws?matchId=demo&since=0",
      );
      await once(ws, "open");
      return ws;
    }),
  );
  function receive() {
    return Promise.all(
      sockets.map(async (ws) =>
        JSON.parse(
          String(
            (
              await once(ws, "message", { signal: AbortSignal.timeout(4000) })
            )[0],
          ),
        ),
      ),
    );
  }
  const first = receive();
  const a = await writeBall(db, 0);
  await assert.rejects(
    relayOnce(db, async () => {
      throw Error("simulated outage");
    }),
  );
  assert.deepEqual(await first, [a, a]);
  await db.exec("update matches set next_due_at=now()");
  const second = receive();
  const b = await writeBall(db, 1);
  const notifications: string[] = [];
  const publish = async (key: string, seq: string) => {
    assert.equal(key, channel);
    notifications.push(seq);
    for (const hub of hubs) hub.wake();
  };
  assert(await relayOnce(db, publish));
  assert(await relayOnce(db, publish));
  assert(!(await relayOnce(db, publish)));
  assert.deepEqual(notifications, ["1", "2"]);
  assert.deepEqual(await second, [b, b]);
});

test(
  "settled rankings reach both hubs once and preserve tied ranks",
  { timeout: 20000 },
  async (t) => {
    const db = await localDatabase();
    const hubs = [liveServer(db, false), liveServer(db, false)];
    t.after(async () => {
      for (const h of hubs) h.stop();
      await db.close();
    });
    const ids = [];
    for (const [name, bucket] of [
      ["A", "0-5"],
      ["B", "0-5"],
      ["C", "11+"],
    ] as const) {
      const user = (
        await db.query<{ id: string }>(
          "insert into users(email,display_name,password_hash) values($1,$2,'$argon2id$fixture') returning id",
          [name.toLowerCase() + "@example.org", name],
        )
      ).rows[0]!.id;
      ids.push(user);
      assert.equal(
        await predict(db, user, { over: 1, innings: 1, bucket }),
        201,
      );
    }
    const streams = await Promise.all(
      hubs.map(async (h) => {
        h.server.listen(0, "127.0.0.1");
        await once(h.server, "listening");
        const a = h.server.address();
        assert(a && typeof a === "object");
        const ws = new WebSocket(
          "ws://127.0.0.1:" + a.port + "/ws?matchId=demo&since=0",
        );
        const ranks: unknown[] = [];
        const balls: number[] = [];
        ws.on("message", (data) => {
          const e = JSON.parse(data.toString());
          if (e.type === "leaderboard") ranks.push(e.leaderboard);
          if (e.type === "ball") balls.push(e.seq);
        });
        await once(ws, "open");
        return { ranks, balls };
      }),
    );
    async function over(start: number) {
      for (let i = start; i < start + 6; i++) {
        await db.exec("update matches set seed=42,next_due_at=now()");
        assert.equal((await writeBall(db, i))?.value, 0);
      }
      for (const h of hubs) h.wake();
    }
    async function verify(end: number, n: number) {
      const until = Date.now() + 4000;
      while (
        streams.some((s) => s.ranks.length < n || s.balls.length < end) &&
        Date.now() < until
      )
        await new Promise((ok) => setTimeout(ok, 30));
      const truth = await leaderboard(db);
      for (const s of streams) {
        assert.equal(s.ranks.length, n);
        assert.deepEqual(s.ranks.at(-1), truth);
        assert.deepEqual(
          s.balls,
          Array.from({ length: end }, (_, i) => i + 1),
        );
      }
      return truth.map((r) => r.rank);
    }
    await over(0);
    assert.deepEqual(await verify(6, 1), [1, 1, 3]);
    for (const [i, id] of ids.entries())
      assert.equal(
        await predict(db, id, {
          innings: 1,
          over: 2,
          bucket: i === 0 ? "0-5" : "11+",
        }),
        201,
      );
    await over(6);
    assert.deepEqual(await verify(12, 2), [1, 2, 3]);
    assert.equal((await form(db, ids[1]!)).change, -1);
  },
);
