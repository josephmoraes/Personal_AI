export const importanceLevels = ["low", "normal", "high"] as const;
export type TaskImportance = typeof importanceLevels[number];
export type PriorityLevel = "low" | "medium" | "high";

export function validImportance(value: unknown): value is TaskImportance {
  return typeof value === "string" && (importanceLevels as readonly string[]).includes(value);
}

export function taskPriority(task: { importance?: string | null; dueAt?: string | null }, now: number) {
  const importance = validImportance(task.importance) ? task.importance : "normal";
  const due = task.dueAt ? Date.parse(task.dueAt) : NaN;
  const hours = Number.isFinite(due) ? (due - now) / 3600000 : Infinity;
  const urgency = hours < 0 ? 150 : hours <= 24 ? 50 : hours <= 72 ? 30 : hours <= 168 ? 10 : 0;
  const score = urgency + (importance === "high" ? 50 : importance === "normal" ? 20 : 0);
  const level: PriorityLevel = score >= 50 ? "high" : score >= 20 ? "medium" : "low";
  const reason = hours < 0 ? "Prazo vencido" : hours <= 24 ? "Vence em até 24 h" :
    hours <= 72 ? "Vence em até 3 dias" : hours <= 168 ? "Vence em até 7 dias" :
    importance === "high" ? "Importância alta" : importance === "low" ? "Importância baixa" : "Importância normal";
  return { score, level, reason, due: Number.isFinite(due) ? due : Infinity };
}

export function compareTasks(
  a: { id: string; importance?: string | null; dueAt?: string | null },
  b: { id: string; importance?: string | null; dueAt?: string | null },
  now: number
) {
  const first = taskPriority(a, now), second = taskPriority(b, now);
  return second.score - first.score || (first.due < second.due ? -1 : first.due > second.due ? 1 : 0) || a.id.localeCompare(b.id);
}
