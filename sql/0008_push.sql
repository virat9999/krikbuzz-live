CREATE TABLE push_subscriptions(
 id text PRIMARY KEY,
 owner uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 sealed text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX push_owner ON push_subscriptions(owner);
CREATE TABLE push_deliveries(
 subscription text REFERENCES push_subscriptions(id) ON DELETE CASCADE,
 match_id text,
 seq bigint,
 expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '1 minute',
 claimed_at timestamptz,
 status text CHECK(status IN ('sent','failed')),
 FOREIGN KEY(match_id,seq) REFERENCES balls,
 PRIMARY KEY(subscription,match_id,seq)
);
CREATE INDEX push_pending ON push_deliveries(expires_at) WHERE claimed_at IS NULL;
CREATE INDEX wicket_times ON balls(created_at) WHERE payload->>'value'='wicket';