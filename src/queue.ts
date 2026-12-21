import { z } from "zod";
import type { Queryable } from "./db.js";
const count = z.int().nonnegative();
const report = z.object({
  waiting: count,
  active: count,
  exhausted: count,
  first_exhausted: z.int().positive().nullable(),
  oldest_seconds: z.number().nullable(),
  samples: count,
  p95_ms: z.number().nullable(),
  max_ms: z.number().nullable(),
});
// Use one database snapshot and one clock for queue depth and recent end-to-end delay.
export async function queueReport(db: Queryable) {
  const result = await db.query(`with jobs as (
 select j.seq,j.attempts,b.created_at,
 j.lease is not null and j.available_at>statement_timestamp() as busy
 from commentary_jobs j join balls b using(match_id,seq) where j.match_id='demo'
 ), backlog as (
 select (count(*) filter(where not busy and attempts<5))::float8 waiting,
 (count(*) filter(where busy))::float8 active,
 (count(*) filter(where not busy and attempts>=5))::float8 exhausted,
 (min(seq) filter(where not busy and attempts>=5))::float8 first_exhausted,
 extract(epoch from statement_timestamp()-min(created_at))::float8 oldest_seconds from jobs
 ), recent as (
 select extract(epoch from c.created_at-b.created_at)::float8*1000 ms
 from commentary c join balls b using(match_id,seq)
 where c.match_id='demo' order by c.seq desc limit 500
 ), timing as (
 select count(*)::float8 samples,percentile_cont(0.95) within group(order by ms) p95_ms,max(ms) max_ms from recent
 )
 select * from backlog cross join timing`);
  return report.parse(result.rows[0]);
}
