import { taskPriority } from "./task-priority";

export const focusDurations = [30, 60, 90, 120] as const;
export const preferredCategories = ["", "Pessoal", "Trabalho", "Estudos", "Outros"] as const;
export type PersonalPreferences = {
  focusMinutes: typeof focusDurations[number];
  preferredCategory: typeof preferredCategories[number];
  responseStyle: "concise" | "detailed";
  memories: string[];
};

export function personalPreferences(value: unknown): PersonalPreferences {
  const input = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const memories = Array.isArray(input.memories) ? input.memories.filter((v): v is string => typeof v === "string")
    .map(v => v.trim().slice(0, 300)).filter(Boolean) : [];
  return {
    focusMinutes: focusDurations.find(v => v === input.focusMinutes) ?? 120,
    preferredCategory: preferredCategories.find(v => v === input.preferredCategory) ?? "",
    responseStyle: input.responseStyle === "concise" ? "concise" : "detailed",
    memories: [...new Set(memories)].slice(0, 30)
  };
}

/** Category only breaks ties after urgency and importance have been considered. */
export function preferredTaskTie(a: { category?: string }, b: { category?: string }, preference: string) {
  if (!preference) return 0;
  return Number(b.category === preference) - Number(a.category === preference);
}

export function comparePreferredTasks(
  a: { id: string; category?: string; importance?: string | null; dueAt?: string | null },
  b: { id: string; category?: string; importance?: string | null; dueAt?: string | null },
  now: number, preference: string
) {
  const first = taskPriority(a, now), second = taskPriority(b, now);
  return second.score - first.score || (first.due < second.due ? -1 : first.due > second.due ? 1 : 0) ||
    preferredTaskTie(a, b, preference) || a.id.localeCompare(b.id);
}

export function describePreferences(preferences: PersonalPreferences) {
  const category = preferences.preferredCategory || "Sem preferência";
  const facts = preferences.memories.length ? preferences.memories.map(value => `• ${value}`).join("\n") : "Nenhuma memória pessoal salva.";
  return `Modo Foco: ${preferences.focusMinutes} minutos.\nCategoria preferida: ${category}.\nResumo financeiro: ${preferences.responseStyle === "concise" ? "curto" : "detalhado"}.\nMemórias pessoais\n${facts}`;
}

export function parsePreferenceRequest(text: string): { type: "list" } | { type: "save"; memory: string } | null {
  const input = text.trim();
  if (/^(?:quais (?:são )?minhas preferências|mostre (?:minhas preferências|suas memórias)|o que (?:você )?(?:lembra|sabe) sobre mim)[?.!]*$/iu.test(input)) return { type: "list" };
  const match = input.match(/^(?:guarde|salve) na mem[óo]ria\s*:\s*(.+)$/iu);
  return match ? { type: "save", memory: match[1].trim() } : null;
}
