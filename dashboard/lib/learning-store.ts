import { and, eq, gte, lt, sql } from "drizzle-orm";
import { getDb } from "../db";
import { adminSettings, learningSignals } from "../db/schema";
import { financeToday, shiftDate } from "./finance";
import { learningState, validLearningPreference, type LearningPreference, type LearningState } from "./learning-core";

const key = "owner-learning-settings";
export async function loadLearning() {
  const [row] = await getDb().select().from(adminSettings).where(eq(adminSettings.key, key)).limit(1);
  try { return learningState(JSON.parse(row?.value || "{}")); } catch { return learningState({}); }
}
export async function saveLearning(state: LearningState) {
  const value = JSON.stringify(learningState(state)), updatedAt = new Date();
  await getDb().insert(adminSettings).values({ key, value, scope: "personal-ai", updatedAt })
    .onConflictDoUpdate({ target: adminSettings.key, set: { value, updatedAt } });
}
export async function learningHistory() {
  const cutoff = shiftDate(financeToday(), -29), db = getDb();
  await db.delete(learningSignals).where(and(eq(learningSignals.userId, "owner"), lt(learningSignals.day, cutoff)));
  return db.select().from(learningSignals).where(and(eq(learningSignals.userId, "owner"), gte(learningSignals.day, cutoff)));
}
export async function clearLearningHistory() {
  await getDb().delete(learningSignals).where(eq(learningSignals.userId, "owner"));
}
export async function recordLearningSignal(preference: LearningPreference) {
  if (!validLearningPreference(preference)) return;
  const day = financeToday(), id = `owner:${preference.kind}:${preference.value}:${day}`;
  // Check consent in the same statement as the insert, including during a concurrent pause.
  await getDb().run(sql`INSERT INTO learning_signals (id, user_id, kind, value, day)
    SELECT ${id}, 'owner', ${preference.kind}, ${preference.value}, ${day} FROM admin_settings
    WHERE key = ${key} AND json_extract(value, '$.enabled') = 1
    ON CONFLICT(id) DO NOTHING`);
}
