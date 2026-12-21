import { writeBall } from "./store.js";
import { liveServer } from "./live.js";
import { WebSocket } from "ws";
import { once } from "node:events";
import { test } from "node:test";
import assert from "node:assert/strict";
import { localDatabase } from "./database.js";
import { chat } from "./chat.js";
test("test classifier only: fail closed and share rolling budget", async (t) => {
  const db = await localDatabase();
  const { server, stop } = liveServer(db, false);
  t.after(async () => {
    stop();
    await db.close();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const a = server.address();
  assert(a && typeof a === "object");
  const host = "127.0.0.1:" + a.port;
  const ws = new WebSocket("ws://" + host + "/ws?matchId=demo&since=0");
  await once(ws, "open");
  const received = once(ws, "message", { signal: AbortSignal.timeout(5000) });
  const id = (
    await db.query<{ id: string }>(
      "insert into users(email,display_name,password_hash) values('a@example.org','A','$argon2id$fixture') returning id",
    )
  ).rows[0]!.id;
  const ok = async () => "approve" as const;
  assert.equal(await chat(db, id, { text: "Great over" }), 503);
  assert.equal(await chat(db, id, { text: "i\u200bdiot" }, ok), 422);
  assert.equal(await chat(db, id, { text: "spam" }, async () => "reject"), 422);
  const send = () => chat(db, id, { text: "That was a killer yorker!" }, ok);
  const batch = await Promise.all([send(), send(), send()]);
  const wire = JSON.parse(String((await received)[0]));
  assert.equal(wire.type, "chat");
  assert.equal(wire.message.text, "That was a killer yorker!");
  const history = await (
    await fetch("http://" + host + "/api/matches/demo/chat")
  ).json();
  assert.deepEqual(history.messages, [wire.message]);
  assert(batch.includes(422) && batch.includes(429));
  assert.equal((await db.query("select * from chat_messages")).rows.length, 1);
  await db.exec(
    "update chat_attempts set attempted_at=now()-interval '11 seconds'",
  );
  assert.equal(
    await chat(db, id, { text: "retry" }, async () => {
      throw Error("offline");
    }),
    503,
  );

  assert.equal(await chat(db, id, { text: "unknown", seq: 99 }, ok), 422);
  assert.equal(
    await chat(db, id, { text: "missing", replyId: "999" }, ok),
    422,
  );
  await writeBall(db, 0);
  const reply = {
    text: "Applause",
    reaction: "Applause",
    seq: 1,
    replyId: wire.message.id,
  };
  assert.equal(await chat(db, id, reply, async () => "reject"), 422);
  const approved = await chat(db, id, reply, ok);
  assert.equal(typeof approved, "object");
  const updated = await (
    await fetch("http://" + host + "/api/matches/demo/chat")
  ).json();
  assert.equal(updated.messages.length, 2);
  assert.equal(updated.messages[1].reply_id, wire.message.id);
  assert.equal(updated.messages[1].seq, 1);
  const url = "http://" + host + "/api/matches/demo/chat?before=";
  for (const bad of ["0", "-1", "1&before=2", "9223372036854775808", "x"])
    assert.equal((await fetch(url + bad)).status, 422);
  assert.deepEqual(
    (await (await fetch(url + updated.messages[1].id)).json()).messages,
    [wire.message],
  );
  assert.deepEqual(
    (await (await fetch(url + wire.message.id)).json()).messages,
    [],
  );
});
