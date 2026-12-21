CREATE TABLE innings_summaries (
 match_id text NOT NULL,
 game integer NOT NULL CHECK(game>0),
 innings smallint NOT NULL CHECK(innings IN (1,2)),
 final_seq bigint NOT NULL,
 highlights jsonb CHECK(jsonb_typeof(highlights)='array' AND jsonb_array_length(highlights)=3),
 attempts integer NOT NULL DEFAULT 0,
 available_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(match_id,game,innings),
 FOREIGN KEY(match_id,final_seq) REFERENCES balls
);
CREATE INDEX summary_queue ON innings_summaries(available_at) WHERE highlights IS NULL AND attempts<5;