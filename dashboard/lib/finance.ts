export type FinanceKind = "income" | "expense" | "bill";
export type FinanceEntry = {
  id: string; kind: FinanceKind; title: string; category: string; amountCents: number;
  date: string; paidAt: string | null; reminderId: string | null; expected?: boolean;
};
export type FinanceGoal = {
  id: string; title: string; targetCents: number; savedCents: number; targetDate: string | null;
};
export const MAX_CENTS = 1_000_000_000_000;
export const validCents = (value: unknown, allowZero = false): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= (allowZero ? 0 : 1) && value <= MAX_CENTS;

export function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function financeToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find(item => item.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function shiftDate(date: string, days: number) {
  const result = new Date(date + "T12:00:00Z");
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

export function parseMoney(value: string): number | null {
  let text = value.trim().replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(text)) text = text.replace(/\./g, "");
  if (!/^\d+(?:[,.]\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(/[,.]/);
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return validCents(cents) ? cents : null;
}

export const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

export function monthlySummary(entries: FinanceEntry[], month: string) {
  let income = 0, expense = 0, pending = 0;
  for (const entry of entries) {
    if (entry.kind === "bill") {
      if (entry.paidAt?.startsWith(month)) expense += entry.amountCents;
      else if (!entry.paidAt && entry.date.startsWith(month)) pending += entry.amountCents;
    } else if (!entry.expected && entry.date.startsWith(month)) {
      if (entry.kind === "income") income += entry.amountCents;
      else expense += entry.amountCents;
    }
  }
  return { income, expense, pending, balance: income - expense };
}

type FinanceIntent =
  | { type: "entry"; kind: "income" | "expense"; title: string; category: string; amountCents: number; date: string }
  | { type: "summary" }
  | { type: "invalid" };

export function parseFinanceMessage(text: string, now = new Date()): FinanceIntent | undefined {
  const input = text.trim().replace(/[.!?]+$/, "");
  if (/^(?:meu |o )?(?:saldo financeiro|resumo financeiro|resumo das finanças|saldo do mês)$/iu.test(input)) return { type: "summary" };
  const start = input.match(/^(gastei|paguei|recebi)\s+/iu);
  if (!start) return undefined;
  const match = input.match(/^(gastei|paguei|recebi)\s+(?:R\$\s*([\d.,]+)|([\d.,]+)\s+reais)\s+(.+)$/iu);
  if (!match) return { type: "invalid" };
  const amountCents = parseMoney(match[2] || match[3]);
  if (!amountCents) return { type: "invalid" };
  let title = match[4].trim();
  const relative = title.match(/\s+(hoje|ontem)$/iu);
  const date = shiftDate(financeToday(now), relative?.[1].toLowerCase() === "ontem" ? -1 : 0);
  if (relative) title = title.slice(0, relative.index).trim();
  title = title.replace(/^(?:no|na|nos|nas|em|de|do|da|com)\s+/iu, "").trim();
  if (!title || title.length > 120) return { type: "invalid" };
  const kind = match[1].toLowerCase() === "recebi" ? "income" : "expense";
  const category = kind === "income" ? "Receitas" : /mercado|supermercado|alimentação|comida|restaurante/iu.test(title) ? "Alimentação" :
    /uber|ônibus|gasolina|transporte/iu.test(title) ? "Transporte" : "Outros";
  return { type: "entry", kind, title: title[0].toLocaleUpperCase("pt-BR") + title.slice(1), category, amountCents, date };
}
