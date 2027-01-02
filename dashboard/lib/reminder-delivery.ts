import { sql } from "drizzle-orm";
import { getDb } from "../db";

export async function queueDueReminders(now: Date) {
  // The command row also records completion, so concurrent polls cannot enqueue duplicates.
  return getDb().run(sql`
    INSERT INTO bridge_commands
      (id, requester_user_id, action, payload, status, created_at, updated_at)
    SELECT
      'windows-reminder:' || item.id, item.user_id, 'windowsReminder',
      json_object('action', 'windowsReminder', 'payload',
        json_object('title', substr(item.title, 1, 200), 'dueAt', unixepoch(item.due_at) * 1000)),
      'pending', ${now.getTime()}, ${now.getTime()}
    FROM personal_items AS item
    WHERE item.type = 'reminder' AND item.status = 'open' AND item.user_id = 'owner'
      AND unixepoch(item.due_at) <= ${Math.floor(now.getTime() / 1000)}
      AND NOT EXISTS (
        SELECT 1 FROM bridge_commands AS command
        WHERE command.id = 'windows-reminder:' || item.id
      )
    ORDER BY unixepoch(item.due_at), item.id
    LIMIT 5
    ON CONFLICT(id) DO NOTHING
  `);
}
