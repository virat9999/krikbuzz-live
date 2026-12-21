import { PGlite } from "@electric-sql/pglite";
import { migrationPlan } from "./migrations.js";
export async function localDatabase(path?: string) {
  const db = new PGlite(path);
  try {
    await db.transaction(async (tx) => {
      await tx.exec(
        "create table if not exists local_versions(version text primary key)",
      );
      const journal = await tx.query<{ version: string }>(
        "select version from local_versions order by version",
      );
      const files = migrationPlan([]);
      for (const [index, row] of journal.rows.entries()) {
        if (row.version !== files[index]?.version)
          throw Error("Incompatible local migration history");
      }
      // Older local databases recorded names only. Baseline those once on upgrade.
      const legacy = await tx.query(
        "select 1 from information_schema.columns where table_schema='public' and table_name='local_versions' and column_name='checksum'",
      );
      if (!legacy.rows.length) {
        await tx.exec("alter table local_versions add column checksum text");
        for (const file of files.slice(0, journal.rows.length))
          await tx.query(
            "update local_versions set checksum=$1 where version=$2",
            [file.hash, file.version],
          );
        await tx.exec(
          "alter table local_versions alter column checksum set not null",
        );
      }
      const applied = await tx.query(
        "select version,checksum from local_versions order by version",
      );
      for (const { version, text, hash } of migrationPlan(applied.rows)) {
        await tx.exec(text);
        await tx.query(
          "insert into local_versions(version,checksum) values($1,$2)",
          [version, hash],
        );
      }
    });
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}
