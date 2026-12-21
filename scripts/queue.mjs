import { postgres } from "../dist/postgres.js";
import { queueReport } from "../dist/queue.js";
if (!process.env.DATABASE_URL)
  throw Error("Set DATABASE_URL for queue inspection");
const { db } = postgres(process.env.DATABASE_URL);
try {
  console.log(JSON.stringify(await queueReport(db)));
} catch {
  console.error("Could not inspect commentary queue");
  process.exitCode = 1;
} finally {
  await db.close();
}
