CREATE TABLE user_preferences (
 user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 theme text NOT NULL DEFAULT 'midnight-teal' CHECK (theme IN ('midnight-teal','arctic-blue','royal-amethyst','solar-amber','pearl-light')),
 notify_prefs jsonb NOT NULL DEFAULT '{"four":true,"six":true,"wicket":true,"fifty":true,"century":true,"hatTrick":true,"innings":true,"match":true,"settlement":true,"sound":false}'::jsonb,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE match_results (
 match_id text NOT NULL,
 game integer NOT NULL,
 source text NOT NULL CHECK (source IN ('simulated','live_provider','delayed_provider')),
 team_a text NOT NULL,
 team_b text NOT NULL,
 competition text NOT NULL,
 venue text NOT NULL,
 format text NOT NULL,
 innings1_score text,
 innings2_score text,
 outcome text NOT NULL,
 margin text,
 completed_at timestamptz NOT NULL DEFAULT now(),
 final_seq bigint,
 PRIMARY KEY (match_id, game)
);
CREATE INDEX match_results_completed ON match_results(completed_at DESC);
CREATE TABLE provider_cache (
 key text PRIMARY KEY,
 source text NOT NULL CHECK (source IN ('live_provider','delayed_provider','offline_cache','unavailable')),
 payload jsonb NOT NULL,
 fetched_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL
);
