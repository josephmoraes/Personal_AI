const TIME_ZONE = "America/Sao_Paulo";

function localParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(part => part.type === type)?.value || 0);
  return { year: value("year"), month: value("month"), day: value("day"), hour: value("hour"), minute: value("minute") };
}

function localDateAt(hours: number, minutes: number, dayOffset: number, after = new Date()) {
  const current = localParts(after);
  const day = new Date(Date.UTC(current.year, current.month - 1, current.day + dayOffset));
  const date = day.toISOString().slice(0, 10);
  return new Date(`${date}T${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00-03:00`);
}

export function nextDaily(schedule: string, after = new Date()) {
  const [hours, minutes] = schedule.replace("daily:", "").split(":").map(Number);
  let next = localDateAt(hours || 0, minutes || 0, 0, after);
  if (next.getTime() <= after.getTime()) next = localDateAt(hours || 0, minutes || 0, 1, after);
  return next;
}

export function scheduleFromInput(scheduleType: string, dailyTime: string, runAt: string) {
  if (scheduleType === "daily") {
    const time = /^([01]?\d|2[0-3]):([0-5]\d)$/.test(dailyTime) ? dailyTime : "09:00";
    return { schedule: `daily:${time}`, nextRunAt: nextDaily(`daily:${time}`) };
  }
  const nextRunAt = new Date(runAt);
  if (!Number.isFinite(nextRunAt.getTime())) throw new Error("Horário inválido");
  return { schedule: `once:${nextRunAt.toISOString()}`, nextRunAt };
}

export function isAlarmRequest(text: string) {
  return /\b(alarme|despertador|me acorde|acordar|despertar)\b/i.test(text);
}

export function parseAlarmRequest(text: string) {
  if (!isAlarmRequest(text)) return null;
  const timeMatch = text.match(/(?:às|as)\s*(\d{1,2})(?::|h)?(\d{2})?/i)
    || text.match(/\b(\d{1,2}):(\d{2})\b/)
    || text.match(/\b(\d{1,2})h(?:(\d{2}))?\b/i);
  if (!timeMatch) return null;
  const hours = Number(timeMatch[1]), minutes = Number(timeMatch[2] || 0);
  if (hours > 23 || minutes > 59) return null;
  const daily = /\b(todo dia|todos os dias|diariamente)\b/i.test(text);
  const tomorrow = /\bamanhã\b/i.test(text);
  const time = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  const quoted = text.match(/[“"]([^”"]+)[”"]/);
  const spoken = text.match(/(?:dizendo|falando|com (?:a )?mensagem)\s*:?\s*(.+)$/i);
  const message = (quoted?.[1] || spoken?.[1] || "Tá na hora de acordar").replace(/[.?!]+$/, "").trim();
  const nextRunAt = daily ? nextDaily(`daily:${time}`) : localDateAt(hours, minutes, tomorrow ? 1 : 0);
  const adjusted = !daily && !tomorrow && nextRunAt.getTime() <= Date.now() ? localDateAt(hours, minutes, 1) : nextRunAt;
  return {
    title: `Despertador ${time}`, description: message,
    schedule: daily ? `daily:${time}` : `once:${adjusted.toISOString()}`,
    nextRunAt: adjusted, target: "dashboard",
    daily, time, whatsappAlert: false,
  };
}

export function alarmConfirmation(alarm: NonNullable<ReturnType<typeof parseAlarmRequest>>) {
  const when = alarm.daily ? `todos os dias às ${alarm.time}` : `às ${alarm.time}`;
  return `Pronto. Vou te acordar ${when} dizendo: “${alarm.description}”.`;
}

export function parseReminderRequest(text: string, now = new Date()) {
  const request = text.match(/^(?:me\s+lembr[ae]|lembre-me|lembre)\s+(.+)$/iu);
  if (!request) return undefined;
  const body = request[1].trim().replace(/[.!?]+$/u, "");
  const time = "(hoje|amanh[ãa])(?:\u0020+(?:às|as)\u0020+(\\d{1,2})(?:h(\\d{2})?|:(\\d{2}))?)?";
  const leading = body.match(new RegExp(`^${time} +de +(.+)$`, "iu"));
  const trailing = body.match(new RegExp(`^(?:de +)?(.+?) +${time}$`, "iu"));
  const match = leading ?? trailing;
  if (!match) return null;
  const [, day, hour, hourMinutes, colonMinutes, rawTitle] = leading
    ? leading
    : [trailing![0], trailing![2], trailing![3], trailing![4], trailing![5], trailing![1]];
  const title = rawTitle.trim();
  const tomorrow = day.toLowerCase() !== "hoje";
  if (!title || title.length > 200 || (!tomorrow && !hour)) return null;
  const hours = Number(hour ?? 9);
  const minutes = Number(hourMinutes ?? colonMinutes ?? 0);
  if (hours > 23 || minutes > 59) return null;
  const dueAt = localDateAt(hours, minutes, tomorrow ? 1 : 0, now);
  return dueAt > now ? { title, dueAt } : null;
}
