CREATE TABLE chat_attempts (
 user_id uuid NOT NULL REFERENCES users,
 attempted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX chat_limit ON chat_attempts(user_id,attempted_at);
CREATE TABLE chat_messages (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 match_id text NOT NULL REFERENCES matches,
 game integer NOT NULL CHECK(game>0),
 author uuid NOT NULL REFERENCES users,
 body text NOT NULL CHECK(length(body) BETWEEN 1 AND 400),
 sent_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX chat_history ON chat_messages(match_id,id DESC);