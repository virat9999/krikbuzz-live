import { verifyHubs } from "./processes.mjs";
import { cpSync } from "node:fs";
// Disposable PostgreSQL cluster. Never use a caller's database URL.
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { mkdtempSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import assert from "node:assert/strict";
import { postgres, simulate } from "../dist/postgres.js";
import { snapshot } from "../dist/store.js";
import { setTimeout as delay } from "node:timers/promises";
const bin = resolve(process.argv[2]);
const windows = process.platform === "win32";
const tool = (name) => join(bin, windows ? name + ".exe" : name);
let dir = mkdtempSync(resolve("dist/pg-test-"));
const secret = () => randomBytes(32).toString("hex");
const password = secret(),
  fan = secret();
const probe = createServer();
probe.listen(0, "127.0.0.1");
await once(probe, "listening");
const port = probe.address().port;
probe.close();
await once(probe, "close");
const url = (user, key) =>
  "postgresql://" + user + ":" + key + "@127.0.0.1:" + port + "/postgres";
const env = {
  ...process.env,
  MIGRATION_DATABASE_URL: url("owner", password),
  DATABASE_URL: url("runtime", fan),
};
const run = (exe, args, input) =>
  execFileSync(exe, args, {
    input,
    windowsHide: true,
    stdio: ["pipe", "inherit", "inherit"],
    env,
    timeout: 60000,
  });
const file = join(tmpdir(), secret());
writeFileSync(file, password + "\n", { flag: "wx", mode: 0o600 });
try {
  run(tool("initdb"), [
    "-D",
    dir,
    "-U",
    "owner",
    "--pwfile=" + file,
    "--auth=scram-sha-256",
    "--encoding=UTF8",
    "--locale=C",
  ]);
} finally {
  unlinkSync(file);
}
const ctl = (...args) => run(tool("pg_ctl"), ["-D", dir, "-w", ...args]);
const start = () =>
  ctl(
    "-l",
    join(dir, "server.log"),
    "-o",
    "-h 127.0.0.1 -p " + port + (windows ? "" : " -k /tmp"),
    "start",
  );
start();
try {
  for (let n = 0; n < 2; n++) run(process.execPath, ["scripts/migrate.mjs"]);
  const admin = postgres(env.MIGRATION_DATABASE_URL);
  try {
    await admin.db.query("create role runtime login password '" + fan + "'");
    await admin.db.query(
      "grant select,insert,update,delete on all tables in schema public to runtime",
    );
    await admin.db.query("revoke all on krik_migrations from runtime");
    await admin.db.query(
      "grant usage,select on all sequences in schema public to runtime",
    );
  } finally {
    await admin.db.close();
  }
  run(process.execPath, ["scripts/preflight.mjs", "postgres", "drizzle"]);
  const app = postgres(env.DATABASE_URL);
  const controller = new AbortController();
  const writer = simulate(app.pool, controller.signal);
  try {
    await Promise.race([writer, delay(1200)]);
    assert.equal((await snapshot(app.db)).seq, 1);
    await assert.rejects(
      simulate(app.pool, AbortSignal.abort()),
      /Another simulator/,
    );
    await delay(2000);
    assert.equal((await snapshot(app.db)).seq, 2);
  } finally {
    controller.abort();
    await writer;
    await app.db.close();
  }
  ctl("stop");
  const copy = mkdtempSync(resolve("dist/pg-recovery-"));
  cpSync(dir, copy, { recursive: true });
  dir = copy;
  start();
  const restored = postgres(env.DATABASE_URL);
  try {
    assert.equal((await snapshot(restored.db)).seq, 2);
    await verifyHubs(restored.db, env.DATABASE_URL, secret(), process.argv[3]);
    // Keep the writer idle so the failure under test is loss of the lock
    // session, independent of a statement already in flight.
    await restored.db.query(
      "update matches set next_due_at=now()+interval '1 minute' where id='demo'",
    );
    const before = (await snapshot(restored.db)).seq;
    const run = new AbortController();
    const result = simulate(restored.pool, run.signal).then(
      () => null,
      (error) => error,
    );
    try {
      const deadline = Date.now() + 5000;
      while (true) {
        const killed = await restored.db.query(
          "select pg_terminate_backend(pid) as closed from pg_locks where locktype='advisory' and objid=7342901 and granted and pid<>pg_backend_pid()",
        );
        if (killed.rows.length) {
          assert.deepEqual(killed.rows, [{ closed: true }]);
          break;
        }
        assert(Date.now() < deadline, "Writer did not acquire advisory lock");
        await delay(25);
      }
      const failure = await Promise.race([result, delay(5000)]);
      assert(failure instanceof Error);
      await restored.db.query(
        "update matches set next_due_at=now() where id='demo'",
      );
      await delay(500);
      assert.equal((await snapshot(restored.db)).seq, before);
      console.log("Lock session loss stopped automatic writes");
    } finally {
      run.abort();
      await result;
    }
  } finally {
    await restored.db.close();
  }
  console.log(
    "Native migration, repeat, role checks, writer exclusion and restart passed",
  );
} finally {
  ctl("stop");
}
