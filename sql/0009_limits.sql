CREATE TABLE request_budgets (
 subject text PRIMARY KEY,
 hits timestamptz[] NOT NULL DEFAULT '{}',
 expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '1 minute'
);
CREATE INDEX request_expiry ON request_budgets(expires_at);