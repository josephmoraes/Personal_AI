import { buildDailySummary, type SummaryItem, type SummarySchedule } from "./daily-summary";
import { financeToday, money, validDate, type FinanceEntry } from "./finance";
import { taskPriority } from "./task-priority";
import { comparePreferredTasks } from "./personal-preferences";

export type PersonalInsight = {
  id: string;
  label: string;
  title: string;
  description: string;
  attention: boolean;
  actionLabel: string;
  target: { kind: "task"; id: string } | { kind: "page"; page: "Alarmes" | "Financeiro" | "Notas" };
};

/** Recommendations are calculated locally from recorded data and never modify it. */
export function buildPersonalInsights(
  items: SummaryItem[], schedules: SummarySchedule[], entries: FinanceEntry[], now: Date,
  focus = false, preferredCategory = ""
): PersonalInsight[] {
  const summary = buildDailySummary(items, now, schedules);
  const candidates: { rank: number; insight: PersonalInsight }[] = [];
  const add = (rank: number, insight: PersonalInsight) => candidates.push({ rank, insight });
  const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  const today = financeToday(now);
  const time = (value: string) => clock.format(new Date(value));
  const task = [...summary.pending].sort((a, b) => comparePreferredTasks(a, b, now.getTime(), preferredCategory))[0];
  if (task) {
    const priority = taskPriority(task, now.getTime());
    const overdue = priority.due < now.getTime();
    const soon = priority.due <= now.getTime() + 86400000;
    add(overdue ? 100 : soon ? 75 : priority.level === "high" ? 60 : 25, {
      id: `task:${task.id}`, label: overdue ? "Prazo vencido" : soon ? "Prazo próximo" : "Tarefa prioritária",
      title: task.title,
      description: overdue ? `O prazo passou às ${time(task.dueAt!)} de ${new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(new Date(task.dueAt!))}. Revise esta tarefa primeiro.`
        : soon ? `Vence nas próximas 24 horas, às ${time(task.dueAt!)}. Reserve tempo para concluí-la.`
        : priority.level === "high" ? "A importância ou a proximidade do prazo coloca esta tarefa entre as prioridades."
        : "É a primeira tarefa aberta na ordem de prioridade. Avalie se vale avançar nela agora.",
      attention: overdue || soon, actionLabel: "Abrir tarefa", target: { kind: "task", id: task.id }
    });
  }
  const event = summary.remainingToday.find(item => Date.parse(item.dueAt!) - now.getTime() <= 7200000);
  if (event) add(85, {
    id: `event:${event.id}`, label: "Agenda próxima", title: event.title,
    description: `Está previsto para hoje às ${time(event.dueAt!)}. Confira seus alarmes e compromissos.`,
    attention: true, actionLabel: "Abrir alarmes", target: { kind: "page", page: "Alarmes" }
  });
  if (!focus) {
    const bill = entries.filter(entry => entry.kind === "bill" && !entry.paidAt && validDate(entry.date) && entry.date <= today)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))[0];
    if (bill) {
      const overdue = bill.date < today;
      add(overdue ? 95 : 80, {
        id: `bill:${bill.id}`, label: overdue ? "Conta vencida" : "Conta de hoje", title: bill.title,
        description: `${money(bill.amountCents)} ${overdue ? "com vencimento em " + bill.date.split("-").reverse().join("/") : "com vencimento hoje"}. Ainda consta como não paga.`,
        attention: true, actionLabel: "Abrir financeiro", target: { kind: "page", page: "Financeiro" }
      });
    }
    const note = summary.notes[0];
    if (note) add(15, {
      id: `note:${note.id}`, label: "Nota destacada", title: note.title,
      description: "Esta nota está fixada nos seus destaques. Revise quando tiver um momento livre.",
      attention: false, actionLabel: "Abrir notas", target: { kind: "page", page: "Notas" }
    });
  }
  return candidates.sort((a, b) => b.rank - a.rank).slice(0, 3).map(candidate => candidate.insight);
}
