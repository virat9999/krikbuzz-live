ALTER TABLE commentary_jobs ADD COLUMN lease uuid;
CREATE INDEX commentary_due ON commentary_jobs(available_at,seq) WHERE attempts < 5;
CREATE TABLE commentary (
 match_id text,
 seq bigint,
 line text NOT NULL CHECK(length(line) BETWEEN 1 AND 160),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(match_id,seq),
 FOREIGN KEY(match_id,seq) REFERENCES balls
);