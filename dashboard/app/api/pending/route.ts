import { and, desc, eq, isNull, ne } from "drizzle-orm";
import { getDb } from "../../../db";
import { financeEntries, personalItems } from "../../../db/schema";
import { requireOwnerAccess } from "../../../lib/owner-auth";

export async function GET() {
  if (!(await requireOwnerAccess())) return Response.json({ error: "Acesso não autorizado" }, { status: 401 });
  const db = getDb();
  const [items, bills] = await Promise.all([
    db.select({ id: personalItems.id, type: personalItems.type, title: personalItems.title, dueAt: personalItems.dueAt })
      .from(personalItems).where(and(eq(personalItems.userId, "owner"), eq(personalItems.status, "open"),
        ne(personalItems.type, "note"), ne(personalItems.category, "Financeiro")))
      .orderBy(desc(personalItems.updatedAt)).limit(100),
    db.select({ id: financeEntries.id, title: financeEntries.title, date: financeEntries.date })
      .from(financeEntries).where(and(eq(financeEntries.userId, "owner"), eq(financeEntries.kind, "bill"), isNull(financeEntries.paidAt)))
      .orderBy(financeEntries.date).limit(100),
  ]);
  return Response.json({ items, bills }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST() {
  return Response.json({ error: "Revisão de conversas integradas descontinuada." }, { status: 410 });
}
