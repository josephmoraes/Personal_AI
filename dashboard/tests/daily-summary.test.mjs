import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function moduleUrl(path, replace = value => value) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return "data:text/javascript;base64," + Buffer.from(replace(js)).toString("base64");
}
const priority = await moduleUrl("../lib/task-priority.ts");
const url = await moduleUrl("../lib/daily-summary.ts", js => js.replace('"./task-priority"', JSON.stringify(priority)));
const { buildDailySummary, defaultSummaryPeriod } = await import(url);

test("período e datas seguem o horário de São Paulo", () => {
  assert.equal(defaultSummaryPeriod(new Date("2027-01-01T20:59:00Z")), "morning");
  assert.equal(defaultSummaryPeriod(new Date("2027-01-01T21:00:00Z")), "evening");
  assert.equal(buildDailySummary([], new Date("2027-01-01T01:00:00Z")).today, "2026-12-31");
});

test("resume tarefas, conclusões, notas e agenda com recorrências", () => {
  const now = new Date("2027-01-01T15:00:00Z");
  const items = [
    { id: "a", type: "task", title: "Vencida", status: "open", dueAt: "2027-01-01T11:00:00Z" },
    { id: "b", type: "task", title: "Importante", status: "open", importance: "high" },
    { id: "c", type: "task", title: "Feita", status: "done", completedAt: "2027-01-01T13:00:00Z" },
    { id: "d", type: "task", title: "Antiga", status: "done" },
    { id: "n", type: "note", title: "Nota", status: "open", pinned: true },
    { id: "e", type: "event", title: "Reunião", status: "open", dueAt: "2027-01-01T17:00:00Z" }
  ];
  const schedules = [
    { id: "s", title: "Alarme", enabled: true, action: "alarm", schedule: "daily:16:00", nextRunAt: "2027-01-01T19:00:00Z" },
    { id: "x", title: "Desligado", enabled: false, nextRunAt: "2027-01-02T15:00:00Z" }
  ];
  const result = buildDailySummary(items, now, schedules);
  assert.deepEqual(result.pending.map(x => x.id), ["a", "b"]);
  assert.deepEqual(result.completed.map(x => x.id), ["c"]);
  assert.equal(result.untracked, true);
  assert.deepEqual(result.remainingToday.map(x => x.id), ["e", "schedule:s"]);
  assert.deepEqual(result.nextDay.map(x => x.id), ["schedule-next:s"]);
  assert.deepEqual(result.notes.map(x => x.id), ["n"]);
  assert.equal(result.overdue.length, 1);
});
