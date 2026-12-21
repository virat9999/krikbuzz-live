CREATE TABLE predictions (
 user_id uuid REFERENCES users,
 match_id text REFERENCES matches,
 game integer CHECK(game>0),
 innings smallint CHECK(innings IN (1,2)),
 over_no smallint CHECK(over_no BETWEEN 1 AND 20),
 bucket text NOT NULL CHECK(bucket IN ('0-5','6-10','11+')),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','locked','settled','void')),
 points smallint CHECK(points IN (0,3,10)),
 settled_seq bigint,
 PRIMARY KEY(user_id,match_id,game,innings,over_no),
 FOREIGN KEY(match_id,settled_seq) REFERENCES balls,
 CHECK ((state='settled') = (points IS NOT NULL)),
 CHECK ((state='settled') = (settled_seq IS NOT NULL))
);
CREATE INDEX picks_over ON predictions(match_id,game,innings,over_no,state);