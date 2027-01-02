import { eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { adminSettings } from "../../../db/schema";
import { getNews } from "../../../lib/news-feed";
import { discoveryTopics, normalizeTopics } from "../../../lib/news-core";
import { financeToday } from "../../../lib/finance";
import { requireOwnerAccess } from "../../../lib/owner-auth";
import { learnedNewsTopics } from "../../../lib/learning-core";
import { loadLearning } from "../../../lib/learning-store";

const key = "owner-news-topics";
export async function GET() {
  if (!(await requireOwnerAccess())) return Response.json({ error: "Acesso não autorizado" }, { status: 401 });
  const [setting] = await getDb().select().from(adminSettings).where(eq(adminSettings.key, key)).limit(1);
  let topics = normalizeTopics([]);
  try { topics = normalizeTopics(JSON.parse(setting?.value || "[]")); } catch { /* Use general news. */ }
  const learning = await loadLearning();
  const learnedTopics = learnedNewsTopics(learning);
  const effectiveTopics = normalizeTopics([...topics, ...learnedTopics]);
  const discovery = learning.enabled ? discoveryTopics(financeToday(), effectiveTopics) : [];
  return Response.json({ topics, learnedTopics, learningEnabled: learning.enabled, ...await getNews(effectiveTopics, discovery) }, { headers: { "Cache-Control": "no-store" } });
}
export async function POST(request: Request) {
  if (!(await requireOwnerAccess())) return Response.json({ error: "Acesso não autorizado" }, { status: 401 });
  const body = await request.json() as { topics?: unknown };
  if (!Array.isArray(body.topics)) return Response.json({ error: "Interesses inválidos" }, { status: 400 });
  const topics = normalizeTopics(body.topics), value = JSON.stringify(topics), updatedAt = new Date();
  await getDb().insert(adminSettings).values({ key, value, scope: "personal-ai", updatedAt })
    .onConflictDoUpdate({ target: adminSettings.key, set: { value, updatedAt } });
  return Response.json({ topics });
}
