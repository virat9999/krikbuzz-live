import { configuredModel } from "./model.js";
import { work } from "./commentary.js";
import { mkdirSync } from "node:fs";
mkdirSync(".local", { recursive: true });
import { localDatabase } from "./database.js";
import { liveServer } from "./live.js";
import { postgres } from "./postgres.js";
import { snapshot } from "./store.js";
const url = process.env.DATABASE_URL;
if (process.env.NODE_ENV === "production" && !url)
  throw Error("Production requires DATABASE_URL");
const db = url ? postgres(url).db : await localDatabase(".local/demo");
try {
  await snapshot(db);
} catch {
  await db.close();
  throw Error("Database unavailable or missing demo schema");
}
const { server, stop, wake } = liveServer(db, !url);
if (process.env.REDIS_URL) {
  const modulePath = "../scripts/redis.mjs";
  try {
    const { subscribe } = await import(modulePath);
    server.once("close", subscribe(wake));
  } catch {
    console.warn("Redis adapter unavailable. Using committed database rows.");
  }
}
const controller = new AbortController();
const generate = configuredModel();
const worker =
  generate && !url
    ? work(db, generate, controller.signal).catch(() =>
        console.error("Local commentary stopped"),
      )
    : Promise.resolve();
server.once("close", () => {
  controller.abort();
  void worker.then(() => db.close());
});
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error("Invalid PORT");
server.listen(port, "127.0.0.1");
