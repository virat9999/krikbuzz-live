import type { Database } from "./db.js";
import { z } from "zod";
const record = z.object({
  innings: z.int(),
  over: z.int(),
  bucket: z.enum(["0-5", "6-10", "11+"]),
  state: z.enum(["pending", "locked", "settled", "void"]),
  points: z.int().nullable(),
});
export async function form(db: Database, user: string) {
  return db.transaction(async (tx) => {
    // Pin all statistics to the same market boundary.
    const current = await tx.query<{ game: number }>(
      "select current_cycle as game from matches where id='demo' for share",
    );
    const game = current.rows[0]!.game;
    const data = await tx.query(
      `select innings,over_no as "over",bucket,state,points from predictions where match_id='demo' and user_id=$1 and game=$2 order by innings desc, over_no desc`,
      [user, game],
    );
    const picks = z.array(record).parse(data.rows);
    const settled = picks.filter((p) => p.state === "settled");
    const wins = settled.filter((p) => p.points === 10).length;
    const miss = settled.findIndex((p) => p.points !== 10);
    const ranks = await tx.query<{ rank: number; previous: number | null }>(
      `with all_picks as (
select user_id,points,settled_seq,max(settled_seq) over() as last from predictions where match_id='demo' and game=$2 and state='settled'
),scores as (select user_id,sum(points) as points,sum(points) filter(where settled_seq<last) as prior from all_picks group by user_id),
ranked as (select user_id,rank() over(order by points desc)::int as rank,case when prior is not null then rank() over(order by prior desc nulls last)::int end as previous from scores)
select rank,previous from ranked where user_id=$1`,
      [user, game],
    );
    const standing = ranks.rows[0];
    const community = await tx.query(
      `with latest as (select innings,over_no from predictions where match_id='demo' and game=$1 and state in ('locked','settled') order by innings desc,over_no desc limit 1)
select innings,over_no as "over",bucket,count(*)::int as votes from predictions join latest using(innings,over_no)
where match_id='demo' and game=$1 and state in ('locked','settled') group by innings,over_no,bucket order by bucket`,
      [game],
    );
    return {
      game,
      rank: standing?.rank ?? null,
      change: standing?.previous ? standing.previous - standing.rank : null,
      accuracy: settled.length
        ? Math.round((100 * wins) / settled.length)
        : null,
      streak: miss < 0 ? settled.length : miss,
      results: settled.slice(0, 5),
      open: picks.filter((p) => p.state === "locked" || p.state === "pending"),
      community: community.rows,
    };
  });
}
