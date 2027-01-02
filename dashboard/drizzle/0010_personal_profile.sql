ALTER TABLE finance_entries ADD COLUMN expected integer NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE profile_settings (
  user_id text PRIMARY KEY NOT NULL,
  value text NOT NULL,
  updated_at integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE recurring_occurrences (
  id text PRIMARY KEY NOT NULL,
  user_id text NOT NULL,
  rule_id text NOT NULL,
  date text NOT NULL
);
--> statement-breakpoint
CREATE INDEX idx_recurring_occurrences_user_rule ON recurring_occurrences (user_id, rule_id);
