import { and, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { personalItems } from "../../../db/schema";
import { requireOwnerAccess } from "../../../lib/owner-auth";
import { validImportance } from "../../../lib/task-priority";

export async function POST(request: Request) {
  if (!(await requireOwnerAccess())) return Response.json({ error: "Acesso não autorizado." }, { status: 401 });
  const payload = await request.json().catch(() => null);
  if (!payload || typeof payload !== "object") return Response.json({ error: "Alteração inválida." }, { status: 400 });
  const { id, type, base, item } = payload as { id: unknown; type: unknown; base: unknown; item: Record<string, unknown> | null };
  if (typeof id !== "string" || !/^[\w-]{1,100}$/.test(id) || (type !== "task" && type !== "note") ||
    (base !== null && (typeof base !== "string" || !Number.isFinite(Date.parse(base))))) {
    return Response.json({ error: "Alteração inválida." }, { status: 400 });
  }
  const db = getDb();
  const owned = and(eq(personalItems.id, id), eq(personalItems.userId, "owner"), eq(personalItems.type, type));
  const version = base === null ? undefined : and(owned, eq(personalItems.updatedAt, new Date(base)));
  const conflict = () => Response.json({ error: "O item mudou no PC." }, { status: 409 });
  if (item === null) {
    if (version) await db.delete(personalItems).where(version);
    const [remaining] = await db.select({ id: personalItems.id }).from(personalItems).where(owned);
    return remaining ? conflict() : Response.json({ ok: true });
  }
  if (!item || typeof item.title !== "string" || !item.title.trim() || item.title.length > (type === "note" ? 160 : 200) ||
      typeof item.category !== "string" || !item.category.trim() || item.category.length > 60 ||
      typeof item.content !== "string" || item.content.length > 100000 ||
      (item.status !== "open" && item.status !== "done") ||
      (item.dueAt !== null && (typeof item.dueAt !== "string" || !Number.isFinite(Date.parse(item.dueAt)))) ||
      (item.importance !== null && !validImportance(item.importance))) {
    return Response.json({ error: "Confira os dados do item." }, { status: 400 });
  }
  const fields = {
    title: item.title.trim(), content: item.content, category: item.category.trim(),
    status: item.status as "open" | "done", pinned: item.pinned === true,
    dueAt: typeof item.dueAt === "string" ? new Date(item.dueAt).toISOString() : null,
    importance: validImportance(item.importance) ? item.importance : null
  };
  const now = new Date(Math.max(Date.now(), base ? Date.parse(base) + 1 : 0));
  if (version) {
    const completedAt = fields.status === "done" ? now.toISOString() : null;
    const [updated] = await db.update(personalItems).set({ ...fields, completedAt, updatedAt: now }).where(version).returning();
    if (updated) return Response.json({ item: updated });
  } else {
    const [created] = await db.insert(personalItems).values({
      id, userId: "owner", type, ...fields, createdAt: now, updatedAt: now,
      completedAt: fields.status === "done" ? now.toISOString() : null
    }).onConflictDoNothing().returning();
    if (created) return Response.json({ item: created });
  }
  const [current] = await db.select().from(personalItems).where(owned);
  return current && Object.entries(fields).every(([key, value]) => current[key as keyof typeof current] === value)
    ? Response.json({ item: current }) : conflict();
}
