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

/**
 * Persistent cross-instance daily AI request counter stored in existing request_budgets table.
 * Uses America/Los_Angeles day boundary to match Gemini API midnight PT quota resets.
 */
export function pacificDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export async function consumeDailyQuota(
  db: Database,
  provider: string,
  limit: number,
  now = new Date(),
): Promise<boolean> {
  const subject = `ai-rpd:${provider}:${pacificDay(now)}`;
  return db.transaction(async (tx) => {
    await tx.query(
      "delete from request_budgets where subject in (select subject from request_budgets where expires_at<=clock_timestamp() order by expires_at limit 16 for update skip locked)",
    );
    await tx.query(
      "insert into request_budgets(subject,expires_at) values($1,clock_timestamp()+interval '36 hours') on conflict do nothing",
      [subject],
    );
    await tx.query(
      "select subject from request_budgets where subject=$1 for update",
      [subject],
    );
    const result = await tx.query(
      `update request_budgets
       set hits=array_append(hits,statement_timestamp()),
           expires_at=statement_timestamp()+interval '36 hours'
       where subject=$1 and cardinality(hits)<$2
       returning subject`,
      [subject, Math.max(0, Math.floor(limit))],
    );
    return result.rows.length === 1;
  });
}

/**
 * Persistent cross-instance 1-minute sliding-window AI RPM counter stored in request_budgets.
 */
export async function consumeMinuteQuota(
  db: Database,
  bucket: string,
  limit: number,
): Promise<boolean> {
  const subject = `ai-rpm:${bucket}`;
  return db.transaction(async (tx) => {
    await tx.query(
      "insert into request_budgets(subject,expires_at) values($1,clock_timestamp()+interval '2 minutes') on conflict do nothing",
      [subject],
    );
    await tx.query(
      "select subject from request_budgets where subject=$1 for update",
      [subject],
    );
    const result = await tx.query(
      `with recent as (
        select array(select stamp from unnest(hits) as stamp where stamp>statement_timestamp()-interval '1 minute') as kept
        from request_budgets where subject=$1
      )
      update request_budgets
      set hits=array_append(recent.kept,statement_timestamp()),
          expires_at=statement_timestamp()+interval '2 minutes'
      from recent
      where subject=$1 and cardinality(recent.kept)<$2
      returning subject`,
      [subject, Math.max(0, Math.floor(limit))],
    );
    return result.rows.length === 1;
  });
}
