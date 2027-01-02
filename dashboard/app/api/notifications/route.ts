import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "../../../db";
import { automations, financeEntries, personalItems, personalNotifications } from "../../../db/schema";
import { requireOwnerAccess } from "../../../lib/owner-auth";
import { notificationDrafts } from "../../../lib/notification-rules";
import { financeToday } from "../../../lib/finance";
import { readWellness, readWellnessLogs } from "../../../lib/wellness-store";
import { wellnessDrafts } from "../../../lib/wellness";

const owner = "owner";
const pageSize = 50;

async function refreshNotifications(focus: boolean) {
  const db = getDb(), now = new Date();
  const today = financeToday(now);
  const [items, schedules, entries, wellness, wellnessLogs] = await Promise.all([
    db.select().from(personalItems).where(eq(personalItems.userId, owner)),
    db.select().from(automations).where(eq(automations.userId, owner)),
    db.select().from(financeEntries).where(eq(financeEntries.userId, owner)),
    readWellness(), readWellnessLogs(today, today)
  ]);
  const drafts = notificationDrafts(items.map(item => ({ ...item, updatedAt: item.updatedAt.toISOString() })), schedules.map(s => ({ ...s,
    nextRunAt: s.nextRunAt?.toISOString() || null, lastRunAt: s.lastRunAt?.toISOString() || null
  })), entries, now).filter(n => !focus || n.kind !== "finance");
  drafts.push(...wellnessDrafts(wellness.settings, wellnessLogs, now));
  // D1 limits bound parameters per statement. Check and insert in small batches.
  for (let i = 0; i < drafts.length; i += 10) {
    const batch = drafts.slice(i, i + 10);
    const existing = await db.select({ id: personalNotifications.id }).from(personalNotifications)
      .where(inArray(personalNotifications.id, batch.map(n => n.id)));
    const seen = new Set(existing.map(n => n.id));
    const fresh = batch.filter(n => !seen.has(n.id));
    if (fresh.length) await db.insert(personalNotifications).values(fresh.map(n => ({ ...n, userId: owner, createdAt: now }))).onConflictDoNothing();
  }
}

export async function GET(request: Request) {
  if (!(await requireOwnerAccess())) return Response.json({ error: "Acesso não autorizado" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  await refreshNotifications(params.get("focus") === "1");
  const raw = Number(params.get("page") || 0);
  const page = Number.isSafeInteger(raw) && raw >= 0 ? Math.min(raw, 100000) : 0;
  const db = getDb();
  const [rows, unread, total] = await Promise.all([
    db.select().from(personalNotifications).where(eq(personalNotifications.userId, owner))
      .orderBy(desc(personalNotifications.createdAt), desc(personalNotifications.id)).limit(pageSize).offset(page * pageSize),
    db.select({ value: count() }).from(personalNotifications).where(and(eq(personalNotifications.userId, owner), isNull(personalNotifications.readAt))),
    db.select({ value: count() }).from(personalNotifications).where(eq(personalNotifications.userId, owner))
  ]);
  return Response.json({ notifications: rows, unread: unread[0].value, total: total[0].value, page, pageSize });
}

export async function POST(request: Request) {
  if (!(await requireOwnerAccess())) return Response.json({ error: "Acesso não autorizado" }, { status: 401 });
  const body = await request.json() as Record<string, unknown>, db = getDb(), now = new Date();
  if (body.action === "readAll") {
    await db.update(personalNotifications).set({ readAt: now }).where(and(eq(personalNotifications.userId, owner), isNull(personalNotifications.readAt)));
  } else if (body.action === "read" && typeof body.id === "string" && body.id.length <= 1000) {
    await db.update(personalNotifications).set({ readAt: now }).where(and(eq(personalNotifications.userId, owner), eq(personalNotifications.id, body.id), isNull(personalNotifications.readAt)));
  } else if (body.action === "focus" && (body.event === "started" || body.event === "ended") &&
    typeof body.until === "number" && Number.isSafeInteger(body.until) && Math.abs(body.until - now.getTime()) < 86400000) {
    const started = body.event === "started";
    await db.insert(personalNotifications).values({ id: `focus:${body.until}:${body.event}`, userId: owner, kind: "focus",
      title: started ? "Modo Foco ativado" : "Modo Foco encerrado", detail: started ? "Avisos de notas e finanças foram pausados no painel." : "Os avisos normais do painel foram retomados.",
      page: "Hoje", createdAt: now }).onConflictDoNothing();
  } else return Response.json({ error: "Ação inválida" }, { status: 400 });
  return Response.json({ ok: true });
}
