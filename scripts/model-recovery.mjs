// Optional single-host lab. Only stop processes started by this script.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { localDatabase } from "../dist/database.js";
import { configuredModel } from "../dist/model.js";
import { processOne } from "../dist/commentary.js";
import { writeBall } from "../dist/store.js";
const generate = configuredModel();
assert(
  generate && process.env.OLLAMA_NO_CLOUD === "1" && process.argv[2],
  "Explicit local model, offline mode and executable required",
);
const db = await localDatabase();
const url = "http://127.0.0.1:11434";
let child;
async function start() {
  const probe = createServer();
  probe.listen(11434, "127.0.0.1");
  await once(probe, "listening");
  const closed = once(probe, "close");
  probe.close();
  await closed;
  child = spawn(process.argv[2], ["serve"], {
    windowsHide: true,
    stdio: "ignore",
    env: { ...process.env, OLLAMA_HOST: "127.0.0.1:11434" },
  });
  await once(child, "spawn");
  const deadline = AbortSignal.timeout(30000);
  while (true) {
    deadline.throwIfAborted();
    assert.equal(child.exitCode, null);
    const res = await fetch(url + "/api/version", { signal: deadline }).catch(
      () => null,
    );
    if (res?.ok) {
      await res.json();
      break;
    }
    await delay(250);
  }
  const warm = await fetch(url + "/api/generate", {
    method: "POST",
    body: JSON.stringify({ model: process.env.OLLAMA_MODEL, stream: false }),
    signal: deadline,
  });
  assert(warm.ok);
  assert.equal((await warm.json()).done, true);
}
async function stop() {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null)
    return;
  const exit = once(child, "exit", { signal: AbortSignal.timeout(15000) });
  child.kill("SIGTERM");
  await exit;
}
try {
  await start();
  assert(await writeBall(db, 0));
  assert.equal(await processOne(db, generate), "stored");
  await stop();
  await assert.rejects(
    fetch(url + "/api/version", { signal: AbortSignal.timeout(1500) }),
  );
  await db.exec("update matches set next_due_at=now()");
  assert(await writeBall(db, 1));
  assert.equal(await processOne(db, generate), "rejected");
  assert.equal(await processOne(db, generate), "idle");
  console.log("Service offline, delivery 2 committed and deferred");
  await start();
  await delay(2100);
  assert.equal(await processOne(db, generate), "stored");
  assert.equal(await processOne(db, generate), "idle");
  assert.deepEqual(
    (await db.query("select seq::int as seq from commentary order by seq"))
      .rows,
    [{ seq: 1 }, { seq: 2 }],
  );
  console.log("Both lines stored once after restart");
} finally {
  await stop();
  await db.close();
}
