import { createClient } from "redis";
import { postgres } from "../dist/postgres.js";
import { channel, relay } from "../dist/relay.js";
export function client(probe = false) {
  const url = new URL(process.env.REDIS_URL);
  if (
    url.protocol !== "rediss:" &&
    !(
      url.protocol === "redis:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
  )
    throw Error("Remote Redis requires TLS");
  const c = createClient({
    url: url.href,
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 3000,
      reconnectStrategy: probe
        ? false
        : (attempt) => Math.min(5000, 250 * (attempt + 1)),
    },
  });
  c.on("error", () => console.warn("Redis unavailable"));
  return c;
}
export function subscribe(wake) {
  const c = client();
  void c
    .connect()
    .then(() =>
      c.subscribe(channel, (message) => {
        if (/^[1-9]\d{0,15}$/.test(message)) wake(Number(message));
      }),
    )
    .catch(() => console.warn("Using database reconciliation"));
  return () => {
    if (c.isOpen) c.destroy();
  };
}
export async function publishLoop() {
  if (!process.env.DATABASE_URL) throw Error("Missing DATABASE_URL");
  const c = client();
  const { db } = postgres(process.env.DATABASE_URL);
  const controller = new AbortController();
  function stop() {
    controller.abort();
    if (c.isOpen) c.destroy();
  }
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  try {
    await c.connect();
    await relay(
      db,
      async (key, message) => {
        let timer;
        try {
          return await Promise.race([
            c.publish(key, message),
            new Promise((_, reject) => {
              timer = setTimeout(() => reject(Error("Publish timeout")), 2500);
            }),
          ]);
        } finally {
          clearTimeout(timer);
        }
      },
      controller.signal,
    );
  } finally {
    stop();
    await db.close();
  }
}
