import { and, eq } from "drizzle-orm";
import { getDb } from "../db";
import { financeEntries, personalItems, profileSettings, recurringOccurrences } from "../db/schema";
import { financeToday } from "./finance";
import { emptyProfile, occurrencesThrough, ruleAmount, validProfile, type Profile } from "./personal-profile";

const owner = "owner";
export async function readProfile() {
  const [row] = await getDb().select().from(profileSettings).where(eq(profileSettings.userId, owner)).limit(1);
  return { profile: row ? { ...emptyProfile(), ...JSON.parse(row.value) } as Profile : emptyProfile(), revision: row?.updatedAt || 0 };
}

/** Materialize due months once. The occurrence ledger survives deletion of a financial entry. */
export async function syncRecurring(profile: Profile, today = financeToday()) {
  const db = getDb();
  const recorded = await db.select({ id: recurringOccurrences.id }).from(recurringOccurrences).where(eq(recurringOccurrences.userId, owner));
  const known = new Set(recorded.map(r => r.id));
  const now = new Date();
  const pending = profile.rules.flatMap(rule => occurrencesThrough(rule, today).filter(item => !known.has(item.id)).map(item => ({ rule, item })));
  for (let i = 0; i < pending.length; i += 20) {
    const chunk = pending.slice(i, i + 20);
    const queries = chunk.flatMap(({ rule, item }) => {
      const reminderId = rule.kind === "bill" && rule.remind && item.date === today ? "rem:" + item.id : null;
      return [
      ...(reminderId ? [db.insert(personalItems).values({
        id: reminderId, userId: owner, type: "reminder", title: "Conta a pagar: " + rule.title, content: "",
        category: "Financeiro", status: "open", dueAt: new Date(item.date + "T" + profile.reminderTime + ":00-03:00").toISOString(),
        createdAt: now, updatedAt: now,
      }).onConflictDoNothing()] : []),
      db.insert(recurringOccurrences).values({ id: item.id, userId: owner, ruleId: rule.id, date: item.date }).onConflictDoNothing(),
      db.insert(financeEntries).values({
        id: item.id, userId: owner, kind: rule.kind,
        title: rule.count ? (rule.title.slice(0, 108) + ` (${item.index + 1}/${rule.count})`) : rule.title,
        category: rule.kind === "income" ? "Receitas recorrentes" : "Contas recorrentes",
        amountCents: ruleAmount(rule, item.index), date: item.date, paidAt: null, reminderId,
        expected: rule.kind === "income", createdAt: now, updatedAt: now,
      }).onConflictDoNothing(),
    ]; });
    if (queries.length) await db.batch(queries as [typeof queries[number], ...typeof queries[number][]]);
  }
  return [...known, ...pending.map(p => p.item.id)];
}

export async function saveProfile(input: Profile, revision: number) {
  const previous = await readProfile();
  if (previous.revision !== revision) return { conflict: true as const };
  const today = financeToday();
  if (!validProfile(input, today)) return { invalid: true as const };
  const earliest = new Date(today.slice(0, 7) + "-01T12:00:00Z");
  earliest.setUTCMonth(earliest.getUTCMonth() - 24);
  if (input.rules.some(r => !previous.profile.rules.some(old => old.id === r.id) && r.startDate < earliest.toISOString().slice(0, 10))) return { invalid: true as const };
  for (const rule of input.rules) {
    const old = previous.profile.rules.find(r => r.id === rule.id);
    if (old && (old.startDate !== rule.startDate || old.kind !== rule.kind)) return { invalid: true as const };
    rule.activeFrom = old?.activeFrom || old?.startDate || rule.startDate;
    if (old && !old.active && rule.active) rule.activeFrom = today;
  }
  await syncRecurring(previous.profile, today);
  const db = getDb(), next = Math.max(Date.now(), revision + 1);
  const changed = revision
    ? await db.update(profileSettings).set({ value: JSON.stringify(input), updatedAt: next })
      .where(and(eq(profileSettings.userId, owner), eq(profileSettings.updatedAt, revision))).returning({ id: profileSettings.userId })
    : await db.insert(profileSettings).values({ userId: owner, value: JSON.stringify(input), updatedAt: next }).onConflictDoNothing().returning({ id: profileSettings.userId });
  return changed.length ? { revision: next } : { conflict: true as const };
}
