import { compareTasks } from "./task-priority";

export type SummaryItem = {
  id: string; type: string; title: string; status: string; dueAt?: string | null;
  importance?: string | null; pinned?: boolean; completedAt?: string | null; updatedAt?: string; category?: string;
};
export type SummaryPeriod = "morning" | "evening";
export type SummarySchedule = { id: string; title: string; enabled: boolean; nextRunAt?: string | null; schedule?: string; action?: string };
const zone = "America/Sao_Paulo";
const dateFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });

function localDate(date: Date) {
  const parts = dateFormatter.formatToParts(date);
  const part = (type: string) => parts.find(p => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
function dateOf(value?: string | null) {
  const timestamp = value ? Date.parse(value) : NaN;
  return Number.isFinite(timestamp) ? localDate(new Date(timestamp)) : null;
}
export function defaultSummaryPeriod(now: Date): SummaryPeriod {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }).format(now));
  return hour >= 18 ? "evening" : "morning";
}

export function buildDailySummary(items: SummaryItem[], now: Date, schedules: SummarySchedule[] = []) {
  const today = localDate(now);
  const following = new Date(today + "T12:00:00Z");
  following.setUTCDate(following.getUTCDate() + 1);
  const tomorrow = following.toISOString().slice(0, 10);
  const tasks = items.filter(item => item.type === "task" && item.status !== "archived");
  const pending = tasks.filter(item => item.status === "open").sort((a, b) => compareTasks(a, b, now.getTime()));
  const completed = tasks.filter(item => item.status === "done" && dateOf(item.completedAt) === today);
  const untracked = tasks.some(item => item.status === "done" && !dateOf(item.completedAt));
  const scheduled: SummaryItem[] = [];
  for (const schedule of schedules) {
    if (!schedule.enabled || !dateOf(schedule.nextRunAt) || (schedule.action && !["alarm", "notify_owner"].includes(schedule.action))) continue;
    scheduled.push({ id: "schedule:" + schedule.id, title: schedule.title, type: "reminder", status: "open", dueAt: schedule.nextRunAt });
    const daily = schedule.schedule?.match(/^daily:([01]\d|2[0-3]):([0-5]\d)$/);
    if (daily && dateOf(schedule.nextRunAt)! <= today) {
      scheduled.push({ id: "schedule-next:" + schedule.id, title: schedule.title, type: "reminder", status: "open", dueAt: `${tomorrow}T${daily[1]}:${daily[2]}:00-03:00` });
    }
  }
  const events = [...items, ...scheduled].filter(item => (item.type === "event" || item.type === "reminder") && item.status === "open" && dateOf(item.dueAt))
    .sort((a, b) => Date.parse(a.dueAt!) - Date.parse(b.dueAt!));
  const remainingToday = events.filter(item => dateOf(item.dueAt) === today && Date.parse(item.dueAt!) >= now.getTime());
  const nextDay = events.filter(item => dateOf(item.dueAt) === tomorrow);
  const notes = items.filter(item => item.type === "note" && item.pinned && item.status !== "archived")
    .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  const overdue = pending.filter(item => item.dueAt && Number.isFinite(Date.parse(item.dueAt)) && Date.parse(item.dueAt) < now.getTime());
  return { today, tomorrow, pending, completed, untracked, remainingToday, nextDay, notes, overdue };
}
