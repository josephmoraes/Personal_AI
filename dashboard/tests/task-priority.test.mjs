import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../lib/task-priority.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { taskPriority, compareTasks, validImportance } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
const now = Date.parse("2026-12-31T12:00:00Z");
const inHours = hours => new Date(now + hours * 3600000).toISOString();

test("prazo e importância determinam a prioridade", () => {
  assert.equal(taskPriority({ importance: "low", dueAt: inHours(-1) }, now).level, "high");
  assert.equal(taskPriority({ importance: "low", dueAt: inHours(24) }, now).level, "high");
  assert.equal(taskPriority({ importance: "normal", dueAt: inHours(48) }, now).level, "high");
  assert.equal(taskPriority({ importance: "high" }, now).level, "high");
  assert.equal(taskPriority({}, now).level, "medium");
  assert.equal(taskPriority({ importance: "low", dueAt: "inválido" }, now).level, "low");
  assert.equal(taskPriority({ dueAt: inHours(-1) }, now).reason, "Prazo vencido");
});

test("ordena por pontuação e desempata pelo prazo e identificador", () => {
  const tasks = [
    { id: "c", importance: "low" }, { id: "b", importance: "high" },
    { id: "a", importance: "high", dueAt: inHours(-1) }, { id: "d", importance: "normal" }
  ];
  assert.deepEqual(tasks.sort((a, b) => compareTasks(a, b, now)).map(t => t.id), ["a", "b", "d", "c"]);
  assert.ok(compareTasks({ id: "vencida", importance: "low", dueAt: inHours(-1) }, { id: "importante", importance: "high", dueAt: inHours(1) }, now) < 0);
  assert.equal(validImportance("urgent"), false);
  assert.equal(validImportance("high"), true);
});
