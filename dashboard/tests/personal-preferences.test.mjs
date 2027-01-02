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
const { personalPreferences, comparePreferredTasks, parsePreferenceRequest, describePreferences } =
  await import(await moduleUrl("../lib/personal-preferences.ts", { "./task-priority": priority }));

test("valida preferências e limita memórias", () => {
  assert.deepEqual(personalPreferences({ focusMinutes: -1, preferredCategory: "x", memories: ["  A ", "A", null] }),
    { focusMinutes: 120, preferredCategory: "", responseStyle: "detailed", memories: ["A"] });
  assert.equal(personalPreferences({ memories: Array.from({ length: 50 }, (_, i) => String(i)) }).memories.length, 30);
});
test("preferência só desempata tarefas de mesma urgência e prazo", () => {
  const now = Date.parse("2027-01-01T15:00:00Z");
  const a = { id: "a", category: "Pessoal", importance: "normal" };
  const b = { id: "b", category: "Trabalho", importance: "normal" };
  assert.ok(comparePreferredTasks(a, b, now, "Trabalho") > 0);
  assert.ok(comparePreferredTasks({ ...a, dueAt: "2027-01-01T14:00:00Z" }, b, now, "Trabalho") < 0);
});
test("reconhece somente comandos explícitos de memória", () => {
  assert.deepEqual(parsePreferenceRequest("Guarde na memória: Prefiro manhãs"), { type: "save", memory: "Prefiro manhãs" });
  assert.deepEqual(parsePreferenceRequest("O que você lembra sobre mim?"), { type: "list" });
  assert.equal(parsePreferenceRequest("Anote comprar pão"), null);
  assert.match(describePreferences(personalPreferences({ memories: ["Prefiro manhãs"] })), /Prefiro manhãs/);
});
