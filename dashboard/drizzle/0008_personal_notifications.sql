CREATE TABLE personal_notifications (
  id text PRIMARY KEY NOT NULL,
  user_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('task', 'agenda', 'finance', 'insight', 'focus')),
  title text NOT NULL,
  detail text NOT NULL,
  page text NOT NULL,
  created_at integer NOT NULL,
  read_at integer
);
--> statement-breakpoint
CREATE INDEX idx_personal_notifications_user_time ON personal_notifications (user_id, created_at);
