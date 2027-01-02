import { requireOwnerAccess } from "../../../lib/owner-auth";
import { learningId, learningSuggestions, validLearningPreference, type LearningState } from "../../../lib/learning-core";
import { clearLearningHistory, learningHistory, loadLearning, recordLearningSignal, saveLearning } from "../../../lib/learning-store";

async function view() {
  const state = await loadLearning();
  const signals = await learningHistory();
  return { enabled: state.enabled, approved: state.approved, suggestions: learningSuggestions(state, signals) };
}
export async function GET() {
  if (!(await requireOwnerAccess())) return Response.json({ error: "Acesso não autorizado" }, { status: 401 });
  return Response.json(await view(), { headers: { "Cache-Control": "no-store" } });
}
export async function POST(request: Request) {
  if (!(await requireOwnerAccess())) return Response.json({ error: "Acesso não autorizado" }, { status: 401 });
  const body = await request.json() as Record<string, unknown>;
  if (body.action === "observe" && validLearningPreference(body.preference)) {
    // Only topic IDs are accepted from the browser. Task completions are observed on the server.
    if (body.preference.kind !== "newsTopic") return Response.json({ error: "Sinal inválido." }, { status: 400 });
    await recordLearningSignal(body.preference);
    return Response.json({ ok: true });
  }
  const state = await loadLearning();
  const next: LearningState = { ...state, approved: [...state.approved], dismissed: [...state.dismissed] };
  if (body.action === "enable" && typeof body.enabled === "boolean") {
    next.enabled = body.enabled;
    await saveLearning(next);
    if (!next.enabled) await clearLearningHistory();
    return Response.json(await view());
  }
  if (body.action === "reset") {
    await saveLearning({ enabled: false, approved: [], dismissed: [] });
    await clearLearningHistory();
    return Response.json(await view());
  }
  if (!validLearningPreference(body.preference)) return Response.json({ error: "Preferência inválida." }, { status: 400 });
  const preference = body.preference, id = learningId(preference);
  if (body.action === "approve" || body.action === "dismiss") {
    const suggestions = learningSuggestions(state, await learningHistory());
    if (!suggestions.some(p => learningId(p) === id)) return Response.json({ error: "Sugestão indisponível." }, { status: 400 });
    if (body.action === "dismiss") next.dismissed.push(id);
    else {
      if (preference.kind === "taskCategory") {
        next.dismissed.push(...next.approved.filter(p => p.kind === "taskCategory").map(learningId));
        next.approved = next.approved.filter(p => p.kind !== "taskCategory");
      }
      next.approved.push(preference);
    }
  } else if (body.action === "remove") {
    next.approved = next.approved.filter(p => learningId(p) !== id); next.dismissed.push(id);
  } else if (body.action === "correct" && validLearningPreference(body.previous) && body.previous.kind === preference.kind) {
    const previous = learningId(body.previous);
    if (!next.approved.some(p => learningId(p) === previous)) return Response.json({ error: "Preferência não encontrada." }, { status: 404 });
    next.approved = next.approved.filter(p => learningId(p) !== previous && learningId(p) !== id && !(preference.kind === "taskCategory" && p.kind === "taskCategory"));
    next.approved.push(preference); next.dismissed.push(previous);
    next.dismissed = next.dismissed.filter(value => value !== id);
  } else return Response.json({ error: "Ação inválida." }, { status: 400 });
  next.dismissed = [...new Set(next.dismissed)];
  await saveLearning(next);
  return Response.json(await view());
}
