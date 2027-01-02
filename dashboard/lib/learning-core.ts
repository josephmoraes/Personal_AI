import { newsTopics, type NewsTopic } from "./news-core";
import { preferredCategories, type PersonalPreferences } from "./personal-preferences";

export type LearningKind = "taskCategory" | "newsTopic";
export type LearningPreference = { kind: LearningKind; value: string };
export type LearningState = { enabled: boolean; approved: LearningPreference[]; dismissed: string[] };
export type LearningSignal = LearningPreference & { day: string };
export type LearningSuggestion = LearningPreference & { days: number };
export const learningId = (p: LearningPreference) => `${p.kind}:${p.value}`;
export const learningValues = (kind: LearningKind): readonly string[] => kind === "taskCategory" ? preferredCategories.filter(Boolean) : newsTopics.map(t => t.id);
export function validLearningPreference(value: unknown): value is LearningPreference {
  if (!value || typeof value !== "object") return false;
  const p = value as LearningPreference;
  return (p.kind === "taskCategory" || p.kind === "newsTopic") && typeof p.value === "string" && learningValues(p.kind).includes(p.value);
}
export function learningState(value: unknown): LearningState {
  const input = value && typeof value === "object" ? value as Partial<LearningState> : {};
  const approved = Array.isArray(input.approved) ? input.approved.filter(validLearningPreference) : [];
  const unique = [...new Map(approved.map(p => [learningId(p), { kind: p.kind, value: p.value }])).values()];
  return { enabled: input.enabled === true, approved: unique.slice(0, 12),
    dismissed: Array.isArray(input.dismissed) ? input.dismissed.filter((v): v is string => typeof v === "string").slice(0, 30) : [] };
}
export function learningSuggestions(state: LearningState, signals: LearningSignal[]): LearningSuggestion[] {
  if (!state.enabled) return [];
  const excluded = new Set([...state.approved.map(learningId), ...state.dismissed]);
  const groups = new Map<string, { preference: LearningPreference; days: Set<string> }>();
  for (const signal of signals) {
    if (!validLearningPreference(signal)) continue;
    const id = learningId(signal);
    if (excluded.has(id)) continue;
    const group = groups.get(id) || { preference: { kind: signal.kind, value: signal.value }, days: new Set<string>() };
    group.days.add(signal.day); groups.set(id, group);
  }
  return [...groups.values()].filter(g => g.days.size >= 3).map(g => ({ ...g.preference, days: g.days.size }))
    .sort((a, b) => b.days - a.days || learningId(a).localeCompare(learningId(b)));
}
export function effectiveCategory(preferences: PersonalPreferences, state: LearningState): PersonalPreferences["preferredCategory"] {
  if (preferences.preferredCategory || !state.enabled) return preferences.preferredCategory;
  const value = state.approved.find(p => p.kind === "taskCategory")?.value;
  return preferredCategories.find(c => c === value) || "";
}
export function learnedNewsTopics(state: LearningState): NewsTopic[] {
  if (!state.enabled) return [];
  return newsTopics.filter(t => state.approved.some(p => p.kind === "newsTopic" && p.value === t.id)).map(t => t.id);
}
