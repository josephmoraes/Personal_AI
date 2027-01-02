CREATE TABLE learning_signals (
  id text PRIMARY KEY NOT NULL,
  user_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('taskCategory', 'newsTopic')),
  value text NOT NULL,
  day text NOT NULL
);
--> statement-breakpoint
CREATE INDEX idx_learning_signals_user_day ON learning_signals (user_id, day);
