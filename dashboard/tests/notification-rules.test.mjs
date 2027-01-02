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
const finance = await moduleUrl("../lib/finance.ts");
const { notificationDrafts } = await import(await moduleUrl("../lib/notification-rules.ts", { "./finance": finance }));
const now = new Date("2027-01-01T15:00:00Z");
const item = (id, type, extra = {}) => ({ id, type, title: id, status: "open", ...extra });
const bill = (id, date, extra = {}) => ({ id, title: id, kind: "bill", date, amountCents: 1000, paidAt: null, ...extra });

test("gera chaves estáveis e distingue mudanças de prazo", () => {
  const items = [item("t", "task", { dueAt: "2027-01-01T16:00:00Z" })];
  const first = notificationDrafts(items, [], [], now);
  assert.deepEqual(first, notificationDrafts(items, [], [], now));
  assert.notEqual(first[0].id, notificationDrafts(items, [], [], new Date("2027-01-01T17:00:00Z"))[0].id);
});
test("ignora itens concluídos, contas pagas e alarmes desligados", () => {
  assert.deepEqual(notificationDrafts([item("t", "task", { status: "done", dueAt: "2026-12-30T15:00:00Z" })],
    [{ id: "s", title: "Alarme", enabled: false, nextRunAt: "2027-01-01T16:00:00Z" }],
    [bill("p", "2026-12-30", { paidAt: "2026-12-30" }), bill("f", "2027-02-01")], now), []);
});
test("inclui contas próximas, insights e alarmes em execução", () => {
  const result = notificationDrafts([item("t", "task", { importance: "high" })],
    [{ id: "s", title: "Alarme", enabled: false, lastStatus: "ringing", lastRunAt: "2027-01-01T15:00:00Z" }],
    [bill("b", "2027-01-03")], now);
  assert.deepEqual(result.map(n => n.kind), ["insight", "agenda", "finance"]);
});
