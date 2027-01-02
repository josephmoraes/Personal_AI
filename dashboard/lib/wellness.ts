import { financeToday, validDate } from "./finance";
import type { NotificationDraft } from "./notification-rules";

export type Exercise = { id: string; name: string; sets: number; reps: number };
export type WorkoutPlan = { id: string; name: string; goal: string; days: number[]; time: string; remind: boolean; exercises: Exercise[] };
export type Habit = { id: string; name: string; days: number[]; target: number; unit: string; time: string; remind: boolean };
export type MealPlan = { id: string; name: string; days: number[]; time: string; remind: boolean };
export type Wellness = {
  plans: WorkoutPlan[]; restDays: number[]; habits: Habit[]; meals: MealPlan[];
  water: { goalMl: number; time: string; remind: boolean };
  sleep: { bed: string; wake: string; remind: boolean };
};
export type LogKind = "workout" | "habit" | "water" | "sleep" | "meal";
export type WorkoutResult = { planId: string; planName: string; exercises: { name: string; sets: number; reps: number; loadKg: number }[] };
export type LogValue = WorkoutResult | { habitId: string; amount: number } | { ml: number } |
  { bed: string; wake: string; quality: number } | { mealId: string; name: string; notes: string };
export type WellnessLog = { id: string; kind: LogKind; date: string; value: LogValue };
export const emptyWellness = (): Wellness => ({
  plans: [], restDays: [], habits: [], meals: [], water: { goalMl: 0, time: "", remind: false },
  sleep: { bed: "", wake: "", remind: false }
});
const text = (v: unknown, max = 120): v is string => typeof v === "string" && v.trim().length > 0 && v.trim().length <= max;
const clock = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const integer = (v: unknown, max: number, min = 1): v is number => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
const id = (v: unknown): v is string => typeof v === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(v);
const days = (v: unknown, allowEmpty = false): v is number[] => Array.isArray(v) && (allowEmpty || v.length > 0) &&
  new Set(v).size === v.length && v.every(d => integer(d, 6, 0));
const rows = <T extends { id: string }>(v: T[], check: (row: T) => boolean, max = 60) =>
  Array.isArray(v) && v.length <= max && v.every(r => r && typeof r === "object" && id(r.id) && check(r)) &&
  new Set(v.map(r => r.id)).size === v.length;
const timing = (v: { time: string; remind: boolean }) => typeof v.remind === "boolean" && (clock(v.time) || v.time === "" && !v.remind);
export function validWellness(w: Wellness) {
  if (!w || typeof w !== "object" || !w.water || !w.sleep) return false;
  return rows(w.plans, p => text(p.name) && text(p.goal) && days(p.days) && timing(p) &&
    Array.isArray(p.exercises) && p.exercises.length > 0 && rows(p.exercises, e => text(e.name) && integer(e.sets, 100) && integer(e.reps, 1000), 100)) &&
    days(w.restDays, true) && !w.plans.some(p => p.days.some(d => w.restDays.includes(d))) &&
    rows(w.habits, h => text(h.name) && days(h.days) && integer(h.target, 100000) && text(h.unit, 30) && timing(h)) &&
    rows(w.meals, m => text(m.name) && days(m.days) && timing(m)) &&
    integer(w.water.goalMl, 20000, 0) && timing(w.water) && (!w.water.remind || w.water.goalMl > 0) &&
    typeof w.sleep.remind === "boolean" && (clock(w.sleep.bed) || w.sleep.bed === "" && !w.sleep.remind) &&
    (clock(w.sleep.wake) || w.sleep.wake === "");
}
export function validLog(log: WellnessLog, today = financeToday()) {
  if (!log || typeof log.id !== "string" || !/^[a-zA-Z0-9_-]{1,160}$/.test(log.id) || !validDate(log.date) || log.date > today || !log.value || typeof log.value !== "object") return false;
  const v = log.value;
  switch (log.kind) {
    case "workout": return "planId" in v && id(v.planId) && text(v.planName) && Array.isArray(v.exercises) &&
      v.exercises.length > 0 && v.exercises.length <= 100 && v.exercises.every(e => e && text(e.name) &&
      integer(e.sets, 100) && integer(e.reps, 1000) && typeof e.loadKg === "number" && Number.isFinite(e.loadKg) && e.loadKg >= 0 && e.loadKg <= 2000);
    case "habit": return "habitId" in v && id(v.habitId) && integer(v.amount, 100000, 0);
    case "water": return "ml" in v && integer(v.ml, 100000, 0);
    case "sleep": return "bed" in v && clock(v.bed) && clock(v.wake) && integer(v.quality, 5);
    case "meal": return "mealId" in v && id(v.mealId) && text(v.name) && typeof v.notes === "string" && v.notes.length <= 1000;
    default: return false;
  }
}
export function logKey(log: WellnessLog) {
  if (log.kind === "sleep" || log.kind === "water") return `${log.kind}-${log.date}`;
  if (log.kind === "habit" && "habitId" in log.value) return `habit-${log.value.habitId}-${log.date}`;
  if (log.kind === "meal" && "mealId" in log.value) return `meal-${log.value.mealId}-${log.date}`;
  return log.id;
}
export function sleepMinutes(bed: string, wake: string) {
  if (!clock(bed) || !clock(wake)) return 0;
  const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  return (minutes(wake) - minutes(bed) + 1440) % 1440;
}
export function weekday(date: string) { return new Date(date + "T12:00:00Z").getUTCDay(); }
export function dailyWellness(w: Wellness, logs: WellnessLog[], date: string) {
  const today = logs.filter(l => l.date === date);
  const day = weekday(date);
  const water = today.find(l => l.kind === "water" && "ml" in l.value);
  return {
    plans: w.plans.filter(p => p.days.includes(day)), habits: w.habits.filter(h => h.days.includes(day)),
    meals: w.meals.filter(m => m.days.includes(day)), rest: w.restDays.includes(day),
    water: water && "ml" in water.value ? water.value.ml : 0, logs: today
  };
}
/** Only explicitly enabled reminders are included, once per scheduled day. */
export function wellnessDrafts(w: Wellness, logs: WellnessLog[], now: Date): NotificationDraft[] {
  const date = financeToday(now);
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const minute = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const current = minute(parts), today = dailyWellness(w, logs, date), result: NotificationDraft[] = [];
  function add(key: string, title: string, time: string, detail: string) {
    if (!clock(time) || current < minute(time) || current - minute(time) > 30) return;
    result.push({ id: `wellness:${key}:${date}`, kind: "agenda", title, detail: `${detail} · ${time}`, page: "Bem-estar" });
  }
  for (const p of today.plans) if (p.remind && !today.logs.some(l => l.kind === "workout" && "planId" in l.value && l.value.planId === p.id)) add("workout:" + p.id, p.name, p.time, "Treino planejado");
  for (const h of today.habits) if (h.remind && !today.logs.some(l => l.kind === "habit" && "habitId" in l.value && l.value.habitId === h.id && l.value.amount >= h.target)) add("habit:" + h.id, h.name, h.time, "Hábito planejado");
  for (const m of today.meals) if (m.remind && !today.logs.some(l => l.kind === "meal" && "mealId" in l.value && l.value.mealId === m.id)) add("meal:" + m.id, m.name, m.time, "Refeição planejada");
  if (w.water.remind && today.water < w.water.goalMl) add("water", "Água", w.water.time, "Confira sua meta de hidratação");
  if (w.sleep.remind) add("sleep", "Horário de dormir", w.sleep.bed, "Prepare-se para descansar");
  return result;
}
