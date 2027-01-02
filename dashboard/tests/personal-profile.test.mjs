import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function compiled(path, replacements = {}) {
  let source = await readFile(new URL(path, import.meta.url), "utf8");
  for (const [from, to] of Object.entries(replacements)) source = source.replaceAll(from, to);
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return "data:text/javascript;base64," + Buffer.from(js).toString("base64");
}
const financeUrl = await compiled("../lib/finance.ts");
const p = await import(await compiled("../lib/personal-profile.ts", { '"./finance"': JSON.stringify(financeUrl) }));
const f = await import(financeUrl);
const rule = (overrides = {}) => ({ id: "salary", title: "Salário", kind: "income", amountCents: 300000,
  startDate: "2026-01-31", count: 0, active: true, cardId: "", ...overrides });
const today = "2026-03-15";

test("valida perfil e referências de cartão", () => {
  const profile = { ...p.emptyProfile(), openingDate: today, accounts: [{ id: "a", name: "Conta", openingCents: -500 }],
    cards: [{ id: "c", name: "Cartão", closingDay: 25, dueDay: 5 }],
    rules: [rule(), rule({ id: "b", kind: "bill", cardId: "c" })],
    routines: [{ id: "r", title: "Trabalho", days: [1, 2], start: "09:00", end: "18:00" }] };
  assert.equal(p.validProfile(profile, today), true);
  assert.equal(p.validProfile({ ...profile, cards: [] }, today), false);
  assert.equal(p.validProfile({ ...profile, routines: [{ ...profile.routines[0], end: "08:00" }] }, today), false);
  assert.equal(p.validProfile({ ...profile, openingDate: "2026-03-16" }, today), false);
  assert.equal(p.validProfile({ ...profile, rules: [rule(), rule()] }, today), false);
  assert.equal(p.validProfile({ ...profile, accounts: [null] }, today), false);
});
test("recorrências preservam dia original, parcelas e pausa", () => {
  assert.equal(p.monthlyDate("2026-01-31", 1), "2026-02-28");
  assert.equal(p.monthlyDate("2026-01-31", 2), "2026-03-31");
  assert.deepEqual(p.occurrencesThrough(rule({ count: 2 }), "2026-05-01").map(x => x.date), ["2026-01-31", "2026-02-28"]);
  assert.equal(p.occurrencesThrough(rule({ active: false }), today).length, 0);
  assert.deepEqual(p.occurrencesThrough(rule({ activeFrom: "2026-03-01" }), "2026-04-30").map(x => x.date), ["2026-03-31", "2026-04-30"]);
  assert.equal(p.occurrenceId("salary", "2026-02-28"), p.occurrenceId("salary", "2026-02-01"));
});
test("cartão calcula vencimento e distribui centavos das parcelas", () => {
  assert.equal(p.cardFirstDue("2026-03-10", { closingDay: 15, dueDay: 5 }), "2026-04-05");
  assert.equal(p.cardFirstDue("2026-03-16", { closingDay: 15, dueDay: 5 }), "2026-05-05");
  assert.equal(p.cardFirstDue("2026-02-28", { closingDay: 31, dueDay: 30 }), "2026-03-30");
  const installment = rule({ kind: "bill", count: 3, amountCents: 3333, totalCents: 10000 });
  assert.deepEqual([0, 1, 2].map(i => p.ruleAmount(installment, i)), [3334, 3333, 3333]);
  assert.equal(p.validProfile({ ...p.emptyProfile(), rules: [installment] }, today), true);
});
test("rotina de hoje respeita dia da semana e horário", () => {
  const routines = [{ id: "1", title: "Tarde", days: [1], start: "14:00", end: "" },
    { id: "2", title: "Manhã", days: [1], start: "08:00", end: "" },
    { id: "3", title: "Domingo", days: [0], start: "08:00", end: "" }];
  assert.deepEqual(p.routineForDay(routines, "2026-03-16").map(r => r.id), ["2", "1"]);
});
test("previsão separa realizado e previsto sem duplicar ocorrências", () => {
  const profile = { ...p.emptyProfile(), openingDate: "2026-03-01",
    accounts: [{ id: "a", name: "Conta", openingCents: 100000 }],
    rules: [rule({ startDate: "2026-03-20" }), rule({ id: "rent", kind: "bill", amountCents: 100000, startDate: "2026-03-25" })] };
  const entries = [
    { id: "paid", kind: "expense", date: "2026-03-03", amountCents: 10000 },
    { id: "rec:salary:2026-03", kind: "income", date: "2026-03-20", amountCents: 300000, expected: true },
  ];
  const forecast = p.profileForecast(profile, entries, ["rec:salary:2026-03"], today, 2);
  assert.equal(forecast.current, 90000);
  assert.deepEqual(forecast.rows[0], { month: "2026-03", income: 300000, expense: 100000, balance: 290000 });
  assert.equal(f.monthlySummary(entries, "2026-03").income, 0);
  assert.equal(p.profileForecast(p.emptyProfile(), [], [], today), null);
});
