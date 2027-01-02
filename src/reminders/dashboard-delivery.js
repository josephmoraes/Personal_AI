import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { notifyWindows } from "./windows-notification.js";

export async function deliverDashboardReminder(id, payload) {
    const title = typeof payload?.title === "string" ? payload.title.trim() : "";
    const dueAt = payload?.dueAt;
    if (typeof id !== "string" || !id.startsWith("windows-reminder:") || id.length > 160
        || !title || title.length > 200 || !Number.isSafeInteger(dueAt)) {
        throw new Error("Lembrete do painel inválido.");
    }
    if (process.platform !== "win32") throw new Error("O aviso local requer Windows.");

    const directory = resolve(import.meta.dirname, "../../data/local-reminders");
    mkdirSync(directory, { recursive: true });
    const db = new DatabaseSync(resolve(directory, "dashboard-delivery.sqlite"));
    try {
        db.exec("CREATE TABLE IF NOT EXISTS delivered (id TEXT PRIMARY KEY)");
        if (db.prepare("SELECT id FROM delivered WHERE id = ?").get(id)) return { delivered: true };
        await notifyWindows({ title, dueAt });
        db.prepare("INSERT OR IGNORE INTO delivered (id) VALUES (?)").run(id);
        return { delivered: true };
    } finally {
        db.close();
    }
}
