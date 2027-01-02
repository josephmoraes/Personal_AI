CREATE TABLE wellness_settings (
  user_id text PRIMARY KEY NOT NULL,
  value text NOT NULL,
  updated_at integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE wellness_logs (
  id text PRIMARY KEY NOT NULL,
  user_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('workout', 'habit', 'water', 'sleep', 'meal')),
  date text NOT NULL,
  value text NOT NULL,
  updated_at integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX idx_wellness_logs_user_date ON wellness_logs (user_id, date);
