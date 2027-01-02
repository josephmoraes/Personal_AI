import { financeToday, money, shiftDate, validDate, type FinanceEntry } from "./finance";
import type { SummaryItem, SummarySchedule } from "./daily-summary";

export type NotificationKind = "task" | "agenda" | "finance" | "insight" | "focus";
export type NotificationPage = "Hoje" | "Alarmes" | "Financeiro" | "Bem-estar";
export type NotificationDraft = {
  id: string; kind: NotificationKind; title: string; detail: string; page: NotificationPage;
};
export type NotificationRecord = NotificationDraft & { createdAt: string; readAt: string | null };
type NotificationSchedule = SummarySchedule & { lastStatus?: string; lastRunAt?: string | null };
const key = (...parts: string[]) => parts.map(encodeURIComponent).join(":");

/** Stable keys prevent repeated polling from generating duplicate history entries. */
export function notificationDrafts(items: SummaryItem[], schedules: NotificationSchedule[], entries: FinanceEntry[], now: Date): NotificationDraft[] {
  const result: NotificationDraft[] = [];
  const current = now.getTime(), today = financeToday(now), limit = shiftDate(today, 3);
  const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
  const format = (value: string) => clock.format(new Date(value));
  for (const item of items) {
    if (item.status !== "open") continue;
    const due = item.dueAt ? Date.parse(item.dueAt) : NaN;
    if (item.type === "task" && Number.isFinite(due) && due <= current + 86400000) {
      const stage = due < current ? "overdue" : "soon";
      result.push({ id: key("task", item.id, item.dueAt!, stage), kind: "task", title: item.title,
        detail: `${stage === "overdue" ? "Prazo vencido" : "Prazo nas próximas 24 horas"} · ${format(item.dueAt!)}`, page: "Hoje" });
    } else if (item.type === "task" && item.importance === "high" && !Number.isFinite(due)) {
      result.push({ id: key("insight", item.id, "high"), kind: "insight", title: `Prioridade alta · ${item.title}`,
        detail: "Tarefa marcada como importante e sem prazo. Avalie quando realizá-la.", page: "Hoje" });
    }
    if (["event", "reminder"].includes(item.type) && Number.isFinite(due) && due >= current && due <= current + 7200000) {
      result.push({ id: key("agenda", item.id, item.dueAt!), kind: "agenda", title: item.title,
        detail: `Compromisso ou lembrete · ${format(item.dueAt!)}`, page: "Alarmes" });
    }
  }
  for (const schedule of schedules) {
    if (schedule.action && !["alarm", "notify_owner"].includes(schedule.action)) continue;
    const ringing = schedule.lastStatus === "ringing" && !!schedule.lastRunAt;
    const occurrence = ringing ? schedule.lastRunAt : schedule.nextRunAt;
    const due = occurrence ? Date.parse(occurrence) : NaN;
    if ((!schedule.enabled && !ringing) || !Number.isFinite(due) || (!ringing && (due < current || due > current + 7200000))) continue;
    result.push({ id: key("schedule", schedule.id, occurrence!, ringing ? "ringing" : "soon"), kind: "agenda", title: schedule.title,
      detail: `${ringing ? "Alarme disparado" : "Alarme ou lembrete próximo"} · ${format(occurrence!)}`, page: "Alarmes" });
  }
  for (const entry of entries) {
    if (entry.kind !== "bill" || entry.paidAt || !validDate(entry.date) || entry.date > limit) continue;
    const stage = entry.date < today ? "overdue" : "soon";
    result.push({ id: key("bill", entry.id, entry.date, stage), kind: "finance", title: entry.title,
      detail: `${money(entry.amountCents)} · ${stage === "overdue" ? "Conta vencida" : "Vencimento próximo"} em ${entry.date.split("-").reverse().join("/")}. Consta como não paga.`, page: "Financeiro" });
  }
  return result;
}
