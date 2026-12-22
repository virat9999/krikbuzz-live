import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "redis";
import { channel } from "../dist/relay.js";

export async function until(check, description) {
  const end = Date.now() + 15000;
  while (!(await check())) {
    if (Date.now() > end) throw Error("Timed out waiting for " + description);
    await delay(50);
  }
}

// Use a fresh password and no persistence. Only stop the child we started.
export async function testRedis(binary) {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = probe.address().port;
  probe.close();
  await once(probe, "close");
  const key = randomBytes(32).toString("hex");
  const url = "redis://:" + key + "@127.0.0.1:" + port;
  let child;
  async function start() {
    child = spawn(binary, ["-"], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "inherit"],
    });
    child.stdin.end(
      [
        "bind 127.0.0.1",
        "port " + port,
        "requirepass " + key,
        'save ""',
        "appendonly no",
        "daemonize no",
        "",
      ].join("\n"),
    );
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    await until(() => {
      if (child.exitCode !== null) throw Error("Redis exited during startup");
      return output.includes("Ready to accept connections");
    }, "Redis startup");
  }
  async function stop() {
    if (!child || child.exitCode !== null) return;
    const exit = once(child, "exit", { signal: AbortSignal.timeout(6000) });
    child.kill("SIGTERM");
    await exit;
  }
  async function subscribed() {
    const client = createClient({ url, socket: { reconnectStrategy: false } });
    try {
      await client.connect();
      await until(
        async () => (await client.pubSubNumSub(channel))[channel] === 2,
        "two Redis subscribers",
      );
    } finally {
      if (client.isOpen) client.destroy();
    }
  }
  return { start, stop, url, subscribed };
}
