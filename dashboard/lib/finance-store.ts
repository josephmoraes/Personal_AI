import { and, eq } from "drizzle-orm";
import { getDb } from "../db";
import { bridgeCommands, financeEntries, personalItems } from "../db/schema";
import { type FinanceKind, validCents, validDate } from "./finance";

export const FINANCE_OWNER = "owner";
export type EntryInput = {
  kind: FinanceKind; title: string; category: string; amountCents: number;
  date: string; paidAt: string | null; remind: boolean;
};

export function validateEntry(body: Record<string, unknown>): EntryInput | null {
  const kind = body.kind;
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim() : "";
  if ((kind !== "income" && kind !== "expense" && kind !== "bill") || !title || title.length > 120 ||
    !category || category.length > 60 || !validCents(body.amountCents) || !validDate(body.date)) return null;
  const paidAt = body.paidAt == null || body.paidAt === "" ? null : body.paidAt;
  if (paidAt !== null && (kind !== "bill" || !validDate(paidAt))) return null;
  return { kind, title, category, amountCents: body.amountCents, date: body.date, paidAt, remind: kind === "bill" && body.remind === true && !paidAt };
}

async function archiveReminder(id: string | null) {
  if (!id) return;
  const db = getDb();
  await db.update(personalItems).set({ status: "archived", updatedAt: new Date() })
    .where(and(eq(personalItems.id, id), eq(personalItems.userId, FINANCE_OWNER)));
  await db.delete(bridgeCommands).where(and(eq(bridgeCommands.id, "windows-reminder:" + id), eq(bridgeCommands.status, "pending")));
}

export async function acknowledgeFinanceReminder(entryId: string) {
  const [entry] = await getDb().select().from(financeEntries)
    .where(and(eq(financeEntries.id, entryId), eq(financeEntries.userId, FINANCE_OWNER))).limit(1);
  if (!entry?.reminderId) return false;
  await archiveReminder(entry.reminderId);
  return true;
}

export async function saveFinanceEntry(input: EntryInput, id?: string) {
  const db = getDb(), now = new Date();
  const [existing] = id ? await db.select().from(financeEntries)
    .where(and(eq(financeEntries.id, id), eq(financeEntries.userId, FINANCE_OWNER))).limit(1) : [];
  if (id && !existing) return null;
  let reminderId = existing?.reminderId || null;
  const keepReminder = Boolean(reminderId && input.remind && existing?.date === input.date && existing?.title === input.title);
  if (reminderId && !keepReminder) { await archiveReminder(reminderId); reminderId = null; }
  if (input.remind && !reminderId) {
    reminderId = crypto.randomUUID();
    await db.insert(personalItems).values({
      id: reminderId, userId: FINANCE_OWNER, type: "reminder", title: "Conta a pagar: " + input.title,
      content: "", category: "Financeiro", status: "open", dueAt: new Date(input.date + "T09:00:00-03:00").toISOString(),
      createdAt: now, updatedAt: now,
    });
  }
  const values = { kind: input.kind, title: input.title, category: input.category, amountCents: input.amountCents,
    date: input.date, paidAt: input.paidAt, reminderId, updatedAt: now };
  if (id) {
    await db.update(financeEntries).set({ ...values, expected: input.kind === "income" && existing?.kind === "income" && Boolean(existing.expected) })
      .where(and(eq(financeEntries.id, id), eq(financeEntries.userId, FINANCE_OWNER)));
    return id;
  }
  const newId = crypto.randomUUID();
  await db.insert(financeEntries).values({ id: newId, userId: FINANCE_OWNER, ...values, createdAt: now });
  return newId;
}

export async function deleteFinanceEntry(id: string) {
  const db = getDb();
  const [entry] = await db.select().from(financeEntries).where(and(eq(financeEntries.id, id), eq(financeEntries.userId, FINANCE_OWNER))).limit(1);
  if (!entry) return false;
  await archiveReminder(entry.reminderId);
  await db.delete(financeEntries).where(and(eq(financeEntries.id, id), eq(financeEntries.userId, FINANCE_OWNER)));
  return true;
}
