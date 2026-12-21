import { postgres } from "../dist/postgres.js";
import { migrationPlan } from "../dist/migrations.js";

const url = process.env.MIGRATION_DATABASE_URL;
if (!url)
  throw Error("Set MIGRATION_DATABASE_URL for an isolated target database");
const { drizzle } = await import("drizzle-orm/node-postgres");
const { sql } = await import("drizzle-orm");
const { pool } = postgres(url);
try {
  const db = drizzle(pool);
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(7342902)`);
    await tx.execute(
      sql`create table if not exists krik_migrations(version text primary key, checksum text not null, applied_at timestamptz not null default now())`,
    );
    const applied = await tx.execute(
      sql`select version,checksum from krik_migrations order by version`,
    );
    for (const { version, text, hash } of migrationPlan(applied.rows)) {
      // Only the ordered repository SQL files reach sql.raw.
      await tx.execute(sql.raw(text));
      await tx.execute(
        sql`insert into krik_migrations(version,checksum) values (${version},${hash})`,
      );
    }
  });
  console.log("Migration transaction committed");
} catch {
  console.error(
    "Migration failed. Check permissions, schema and migration checksums.",
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
