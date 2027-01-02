import { eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { financeEntries } from "../../../db/schema";
import { requireOwnerAccess } from "../../../lib/owner-auth";
import { readProfile, saveProfile, syncRecurring } from "../../../lib/personal-profile-store";
import { profileForecast, type Profile } from "../../../lib/personal-profile";

const error = (message: string, status = 400) => Response.json({ error: message }, { status });
export async function GET() {
  if (!(await requireOwnerAccess())) return error("Acesso não autorizado.", 401);
  const { profile, revision } = await readProfile();
  const recorded = await syncRecurring(profile);
  const entries = await getDb().select().from(financeEntries).where(eq(financeEntries.userId, "owner"));
  return Response.json({ profile, revision, forecast: profileForecast(profile, entries, recorded) },
    { headers: { "Cache-Control": "no-store" } });
}
export async function POST(request: Request) {
  if (!(await requireOwnerAccess())) return error("Acesso não autorizado.", 401);
  let body: { profile?: Profile; revision?: number };
  try {
    const raw = await request.text();
    if (raw.length > 150000) return error("Cadastro muito grande.");
    body = JSON.parse(raw);
  } catch { return error("Cadastro inválido."); }
  if (!body || !body.profile || !Number.isSafeInteger(body.revision) || Number(body.revision) < 0) return error("Cadastro inválido.");
  const result = await saveProfile(body.profile, body.revision!);
  if ("conflict" in result) return error("O perfil mudou em outra janela. Recarregue antes de salvar.", 409);
  if ("invalid" in result) return error("Confira os dados. O início de uma recorrência existente não pode ser alterado. Novas recorrências podem começar até 24 meses atrás.");
  return Response.json(result);
}
