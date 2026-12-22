import * as webpush from "web-push";
import { setTimeout as delay } from "node:timers/promises";
import { postgres } from "../dist/postgres.js";
import { pushConfig, sendOne } from "../dist/push.js";
const config = pushConfig();
if (
  !config ||
  !process.env.DATABASE_URL ||
  !process.env.VAPID_PRIVATE_KEY ||
  !process.env.VAPID_CONTACT
)
  throw Error("Wicket delivery not configured");
webpush.setVapidDetails(
  process.env.VAPID_CONTACT,
  config.publicKey,
  process.env.VAPID_PRIVATE_KEY,
);
const { db } = postgres(process.env.DATABASE_URL);
let running = true;
process.once("SIGINT", () => (running = false));
process.once("SIGTERM", () => (running = false));
try {
  while (running) {
    const sent = await sendOne(db, config.key, async (sub, payload) => {
      await webpush.sendNotification(sub, payload, { TTL: 60, timeout: 5000 });
    });
    if (!sent) await delay(750);
  }
} finally {
  await db.close();
}
