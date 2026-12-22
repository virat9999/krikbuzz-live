import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { WebSocket } from "ws";
import { localDatabase } from "../dist/database.js";
import { liveServer } from "../dist/live.js";
import { writeBall, page } from "../dist/store.js";
import assert from "node:assert/strict";
const rounds = Number(process.argv[2] ?? 6);
assert(Number.isInteger(rounds) && rounds >= 2 && rounds <= 256);
async function measure(clients) {
  const db = await localDatabase();
  const { server, stop, wake } = liveServer(db, false);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url =
    "ws://127.0.0.1:" + server.address().port + "/ws?matchId=demo&since=0";
  const arrivals = Array.from({ length: clients }, () => []);
  const commits = [];
  const usage = process.cpuUsage(),
    started = performance.now();
  let peakRss = 0;
  const sampler = setInterval(() => {
    peakRss = Math.max(peakRss, process.memoryUsage().rss);
  }, 250);
  let errors = 0;
  try {
    await Promise.all(
      arrivals.map(async (seen) => {
        const ws = new WebSocket(url);
        ws.on("message", (data) => {
          const time = performance.now(),
            event = JSON.parse(data.toString());
          if (event.type === "ball") seen.push({ seq: event.seq, time });
        });
        ws.on("error", () => errors++);
        await once(ws, "open", { signal: AbortSignal.timeout(10000) });
      }),
    );
    for (let i = 0; i < rounds; i++) {
      while (!(await writeBall(db, i))) await delay(20);
      commits.push(performance.now());
      wake();
      if (i + 1 < rounds) await delay(2470);
    }
    await delay(1250);
    const truth = (await page(db, 0, rounds)).map((b) => b.seq);
    assert.equal(truth.length, rounds);
    const timings = [];
    let missing = 0,
      duplicates = 0,
      unordered = 0,
      unexpected = 0;
    for (const seen of arrivals) {
      const unique = new Set();
      let last = 0;
      for (const { seq, time } of seen) {
        if (!truth.includes(seq)) {
          unexpected++;
          continue;
        }
        if (unique.has(seq)) {
          duplicates++;
          continue;
        }
        if (seq < last) unordered++;
        last = seq;
        unique.add(seq);
        timings.push(time - commits[seq - 1]);
      }
      missing += truth.length - unique.size;
    }
    timings.sort((a, b) => a - b);
    const pct = (q) =>
      Number(timings[Math.ceil(q * timings.length) - 1]?.toFixed(2));
    const late = timings.filter((n) => n > 1000).length;
    const maxInterval = Math.max(
      ...commits.slice(1).map((n, i) => n - commits[i]),
    );
    const cpu = process.cpuUsage(usage);
    console.log(
      JSON.stringify({
        clients,
        rounds,
        samples: timings.length,
        meanMs: Number(
          (timings.reduce((a, b) => a + b, 0) / timings.length).toFixed(2),
        ),
        cpuCores: Number(
          (
            (cpu.user + cpu.system) /
            1000 /
            (performance.now() - started)
          ).toFixed(3),
        ),
        peakRssMiB: Math.round(peakRss / 1048576),
        missing,
        duplicates,
        unordered,
        unexpected,
        errors,
        late,
        p50: pct(0.5),
        p95: pct(0.95),
        p99: pct(0.99),
        max: pct(1),
        maxInterval: Number(maxInterval.toFixed(2)),
      }),
    );
    if (
      missing + duplicates + unordered + unexpected + errors + late > 0 ||
      maxInterval > 3000
    )
      process.exitCode = 1;
  } finally {
    clearInterval(sampler);
    stop();
    await db.close();
  }
}
for (const clients of [10, 50, 100]) await measure(clients);
