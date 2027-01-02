import { desc, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { activities, assistantMessages, automations, bridgeCommands, financeEntries, personalItems } from "../../../db/schema";
import { financeToday, money, monthlySummary, parseFinanceMessage } from "../../../lib/finance";
import { FINANCE_OWNER, saveFinanceEntry } from "../../../lib/finance-store";
import { requireOwnerAccess } from "../../../lib/owner-auth";
import { alarmConfirmation, isAlarmRequest, parseAlarmRequest, parseReminderRequest } from "../../../lib/alarms";
import { describePreferences, parsePreferenceRequest } from "../../../lib/personal-preferences";
import { loadPersonalPreferences, savePersonalPreferences } from "../../../lib/preferences-store";

const uid = () => crypto.randomUUID();
const timestamp = () => new Date();

async function authorized() {
  return Boolean(await requireOwnerAccess());
}

async function saveReply(reply: string, created: null | { type: string; title: string }) {
  const db = getDb();
  await db.insert(assistantMessages).values({ id: uid(), userId: "owner", role: "assistant", content: reply, createdAt: timestamp() });
  if (created) await db.insert(activities).values({ id: uid(), kind: created.type, title: "Ação executada pelo assistente", detail: created.title, createdAt: timestamp() });
}

export async function GET(request: Request) {
  if (!(await authorized())) return Response.json({ error: "Acesso não autorizado" }, { status: 401 });
  const commandId = new URL(request.url).searchParams.get("commandId");
  if (!commandId) {
    const messages = await getDb().select().from(assistantMessages).where(eq(assistantMessages.userId,"owner")).orderBy(desc(assistantMessages.createdAt)).limit(60);
    return Response.json({ messages: messages.reverse() });
  }
  const [command] = await getDb().select().from(bridgeCommands).where(eq(bridgeCommands.id, commandId)).limit(1);
  if (!command) return Response.json({ error: "Solicitação não encontrada" }, { status: 404 });
  const result = command.result ? JSON.parse(command.result) : null;
  return Response.json({ status: command.status, attempts: command.attempts, transcript: result?.transcript || null, reply: result?.reply || null, error: result?.error || null });
}

export async function POST(request: Request) {
  if (!(await authorized())) return Response.json({ error: "Acesso não autorizado" }, { status: 401 });
  const local = request.headers.get("x-personal-ai-local-chat") === "1" && ["localhost", "127.0.0.1"].includes(new URL(request.url).hostname);
  const { message, audioBase64, localResult } = await request.json() as { message?: string; history?: Array<{ role: string; content: string }>; audioBase64?: string; mimeType?: string; localResult?: { reply?: string; transcript?: string; voice?: boolean } };
  const db = getDb();
  if (local && localResult) {
    const reply = typeof localResult.reply === "string" ? localResult.reply.slice(0, 12000).trim() : "";
    if (!reply) return Response.json({ error: "Resposta inválida." }, { status: 400 });
    if (localResult.voice) await db.insert(assistantMessages).values({ id: uid(), userId: "owner", role: "user", content: String(localResult.transcript || "Mensagem de voz").slice(0, 12000), createdAt: timestamp() });
    await saveReply(reply, null);
    return Response.json({ ok: true });
  }
  if (audioBase64) {
    if (audioBase64.length > 1_500_000) return Response.json({ error: "O áudio excedeu o limite de 20 segundos" }, { status: 413 });
    if (local) return Response.json({ local: true });
    return Response.json({error:"Transcrição local indisponível. Configure a IA no computador."},{status:503});
  }
  const text = message?.trim();
  if (!text) return Response.json({ error: "Escreva uma mensagem" }, { status: 400 });
  await db.insert(assistantMessages).values({ id: uid(), userId:"owner", role: "user", content: text, createdAt: timestamp() });
  let reply = "";
  let created: null | { type: string; title: string } = null;
  const task = text.match(/(?:crie|criar|adicione|adicionar) (?:uma )?tarefa(?: para)? (.+)/i);
  const note = text.match(/(?:anote|anotar|guarde|guardar)(?: que)? (.+)/i);
  const reminder = parseReminderRequest(text);
  const finance = parseFinanceMessage(text);
  const preferenceRequest = parsePreferenceRequest(text);

  if (preferenceRequest) {
    const preferences = await loadPersonalPreferences();
    if (preferenceRequest.type === "list") reply = describePreferences(preferences);
    else if (!preferenceRequest.memory || preferenceRequest.memory.length > 300) reply = "Informe uma memória de até 300 caracteres.";
    else if (preferences.memories.includes(preferenceRequest.memory)) reply = "Essa memória já está salva.";
    else if (preferences.memories.length >= 30) reply = "O limite de 30 memórias foi atingido. Gerencie os registros em Configurações.";
    else {
      await savePersonalPreferences({ ...preferences, memories: [...preferences.memories, preferenceRequest.memory] });
      reply = "Memória pessoal salva. Você pode removê-la em Configurações.";
    }
  } else if (finance !== undefined) {
    if (finance.type === "invalid") {
      reply = "Informe o valor e o motivo. Exemplo: Gastei R$ 45 no mercado hoje.";
    } else if (finance.type === "summary") {
      const entries = await db.select().from(financeEntries).where(eq(financeEntries.userId, FINANCE_OWNER));
      const summary = monthlySummary(entries, financeToday().slice(0, 7));
      const preferences = await loadPersonalPreferences();
      reply = preferences.responseStyle === "concise" ? `Saldo do mês: ${money(summary.balance)}. Contas pendentes: ${money(summary.pending)}.` :
        `Neste mês, você recebeu ${money(summary.income)}, gastou ${money(summary.expense)} e tem saldo de ${money(summary.balance)}. Contas pendentes do mês: ${money(summary.pending)}.`;
    } else {
      await saveFinanceEntry({ ...finance, paidAt: null, remind: false });
      reply = `Lancei ${money(finance.amountCents)} como ${finance.kind === "income" ? "receita" : "despesa"} em “${finance.title}”.`;
      created = { type: "finance", title: finance.title };
    }
  } else if (reminder !== undefined) {
    if (!reminder) {
      reply = "Informe um horário futuro. Exemplo: Me lembra amanhã às 14h30 de pagar a internet.";
    } else {
      const { title, dueAt } = reminder;
      await db.insert(personalItems).values({ id: uid(), userId: "owner", type: "reminder", title, content: "", status: "open", category: "Assistente", dueAt: dueAt.toISOString(), createdAt: timestamp(), updatedAt: timestamp() });
      const when = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(dueAt);
      reply = `Lembrete criado para ${when}: “${title}”.`;
      created = { type: "reminder", title };
    }
  } else if (isAlarmRequest(text)) {
    const alarm = parseAlarmRequest(text);
    if (!alarm) reply = "Claro. Para qual horário devo programar o alarme?";
    else {
      const createdAt = timestamp();
      await db.insert(automations).values({ id:uid(), userId:"owner", title:alarm.title, description:alarm.description, schedule:alarm.schedule, action:"alarm", target:alarm.target, nextRunAt:alarm.nextRunAt, lastRunAt:null, lastStatus:"never", runCount:0, enabled:true, createdAt, updatedAt:createdAt });
      reply = alarmConfirmation(alarm);
      created = { type: "alarm", title: alarm.title };
    }
  } else if (task) {
    const title = task[1].trim();
    await db.insert(personalItems).values({ id: uid(), userId:"owner", type: "task", title, content: "", status: "open", category: "Assistente", dueAt: null, createdAt: timestamp(), updatedAt: timestamp() });
    reply = `Tarefa criada: “${title}”.`;
    created = { type: "task", title };
  } else if (note) {
    const title = note[1].trim();
    await db.insert(personalItems).values({ id: uid(), userId:"owner", type: "note", title, content: title, status: "open", category: "Assistente", dueAt: null, createdAt: timestamp(), updatedAt: timestamp() });
    reply = `Anotei isso para você: “${title}”.`;
    created = { type: "note", title };
  }

  if (reply) {
    await saveReply(reply, created);
    return Response.json({ reply, created });
  }

  if (local) return Response.json({ local: true });

  return Response.json({error:"IA local indisponível. Abra a Astra no computador."},{status:503});
}
