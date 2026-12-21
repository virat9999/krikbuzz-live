CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL CHECK (email = lower(trim(email)) AND length(email) BETWEEN 3 AND 254),
  display_name text NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 48),
  password_hash text NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
  role text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin')),
  token_version integer NOT NULL DEFAULT 0 CHECK (token_version >= 0)
);

CREATE TABLE matches (
  id text PRIMARY KEY,
  last_seq bigint NOT NULL DEFAULT 0 CHECK (last_seq BETWEEN 0 AND 9007199254740991),
  current_cycle integer NOT NULL DEFAULT 1 CHECK (current_cycle > 0),
  next_due_at timestamptz NOT NULL DEFAULT now(),
  snapshot jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(snapshot) = 'object')
);
INSERT INTO matches (id) VALUES ('demo');