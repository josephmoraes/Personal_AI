CREATE TABLE finance_entries (
  id text PRIMARY KEY NOT NULL,
  user_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('income', 'expense', 'bill')),
  title text NOT NULL,
  category text NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  date text NOT NULL,
  paid_at text,
  reminder_id text,
  created_at integer NOT NULL,
  updated_at integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX idx_finance_entries_user_date ON finance_entries (user_id, date);
--> statement-breakpoint
CREATE TABLE finance_goals (
  id text PRIMARY KEY NOT NULL,
  user_id text NOT NULL,
  title text NOT NULL,
  target_cents integer NOT NULL CHECK (target_cents > 0),
  saved_cents integer NOT NULL DEFAULT 0 CHECK (saved_cents >= 0),
  target_date text,
  created_at integer NOT NULL,
  updated_at integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX idx_finance_goals_user ON finance_goals (user_id);
