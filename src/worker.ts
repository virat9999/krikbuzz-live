import { work } from "./commentary.js";
import { configuredModel } from "./model.js";
import { postgres } from "./postgres.js";
const generate = configuredModel();
if (!generate || !process.env.DATABASE_URL)
  throw Error("Configure local AI and DATABASE_URL first");
const db = postgres(process.env.DATABASE_URL).db;
const controller = new AbortController();
process.once("SIGTERM", () => controller.abort());
process.once("SIGINT", () => controller.abort());
try {
  await work(db, generate, controller.signal);
} catch {
  console.error("Commentary worker stopped");
  process.exitCode = 1;
} finally {
  await db.close();
}
