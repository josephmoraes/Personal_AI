import { and, asc, desc, eq, inArray, lte, or } from "drizzle-orm";
import { getDb } from "../../../db";
import { bridgeCommands, noteLinks, personalItems } from "../../../db/schema";
import { requireOwnerAccess } from "../../../lib/owner-auth";

const owner = "owner";
const fail = (error: string, status = 400) => Response.json({ error }, { status });
const owned = (id: string) => and(eq(personalItems.id, id), eq(personalItems.userId, owner));
const noteWhere = (id: string) => and(owned(id), eq(personalItems.type, "note"));

export async function GET(request: Request) {
  if (!(await requireOwnerAccess())) return fail("Acesso não autorizado", 401);
  const db = getDb();
  if (new URL(request.url).searchParams.get("due") === "1") {
    const [due] = await db.select({ id: personalItems.id, title: personalItems.title }).from(personalItems)
      .where(and(eq(personalItems.userId, owner), eq(personalItems.type, "reminder"),
        eq(personalItems.category, "Notas"), eq(personalItems.status, "open"), lte(personalItems.dueAt, new Date().toISOString())))
      .orderBy(asc(personalItems.dueAt)).limit(1);
    return Response.json({ due: due || null }, { headers: { "Cache-Control": "no-store" } });
  }
  const items = await db.select().from(personalItems).where(and(eq(personalItems.userId, owner),
    or(eq(personalItems.type, "note"), eq(personalItems.type, "task"), eq(personalItems.type, "reminder"))))
    .orderBy(desc(personalItems.pinned), desc(personalItems.updatedAt));
  const notes = items.filter(item => item.type === "note");
  const candidates = items.filter(item => item.type !== "note" && item.status !== "archived");
  const links = notes.length ? await db.select().from(noteLinks).where(inArray(noteLinks.noteId, notes.map(n => n.id))) : [];
  const allowed = new Set(candidates.map(item => item.id));
  return Response.json({ notes, candidates, links: links.filter(link => allowed.has(link.itemId)) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!(await requireOwnerAccess())) return fail("Acesso não autorizado", 401);
  const body = await request.json() as Record<string, unknown>;
  const action = String(body.action || ""), id = String(body.id || ""), db = getDb(), now = new Date();
  if (action === "ackReminder") {
    const updated = await db.update(personalItems).set({ status: "done", updatedAt: now })
      .where(and(owned(id), eq(personalItems.type, "reminder"), eq(personalItems.category, "Notas")))
      .returning({ id: personalItems.id });
    if (!updated.length) return fail("Lembrete não encontrado", 404);
    await db.delete(bridgeCommands).where(and(eq(bridgeCommands.id, "windows-reminder:" + id), eq(bridgeCommands.status, "pending")));
    return Response.json({ ok: true });
  }
  if (action === "create" || action === "update") {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const content = typeof body.content === "string" ? body.content : "";
    const category = typeof body.category === "string" ? body.category.trim() : "";
    if (!title || title.length > 160 || content.length > 100000 || !category || category.length > 60) return fail("Confira o título, conteúdo e categoria.");
    if (action === "create") {
      const newId = crypto.randomUUID();
      await db.insert(personalItems).values({ id: newId, userId: owner, type: "note", title, content, category,
        status: "open", pinned: body.pinned === true, createdAt: now, updatedAt: now });
      return Response.json({ id: newId });
    }
    const updated = await db.update(personalItems).set({ title, content, category, pinned: body.pinned === true, updatedAt: now })
      .where(noteWhere(id)).returning({ id: personalItems.id });
    return updated.length ? Response.json({ id }) : fail("Nota não encontrada", 404);
  }
  const [note] = await db.select({ id: personalItems.id }).from(personalItems).where(noteWhere(id)).limit(1);
  if (!note) return fail("Nota não encontrada", 404);
  if (action === "pin") {
    await db.update(personalItems).set({ pinned: body.pinned === true, updatedAt: now }).where(noteWhere(id));
    return Response.json({ ok: true });
  }
  if (action === "delete") {
    await db.delete(noteLinks).where(eq(noteLinks.noteId, id));
    await db.delete(personalItems).where(noteWhere(id));
    return Response.json({ ok: true });
  }
  const itemId = String(body.itemId || "");
  if (action === "unlink") {
    await db.delete(noteLinks).where(and(eq(noteLinks.noteId, id), eq(noteLinks.itemId, itemId)));
    return Response.json({ ok: true });
  }
  if (action === "link") {
    const [item] = await db.select().from(personalItems).where(and(owned(itemId), or(eq(personalItems.type, "task"), eq(personalItems.type, "reminder")))).limit(1);
    if (!item || item.status === "archived") return fail("Tarefa ou lembrete não encontrado", 404);
    await db.insert(noteLinks).values({ noteId: id, itemId }).onConflictDoNothing();
    return Response.json({ ok: true });
  }
  if (action === "createLinked") {
    const type = body.type, title = typeof body.title === "string" ? body.title.trim() : "";
    const dueAt = typeof body.dueAt === "string" ? body.dueAt : null;
    if ((type !== "task" && type !== "reminder") || !title || title.length > 160) return fail("Confira o tipo e o título.");
    if (type === "reminder" && (!dueAt || !Number.isFinite(Date.parse(dueAt)) || Date.parse(dueAt) <= now.getTime())) return fail("Informe um horário futuro para o lembrete.");
    const newId = crypto.randomUUID();
    await db.insert(personalItems).values({ id: newId, userId: owner, type, title, content: "", category: "Notas",
      status: "open", dueAt: type === "reminder" ? new Date(dueAt!).toISOString() : null, createdAt: now, updatedAt: now });
    await db.insert(noteLinks).values({ noteId: id, itemId: newId });
    return Response.json({ itemId: newId });
  }
  return fail("Ação inválida");
}
