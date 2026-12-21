import { postgres, simulate } from "./postgres.js";
const url = process.env.DATABASE_URL;
if (!url) throw Error("DATABASE_URL required");
const { pool } = postgres(url);
const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());
try {
  await simulate(pool, controller.signal);
} catch {
  console.error(
    "Simulator stopped. Check database connection, schema and ownership.",
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
