ALTER TABLE users ADD COLUMN google_subject text UNIQUE;
ALTER TABLE users ADD COLUMN verified_at timestamptz;
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD CONSTRAINT login_method CHECK (password_hash IS NOT NULL OR google_subject IS NOT NULL);
CREATE TABLE browser_sessions (
 digest text PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 version integer NOT NULL,
 expires timestamptz NOT NULL
);
CREATE INDEX sessions_expiry ON browser_sessions(expires);
CREATE TABLE identity_actions (
 digest text PRIMARY KEY,
 purpose text NOT NULL CHECK (purpose IN ('google','reset','verify')),
 user_id uuid REFERENCES users(id) ON DELETE CASCADE,
 version integer,
 expires timestamptz NOT NULL
);
CREATE INDEX actions_expiry ON identity_actions(expires);
