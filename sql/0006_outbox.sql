CREATE INDEX unpublished_balls ON outbox(match_id,seq) WHERE published_at IS NULL;
CREATE INDEX predictions_settled ON predictions(match_id,settled_seq) WHERE settled_seq IS NOT NULL;