import { financeToday, validCents, validDate, type FinanceEntry } from "./finance";

export type Routine = { id: string; title: string; days: number[]; start: string; end: string };
export type Account = { id: string; name: string; openingCents: number };
export type Card = { id: string; name: string; closingDay: number; dueDay: number };
export type Rule = { id: string; title: string; kind: "income" | "bill"; amountCents: number; startDate: string; count: number; active: boolean; cardId: string; activeFrom?: string; totalCents?: number; remind?: boolean };
export type PersonalGoal = { id: string; title: string; targetDate: string; done: boolean };
export type Profile = { openingDate: string; reminderTime: string; routines: Routine[]; accounts: Account[]; cards: Card[]; rules: Rule[]; goals: PersonalGoal[] };
export const emptyProfile = (): Profile => ({ openingDate: "", reminderTime: "09:00", routines: [], accounts: [], cards: [], rules: [], goals: [] });
export const weekdays = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const time = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const label = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0 && v.trim().length <= 120;
const day = (v: unknown): v is number => Number.isInteger(v) && Number(v) >= 1 && Number(v) <= 31;
const idValid = (v: unknown): v is string => typeof v === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(v);
export function validProfile(p: Profile, today = financeToday()) {
  if (!p || typeof p !== "object" || !time(p.reminderTime) || (p.openingDate !== "" && (!validDate(p.openingDate) || p.openingDate > today))) return false;
  const arrays = [p.routines, p.accounts, p.cards, p.rules, p.goals];
  if (arrays.some(a => !Array.isArray(a) || a.length > 60 || a.some(x => !x || typeof x !== "object" || !idValid(x.id)) ||
    new Set(a.map(x => x.id)).size !== a.length)) return false;
  return p.routines.every(r => label(r.title) && time(r.start) && (!r.end || time(r.end) && r.end > r.start) &&
    Array.isArray(r.days) && r.days.length > 0 && new Set(r.days).size === r.days.length && r.days.every(d => Number.isInteger(d) && d >= 0 && d <= 6)) &&
    p.accounts.every(a => label(a.name) && Number.isSafeInteger(a.openingCents) && Math.abs(a.openingCents) <= 1_000_000_000_000) &&
    p.cards.every(c => label(c.name) && day(c.closingDay) && day(c.dueDay)) &&
    p.rules.every(r => label(r.title) && (r.kind === "income" || r.kind === "bill") && validCents(r.amountCents) &&
      validDate(r.startDate) && Number.isInteger(r.count) && r.count >= 0 && r.count <= 360 && typeof r.active === "boolean" &&
      (!r.activeFrom || validDate(r.activeFrom)) &&
      (r.remind === undefined || typeof r.remind === "boolean") &&
      (r.totalCents === undefined || r.kind === "bill" && r.count > 0 && validCents(r.totalCents) && r.totalCents >= r.count &&
        r.amountCents === Math.floor(r.totalCents / r.count)) &&
      (r.cardId === "" || r.kind === "bill" && p.cards.some(c => c.id === r.cardId))) &&
    p.goals.every(g => label(g.title) && (!g.targetDate || validDate(g.targetDate)) && typeof g.done === "boolean");
}

/** Monthly dates keep the original day, clamping short months to their last day. */
export function monthlyDate(start: string, offset: number) {
  const [y, m, d] = start.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + offset, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return first.toISOString().slice(0, 7) + "-" + String(Math.min(d, last)).padStart(2, "0");
}
/** A purchase on the closing day is included in that statement. */
export function cardFirstDue(purchase: string, card: Pick<Card, "closingDay" | "dueDay">) {
  if (!validDate(purchase) || !day(card.closingDay) || !day(card.dueDay)) return null;
  const month = purchase.slice(0, 7) + "-01";
  function onDay(base: string, offset: number, target: number) {
    const first = monthlyDate(base, offset);
    const last = new Date(Date.UTC(Number(first.slice(0, 4)), Number(first.slice(5, 7)), 0)).getUTCDate();
    return first.slice(0, 7) + "-" + String(Math.min(target, last)).padStart(2, "0");
  }
  let closing = onDay(month, 0, card.closingDay);
  if (purchase > closing) closing = onDay(month, 1, card.closingDay);
  const due = onDay(closing.slice(0, 7) + "-01", 0, card.dueDay);
  return due > closing ? due : onDay(closing.slice(0, 7) + "-01", 1, card.dueDay);
}
export const occurrenceId = (ruleId: string, date: string) => `rec:${ruleId}:${date.slice(0, 7)}`;
/** Distribute leftover cents across the first installments. */
export function ruleAmount(rule: Rule, index: number) {
  if (!rule.totalCents || !rule.count) return rule.amountCents;
  return rule.amountCents + Number(index < rule.totalCents % rule.count);
}
export function occurrencesThrough(rule: Rule, through: string, from?: string) {
  const result: { id: string; date: string; index: number }[] = [];
  if (!rule.active || !validDate(rule.startDate) || !validDate(through)) return result;
  const [sy, sm] = rule.startDate.split("-").map(Number);
  const [ey, em] = through.split("-").map(Number);
  let startIndex = 0;
  if (from) { const [fy, fm] = from.split("-").map(Number); startIndex = Math.max(0, (fy - sy) * 12 + fm - sm); }
  const end = Math.min((ey - sy) * 12 + em - sm, rule.count ? rule.count - 1 : 1199);
  for (let i = startIndex; i <= end && i < 1200; i++) {
    const date = monthlyDate(rule.startDate, i);
    if (date <= through && (!from || date >= from) && (!rule.activeFrom || date >= rule.activeFrom)) result.push({ id: occurrenceId(rule.id, date), date, index: i });
  }
  return result;
}
export function routineForDay(routines: Routine[], date: string) {
  const weekday = new Date(date + "T12:00:00Z").getUTCDay();
  return routines.filter(r => r.days.includes(weekday)).sort((a, b) => a.start.localeCompare(b.start));
}

export function profileForecast(profile: Profile, entries: FinanceEntry[], recorded: string[], today = financeToday(), months = 6) {
  if (!profile.openingDate || !profile.accounts.length) return null;
  const opening = profile.openingDate;
  let balance = profile.accounts.reduce((sum, a) => sum + a.openingCents, 0);
  const pending: { date: string; amount: number }[] = [];
  for (const e of entries) {
    const date = e.kind === "bill" ? e.paidAt || e.date : e.date;
    const planned = (e.kind === "bill" && !e.paidAt) || e.expected || date > today;
    if (planned) {
      if (date >= opening) pending.push({ date: date < today ? today : date, amount: e.kind === "income" ? e.amountCents : -e.amountCents });
    } else if (date >= opening && date <= today) balance += e.kind === "income" ? e.amountCents : -e.amountCents;
  }
  const known = new Set(recorded);
  const through = monthlyDate(today.slice(0, 7) + "-01", months) ;
  for (const rule of profile.rules) for (const item of occurrencesThrough(rule, through, today)) {
    const amount = ruleAmount(rule, item.index);
    if (!known.has(item.id)) pending.push({ date: item.date, amount: rule.kind === "income" ? amount : -amount });
  }
  const current = balance;
  const rows = [];
  for (let i = 0; i < months; i++) {
    const month = monthlyDate(today.slice(0, 7) + "-01", i).slice(0, 7);
    const items = pending.filter(p => p.date.startsWith(month));
    const income = items.reduce((s, p) => s + Math.max(0, p.amount), 0);
    const expense = items.reduce((s, p) => s + Math.max(0, -p.amount), 0);
    balance += income - expense;
    rows.push({ month, income, expense, balance });
  }
  return { current, rows };
}
