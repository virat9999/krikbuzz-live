ALTER TABLE push_deliveries
 ADD COLUMN attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 2),
 ADD COLUMN retry_after timestamptz;
