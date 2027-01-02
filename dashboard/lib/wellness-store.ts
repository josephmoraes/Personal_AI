import { and, desc, eq, gte, lte } from "drizzle-orm";
import { getDb } from "../db";
import { wellnessLogs, wellnessSettings } from "../db/schema";
import { emptyWellness, logKey, validLog, validWellness, type Wellness, type WellnessLog } from "./wellness";

const owner = "owner";
export async function readWellness() {
  const [row] = await getDb().select().from(wellnessSettings).where(eq(wellnessSettings.userId, owner)).limit(1);
  return { settings: row ? JSON.parse(row.value) as Wellness : emptyWellness(), revision: row?.updatedAt || 0 };
}
export async function readWellnessLogs(from: string, to: string): Promise<WellnessLog[]> {
  const rows = await getDb().select().from(wellnessLogs).where(and(eq(wellnessLogs.userId, owner),
    gte(wellnessLogs.date, from), lte(wellnessLogs.date, to))).orderBy(desc(wellnessLogs.date), desc(wellnessLogs.updatedAt)).limit(3000);
  return rows.map(r => ({ id: r.id, kind: r.kind, date: r.date, value: JSON.parse(r.value) }));
}
export async function saveWellness(settings: Wellness, revision: number) {
  if (!validWellness(settings)) return "invalid";
  const previous = await readWellness();
  if (previous.revision !== revision) return "conflict";
  const db = getDb(), updatedAt = Math.max(Date.now(), revision + 1), value = JSON.stringify(settings);
  const changed = revision ? await db.update(wellnessSettings).set({ value, updatedAt })
    .where(and(eq(wellnessSettings.userId, owner), eq(wellnessSettings.updatedAt, revision))).returning({ id: wellnessSettings.userId })
    : await db.insert(wellnessSettings).values({ userId: owner, value, updatedAt }).onConflictDoNothing().returning({ id: wellnessSettings.userId });
  return changed.length ? "ok" : "conflict";
}
export async function saveWellnessLog(log: WellnessLog) {
  if (!validLog(log)) return false;
  const db = getDb(), id = logKey(log);
  await db.insert(wellnessLogs).values({ id, userId: owner, kind: log.kind, date: log.date, value: JSON.stringify(log.value), updatedAt: Date.now() })
    .onConflictDoUpdate({ target: wellnessLogs.id, set: { value: JSON.stringify(log.value), updatedAt: Date.now() },
      where: and(eq(wellnessLogs.userId, owner), eq(wellnessLogs.kind, log.kind), eq(wellnessLogs.date, log.date)) });
  return true;
}
export async function deleteWellnessLog(id: string) {
  if (!/^[a-zA-Z0-9_-]{1,160}$/.test(id)) return false;
  const removed = await getDb().delete(wellnessLogs).where(and(eq(wellnessLogs.id, id), eq(wellnessLogs.userId, owner))).returning({ id: wellnessLogs.id });
  return removed.length > 0;
}
