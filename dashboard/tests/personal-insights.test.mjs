import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function moduleUrl(path, imports = {}) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  let js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const [name, url] of Object.entries(imports)) js = js.replace(JSON.stringify(name), JSON.stringify(url));
  return "data:text/javascript;base64," + Buffer.from(js).toString("base64");
}
const priority = await moduleUrl("../lib/task-priority.ts");
const finance = await moduleUrl("../lib/finance.ts");
const summary = await moduleUrl("../lib/daily-summary.ts", { "./task-priority": priority });
const preferences = await moduleUrl("../lib/personal-preferences.ts", { "./task-priority": priority });
const url = await moduleUrl("../lib/personal-insights.ts", { "./task-priority": priority, "./finance": finance, "./daily-summary": summary, "./personal-preferences": preferences });
const { buildPersonalInsights } = await import(url);
const now = new Date("2027-01-01T15:00:00Z");
const item = (id, type, extra = {}) => ({ id, type, title: id, status: "open", ...extra });
const bill = (id, date, extra = {}) => ({ id, title: id, kind: "bill", date, amountCents: 12000, paidAt: null, ...extra });

test("prioriza dados reais e oferece destinos para cada sugestão", () => {
  const items = [item("t", "task", { dueAt: "2027-01-01T14:00:00Z" }),
    item("e", "event", { dueAt: "2027-01-01T16:00:00Z" }), item("n", "note", { pinned: true })];
  const result = buildPersonalInsights(items, [], [bill("b", "2026-12-31")], now);
  assert.deepEqual(result.map(x => x.id), ["task:t", "bill:b", "event:e"]);
  assert.deepEqual(result[0].target, { kind: "task", id: "t" });
  assert.match(result[1].description, /não paga/);
});

test("ignora contas pagas ou futuras, tarefas concluídas e alarmes desativados", () => {
  const result = buildPersonalInsights([item("t", "task", { status: "done" })],
    [{ id: "s", title: "Alarme", enabled: false, nextRunAt: "2027-01-01T16:00:00Z" }],
    [bill("p", "2026-12-30", { paidAt: "2026-12-30" }), bill("f", "2027-01-02"), bill("bad", "2027-02-31")], now);
  assert.deepEqual(result, []);
});

test("considera notas fixadas e respeita modo foco", () => {
  const items = [item("n", "note", { pinned: true }), item("a", "note", { pinned: true, status: "archived" })];
  assert.deepEqual(buildPersonalInsights(items, [], [], now).map(x => x.id), ["note:n"]);
  assert.deepEqual(buildPersonalInsights(items, [], [bill("b", "2027-01-01")], now, true), []);
});

test("considera alarmes ativos próximos e horário local", () => {
  const result = buildPersonalInsights([], [{ id: "s", title: "Reunião", enabled: true, action: "alarm", nextRunAt: "2027-01-01T16:00:00Z" }], [], now);
  assert.equal(result[0].id, "event:schedule:s");
  assert.match(result[0].description, /13:00/);
});
