import pg from "pg";
import type { Database, Queryable } from "./db.js";
import { snapshot, writeBall } from "./store.js";
import { setTimeout as delay } from "node:timers/promises";
export function config(connectionString: string) {
  const url = new URL(connectionString);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname ||
    url.search ||
    url.hash
  )
    throw Error("Expected PostgreSQL URL without query options");
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  return {
    connectionString,
    ssl: local ? false : { rejectUnauthorized: true },
    connectionTimeoutMillis: 4000,
    statement_timeout: 10000,
    idle_in_transaction_session_timeout: 15000,
    max: 12,
  };
}
function queries(client: pg.PoolClient | pg.Pool): Queryable {
  return {
    async query<T extends Record<string, unknown>>(
      sql: string,
      params?: unknown[],
    ) {
      const result = await client.query<T>(sql, params);
      return { rows: result.rows };
    },
  };
}
export async function transact<T>(
  tx: Queryable,
  work: (tx: Queryable) => Promise<T>,
) {
  await tx.query("BEGIN");
  try {
    const value = await work(tx);
    await tx.query("COMMIT");
    return value;
  } catch (error) {
    await tx.query("ROLLBACK");
    throw error;
  }
}
export function postgres(url: string) {
  const pool = new pg.Pool(config(url));
  pool.on("error", () => console.error("Idle database connection lost"));
  const db: Database & { close: () => Promise<void> } = {
    ...queries(pool),
    async transaction(work) {
      const client = await pool.connect();
      let discard = false;
      try {
        return await transact(queries(client), work);
      } catch (error) {
        discard = true;
        throw error;
      } finally {
        client.release(discard);
      }
    },
    close: () => pool.end(),
  };
  return { pool, db };
}
// Hold the lock and perform every automatic write on the same session.
export async function simulate(pool: pg.Pool, signal: AbortSignal) {
  const client = await pool.connect();
  const tx = queries(client);
  let lost = false;
  client.on("error", () => {
    lost = true;
  });
  try {
    const locked = await tx.query(
      "select pg_try_advisory_lock(7342901) as acquired",
    );
    if (locked.rows[0]?.acquired !== true)
      throw Error("Another simulator holds the lock");
    const writer = {
      ...tx,
      transaction: <T>(work: (q: Queryable) => Promise<T>) =>
        transact(tx, work),
    };
    while (!signal.aborted && !lost) {
      const current = await snapshot(writer);
      if (!lost && !signal.aborted) await writeBall(writer, current.seq);
      await delay(100);
    }
    if (lost) throw Error("Simulator lock lost");
  } finally {
    client.release(true);
  }
}
