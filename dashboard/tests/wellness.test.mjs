import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function compiled(path, replacements = {}) {
  let source = await readFile(new URL(path, import.meta.url), "utf8");
  for (const [a, b] of Object.entries(replacements)) source = source.replaceAll(a, b);
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return "data:text/javascript;base64," + Buffer.from(js).toString("base64");
}
const finance = await compiled("../lib/finance.ts");
const w = await import(await compiled("../lib/wellness.ts", { '"./finance"': JSON.stringify(finance) }));
const date = "2026-03-16";
const settings = () => ({ ...w.emptyWellness(),
  plans: [{ id: "p", name: "Treino A", goal: "Condicionamento", days: [1], time: "18:00", remind: true,
    exercises: [{ id: "e", name: "Agachamento", sets: 3, reps: 10 }] }],
  habits: [{ id: "h", name: "Leitura", days: [1], target: 10, unit: "páginas", time: "09:00", remind: true }],
  meals: [{ id: "m", name: "Almoço", days: [1], time: "12:00", remind: true }],
  water: { goalMl: 2000, time: "10:00", remind: true }, sleep: { bed: "23:00", wake: "07:00", remind: true }
});
test("valida fichas, dias de descanso e lembretes", () => {
  const s = settings();
  assert.equal(w.validWellness(s), true);
  assert.equal(w.validWellness({ ...s, restDays: [1] }), false);
  assert.equal(w.validWellness({ ...s, water: { goalMl: 0, time: "", remind: true } }), false);
  assert.equal(w.validWellness({ ...s, plans: [{ ...s.plans[0], exercises: [] }] }), false);
});
test("sono atravessa meia-noite e registros diários têm chave estável", () => {
  assert.equal(w.sleepMinutes("23:30", "07:00"), 450);
  assert.equal(w.sleepMinutes("inválido", "07:00"), 0);
  const log = { id: "test", kind: "habit", date, value: { habitId: "h", amount: 10 } };
  assert.equal(w.validLog(log, date), true);
  assert.equal(w.logKey(log), "habit-h-2026-03-16");
  assert.equal(w.validLog({ ...log, date: "2026-03-17" }, date), false);
  assert.equal(w.validLog({ ...log, value: { habitId: "h", amount: -1 } }, date), false);
});
test("lembretes são opt-in, respeitam o horário e evitam itens concluídos", () => {
  const now = new Date("2026-03-16T12:05:00Z");
  assert.deepEqual(w.wellnessDrafts(settings(), [], now).map(n => n.title), ["Leitura"]);
  const logs = [{ id: "h", kind: "habit", date, value: { habitId: "h", amount: 10 } }];
  assert.deepEqual(w.wellnessDrafts(settings(), logs, now), []);
  assert.deepEqual(w.wellnessDrafts(settings(), [], new Date("2026-03-16T13:00:00Z")).map(n => n.title), ["Água"]);
  assert.equal(w.dailyWellness(settings(), logs, date).habits.length, 1);
});
