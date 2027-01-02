import { and, asc, desc, eq, lte } from "drizzle-orm";
import { getDb } from "../../../db";
import { financeEntries, financeGoals, personalItems } from "../../../db/schema";
import { validCents, validDate } from "../../../lib/finance";
import { acknowledgeFinanceReminder, deleteFinanceEntry, FINANCE_OWNER, saveFinanceEntry, validateEntry } from "../../../lib/finance-store";
import { requireOwnerAccess } from "../../../lib/owner-auth";
import { readProfile, syncRecurring } from "../../../lib/personal-profile-store";

const error = (message: string, status = 400) => Response.json({ error: message }, { status });

export async function GET(request: Request) {
  if (!(await requireOwnerAccess())) return error("Acesso não autorizado", 401);
  const db = getDb();
  if (new URL(request.url).searchParams.get("dueReminders") === "1") {
    const [due] = await db.select({ id: financeEntries.id, title: financeEntries.title, amountCents: financeEntries.amountCents })
      .from(financeEntries).innerJoin(personalItems, eq(financeEntries.reminderId, personalItems.id))
      .where(and(eq(financeEntries.userId, FINANCE_OWNER), eq(financeEntries.kind, "bill"),
        eq(personalItems.userId, FINANCE_OWNER), eq(personalItems.status, "open"), lte(personalItems.dueAt, new Date().toISOString())))
      .orderBy(asc(personalItems.dueAt)).limit(1);
    return Response.json({ due: due || null }, { headers: { "Cache-Control": "no-store" } });
  }
  const { profile } = await readProfile();
  await syncRecurring(profile);
  const [entries, goals] = await Promise.all([
    db.select().from(financeEntries).where(eq(financeEntries.userId, FINANCE_OWNER)).orderBy(desc(financeEntries.date), desc(financeEntries.createdAt)),
    db.select().from(financeGoals).where(eq(financeGoals.userId, FINANCE_OWNER)).orderBy(desc(financeGoals.createdAt)),
  ]);
  return Response.json({ entries, goals }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!(await requireOwnerAccess())) return error("Acesso não autorizado", 401);
  const body = await request.json() as Record<string, unknown>;
  const action = String(body.action || ""), id = typeof body.id === "string" ? body.id : "";
  const db = getDb(), now = new Date();
  if (action === "confirmIncome" && id) {
    const date = body.date;
    if (!validDate(date)) return error("Data inválida.");
    const updated = await db.update(financeEntries).set({ expected: false, date, updatedAt: now })
      .where(and(eq(financeEntries.id, id), eq(financeEntries.userId, FINANCE_OWNER), eq(financeEntries.kind, "income"), eq(financeEntries.expected, true)))
      .returning({ id: financeEntries.id });
    return updated.length ? Response.json({ id }) : error("Receita prevista não encontrada.", 404);
  }
  if (action === "ackReminder") {
    return id && await acknowledgeFinanceReminder(id) ? Response.json({ ok: true }) : error("Lembrete não encontrado", 404);
  }
  if (action === "entryCreate" || action === "entryUpdate") {
    if (action === "entryUpdate" && !id) return error("Lançamento inválido");
    const input = validateEntry(body);
    if (!input) return error("Confira o título, categoria, valor e data.");
    const result = await saveFinanceEntry(input, action === "entryUpdate" ? id : undefined);
    return result ? Response.json({ id: result }) : error("Lançamento não encontrado", 404);
  }
  if (action === "entryDelete") {
    return id && await deleteFinanceEntry(id) ? Response.json({ ok: true }) : error("Lançamento não encontrado", 404);
  }
  if (action === "goalCreate" || action === "goalUpdate") {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const targetDate = body.targetDate == null || body.targetDate === "" ? null : body.targetDate;
    if (!title || title.length > 120 || !validCents(body.targetCents) || !validCents(body.savedCents, true) ||
      (targetDate !== null && !validDate(targetDate))) return error("Confira os dados da meta.");
    const values = { title, targetCents: body.targetCents, savedCents: body.savedCents, targetDate: targetDate as string | null, updatedAt: now };
    if (action === "goalCreate") {
      const newId = crypto.randomUUID();
      await db.insert(financeGoals).values({ id: newId, userId: FINANCE_OWNER, ...values, createdAt: now });
      return Response.json({ id: newId });
    }
    if (!id) return error("Meta inválida");
    const updated = await db.update(financeGoals).set(values).where(and(eq(financeGoals.id, id), eq(financeGoals.userId, FINANCE_OWNER))).returning({ id: financeGoals.id });
    return updated.length ? Response.json({ id }) : error("Meta não encontrada", 404);
  }
  if (action === "goalDelete" && id) {
    const deleted = await db.delete(financeGoals).where(and(eq(financeGoals.id, id), eq(financeGoals.userId, FINANCE_OWNER))).returning({ id: financeGoals.id });
    return deleted.length ? Response.json({ ok: true }) : error("Meta não encontrada", 404);
  }
  return error("Ação inválida");
}
