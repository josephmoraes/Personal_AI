import { requireOwnerAccess } from "../../../lib/owner-auth";
import { financeToday, shiftDate, validDate } from "../../../lib/finance";
import { deleteWellnessLog, readWellness, readWellnessLogs, saveWellness, saveWellnessLog } from "../../../lib/wellness-store";
import type { Wellness, WellnessLog } from "../../../lib/wellness";

const error = (message: string, status = 400) => Response.json({ error: message }, { status });
export async function GET(request: Request) {
  if (!(await requireOwnerAccess())) return error("Acesso não autorizado.", 401);
  const query = new URL(request.url).searchParams, today = financeToday();
  const from = query.get("from") || shiftDate(today, -89), to = query.get("to") || today;
  if (!validDate(from) || !validDate(to) || from > to || to > today || Date.parse(to) - Date.parse(from) > 366 * 86400000)
    return error("Selecione um período válido de até um ano.");
  const [settings, logs] = await Promise.all([readWellness(), readWellnessLogs(from, to)]);
  return Response.json({ ...settings, logs }, { headers: { "Cache-Control": "no-store" } });
}
export async function POST(request: Request) {
  if (!(await requireOwnerAccess())) return error("Acesso não autorizado.", 401);
  let body: { action?: string; settings?: Wellness; revision?: number; log?: WellnessLog; id?: string };
  try {
    const raw = await request.text();
    if (raw.length > 200000) return error("Cadastro muito grande.");
    body = JSON.parse(raw);
  } catch { return error("Dados inválidos."); }
  if (!body) return error("Dados inválidos.");
  if (body.action === "settings" && body.settings && Number.isSafeInteger(body.revision) && Number(body.revision) >= 0) {
    const result = await saveWellness(body.settings, body.revision!);
    if (result === "conflict") return error("Os dados mudaram em outra janela. Recarregue antes de salvar.", 409);
    return result === "ok" ? Response.json({ ok: true }) : error("Confira os dados do cadastro.");
  }
  if (body.action === "log" && body.log) return await saveWellnessLog(body.log) ? Response.json({ ok: true }) : error("Confira os dados do registro.");
  if (body.action === "delete" && typeof body.id === "string") return await deleteWellnessLog(body.id) ? Response.json({ ok: true }) : error("Registro não encontrado.", 404);
  return error("Ação inválida.");
}
