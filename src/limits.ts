import { createHmac } from "node:crypto";
import type { Database } from "./db.js";
export function limiter(db: Database, key: Buffer) {
  return async (subject: string, limit: number) => {
    const digest = createHmac("sha256", key)
      .update("limit:" + subject)
      .digest("hex");
    return db.transaction(async (tx) => {
      await tx.query(
        "delete from request_budgets where subject in (select subject from request_budgets where expires_at<=clock_timestamp() order by expires_at limit 32 for update skip locked)",
      );
      await tx.query(
        "insert into request_budgets(subject) values($1) on conflict do nothing",
        [digest],
      );
      await tx.query(
        "select subject from request_budgets where subject=$1 for update",
        [digest],
      );
      const result = await tx.query(
        `with recent as (
select array(select stamp from unnest(hits) as stamp where stamp>statement_timestamp()-interval '1 minute') as kept
from request_budgets where subject=$1)
update request_budgets set hits=array_append(recent.kept,statement_timestamp()),expires_at=statement_timestamp()+interval '1 minute'
from recent where subject=$1 and cardinality(recent.kept)<$2 returning subject`,
        [digest, limit],
      );
      return result.rows.length === 1;
    });
  };
}
