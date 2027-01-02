import { DatabaseSync } from "node:sqlite";

export function openReminders(filename) {
    const db = new DatabaseSync(filename);
    db.exec(`
        CREATE TABLE IF NOT EXISTS reminders (
            id INTEGER PRIMARY KEY,
            title TEXT NOT NULL,
            due_at INTEGER NOT NULL,
            notified_at INTEGER
        );
        CREATE INDEX IF NOT EXISTS reminders_due ON reminders(due_at)
            WHERE notified_at IS NULL;
    `);
    return db;
}

export function parseReminder(input, now = new Date()) {
    const match = typeof input === "string" && input.trim().match(
        /^(?:me\s+lembr[ae]|lembre-me)\s+(hoje|amanh[ãa])\s+(?:às?\s+|as?\s+)?(\d{1,2})(?:h(\d{2})?|:(\d{2}))?\s+de\s+(.+)$/iu
    );
    if (!match) return null;
    const [, day, hour, hourMinutes, colonMinutes, description] = match;
    const hours = Number(hour);
    const minutes = Number(hourMinutes ?? colonMinutes ?? 0);
    const title = description.trim().replace(/[.!?]+$/u, "").trim();
    if (hours > 23 || minutes > 59 || !title || title.length > 200) return null;
    const date = new Date(now);
    if (day.toLowerCase() !== "hoje") date.setDate(date.getDate() + 1);
    date.setHours(hours, minutes, 0, 0);
    if (date.getHours() !== hours || date.getMinutes() !== minutes || date <= now) return null;
    return { title, dueAt: date.getTime() };
}

export function createReminder(db, input, now) {
    const reminder = parseReminder(input, now);
    if (!reminder) return null;
    const { lastInsertRowid } = db.prepare("INSERT INTO reminders (title, due_at) VALUES (?, ?)")
        .run(reminder.title, reminder.dueAt);
    return { id: Number(lastInsertRowid), ...reminder, notifiedAt: null };
}

export function listReminders(db) {
    return db.prepare(`
        SELECT id, title, due_at AS dueAt, notified_at AS notifiedAt
        FROM reminders ORDER BY due_at ASC, id ASC
    `).all();
}

export async function notifyNextReminder(db, notify, now = Date.now()) {
    const reminder = db.prepare(`
        SELECT id, title, due_at AS dueAt FROM reminders
        WHERE notified_at IS NULL AND due_at <= ? ORDER BY due_at ASC, id ASC LIMIT 1
    `).get(now);
    if (!reminder) return false;
    await notify(reminder);
    db.prepare("UPDATE reminders SET notified_at = ? WHERE id = ?").run(now, reminder.id);
    return true;
}
