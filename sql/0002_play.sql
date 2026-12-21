ALTER TABLE matches ADD COLUMN seed bigint NOT NULL DEFAULT 42 CHECK(seed BETWEEN 0 AND 4294967295);
CREATE TABLE balls (
 match_id text REFERENCES matches(id),
 seq bigint CHECK(seq BETWEEN 1 AND 9007199254740991),
 game integer NOT NULL CHECK(game>0),
 innings smallint NOT NULL CHECK(innings IN (1,2)),
 payload jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(match_id,seq)
);
CREATE INDEX balls_game ON balls(match_id,game,innings,seq);
CREATE TABLE outbox (
 match_id text, seq bigint, published_at timestamptz,
 PRIMARY KEY(match_id,seq), FOREIGN KEY(match_id,seq) REFERENCES balls
);
CREATE TABLE commentary_jobs (
 match_id text, seq bigint, attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
 available_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(match_id,seq), FOREIGN KEY(match_id,seq) REFERENCES balls
);