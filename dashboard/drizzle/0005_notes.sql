ALTER TABLE personal_items ADD COLUMN pinned integer NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE note_links (
  note_id text NOT NULL REFERENCES personal_items(id) ON DELETE CASCADE,
  item_id text NOT NULL REFERENCES personal_items(id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX idx_note_links_pair ON note_links(note_id, item_id);
