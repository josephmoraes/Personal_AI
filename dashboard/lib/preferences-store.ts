import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { adminSettings } from "../db/schema";
import { personalPreferences, type PersonalPreferences } from "./personal-preferences";

const key = "owner-personal-preferences";
export async function loadPersonalPreferences() {
  const [row] = await getDb().select().from(adminSettings).where(eq(adminSettings.key, key)).limit(1);
  try { return personalPreferences(JSON.parse(row?.value || "{}")); }
  catch { return personalPreferences({}); }
}
export async function savePersonalPreferences(preferences: PersonalPreferences) {
  const value = JSON.stringify(personalPreferences(preferences)), updatedAt = new Date();
  await getDb().insert(adminSettings).values({ key, value, scope: "personal-ai", updatedAt })
    .onConflictDoUpdate({ target: adminSettings.key, set: { value, updatedAt } });
}
