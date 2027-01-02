import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../lib/finance.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const finance = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
const now = new Date("2026-12-30T18:00:00Z");

test("valores em reais são convertidos para centavos inteiros", () => {
  assert.equal(finance.parseMoney("R$ 1.234,56"), 123456);
  assert.equal(finance.parseMoney("45,90"), 4590);
  assert.equal(finance.parseMoney("45.9"), 4590);
  assert.equal(finance.parseMoney("1.234"), 123400);
  for (const value of ["0", "-45", "abc", "1,234", ""]) assert.equal(finance.parseMoney(value), null);
});

test("datas são validadas e usam o dia de São Paulo", () => {
  assert.equal(finance.validDate("2026-02-30"), false);
  assert.equal(finance.validDate("2024-02-29"), true);
  assert.equal(finance.financeToday(new Date("2026-12-31T01:00:00Z")), "2026-12-30");
  assert.equal(finance.shiftDate("2027-01-01", -1), "2026-12-31");
});

test("assistente interpreta receitas, despesas e pedidos de resumo", () => {
  assert.deepEqual(finance.parseFinanceMessage("Gastei R$ 45 no mercado hoje", now), {
    type: "entry", kind: "expense", title: "Mercado", category: "Alimentação", amountCents: 4500, date: "2026-12-30"
  });
  assert.deepEqual(finance.parseFinanceMessage("Recebi 1200 reais de salário ontem", now), {
    type: "entry", kind: "income", title: "Salário", category: "Receitas", amountCents: 120000, date: "2026-12-29"
  });
  assert.equal(finance.parseFinanceMessage("Resumo financeiro", now).type, "summary");
  assert.equal(finance.parseFinanceMessage("Gastei bastante", now).type, "invalid");
  assert.equal(finance.parseFinanceMessage("Como está meu dia?", now), undefined);
});

test("saldo considera contas no mês do pagamento e separa pendências", () => {
  const entries = [
    { kind: "income", amountCents: 100000, date: "2026-12-01" },
    { kind: "expense", amountCents: 10000, date: "2026-12-02" },
    { kind: "bill", amountCents: 20000, date: "2026-11-30", paidAt: "2026-12-03" },
    { kind: "bill", amountCents: 30000, date: "2026-12-20", paidAt: null },
    { kind: "bill", amountCents: 40000, date: "2026-12-25", paidAt: "2027-01-02" }
  ];
  assert.deepEqual(finance.monthlySummary(entries, "2026-12"), { income: 100000, expense: 30000, pending: 30000, balance: 70000 });
});
