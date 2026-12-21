import { z } from "zod";
import type { Database, Queryable } from "./db.js";
import { ended, next, scoreSchema, innings, type Score } from "./cricket.js";
const buckets = ["0-5", "6-10", "11+"] as const;
const bucket = z.enum(buckets);
const pick = z.strictObject({
  innings: z.literal([1, 2]),
  over: z.int().min(1).max(20),
  game: z.int().positive().optional(),
  bucket,
});
export function award(choice: z.infer<typeof bucket>, runs: number) {
  const distance = Math.abs(
    buckets.indexOf(choice) - (runs <= 5 ? 0 : runs <= 10 ? 1 : 2),
  );
  return distance === 0 ? 10 : distance === 1 ? 3 : 0;
}
export async function predict(db: Database, user: string, body: unknown) {
  const parsed = pick.safeParse(body);
  if (!parsed.success) return 422;
  const p = parsed.data;
  return db.transaction(async (tx) => {
    const row = (
      await tx.query<{ snapshot: unknown; empty: boolean }>(
        "select snapshot,last_seq=0 as empty from matches where id='demo' for update",
      )
    ).rows[0]!;
    const s = row.empty ? innings() : next(scoreSchema.parse(row.snapshot));
    const open = Math.floor(s.legal / 6) + (s.ordinal ? 2 : 1);
    if (
      (p.game !== undefined && p.game !== s.game) ||
      p.innings !== s.innings ||
      p.over !== open
    )
      return 409;
    const r = await tx.query(
      "insert into predictions(user_id,match_id,game,innings,over_no,bucket) values($1,'demo',$2,$3,$4,$5) on conflict do nothing returning user_id",
      [user, s.game, p.innings, p.over, p.bucket],
    );
    return r.rows.length ? 201 : 409;
  });
}
export async function settle(
  tx: Queryable,
  s: Score,
  over: number,
  total: number | null,
  seq: number,
) {
  const args = [s.game, s.innings, over];
  const scope = "match_id='demo' and game=$1 and innings=$2 and over_no=$3";
  await tx.query(
    "update predictions set state='locked' where " +
      scope +
      " and state='pending'",
    args,
  );
  if (total !== null) {
    for (const b of buckets)
      await tx.query(
        "update predictions set state='settled',points=$4,settled_seq=$5 where " +
          scope +
          " and state='locked' and bucket=$6",
        [...args, award(b, total), seq, b],
      );
  }
  if (ended(s))
    await tx.query(
      "update predictions set state='void' where match_id='demo' and game=$1 and innings=$2 and state in ('pending','locked')",
      [s.game, s.innings],
    );
}
export async function leaderboard(db: Database) {
  return (
    await db.query(`select u.display_name as name,sum(p.points)::int as points,
(rank() over(order by sum(p.points) desc))::int as rank
from predictions p join users u on p.user_id=u.id join matches m on m.id=p.match_id
where m.id='demo' and p.game=m.current_cycle and p.state='settled'
group by u.id order by points desc,u.id`)
  ).rows;
}
