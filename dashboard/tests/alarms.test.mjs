import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../lib/alarms.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const alarms = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
const now = new Date("2026-12-30T18:00:00Z");

test("preserva o horário solicitado em português", () => {
  const result = alarms.parseReminderRequest("Me lembra amanhã às 14h30 de pagar a internet", now);
  assert.equal(result.title, "pagar a internet");
  assert.equal(result.dueAt.toISOString(), "2026-12-31T17:30:00.000Z");
});

test("aceita horário após o título e rejeita horários inválidos ou passados", () => {
  const result = alarms.parseReminderRequest("Me lembra de estudar amanhã às 08:15", now);
  assert.equal(result.title, "estudar");
  assert.equal(result.dueAt.toISOString(), "2026-12-31T11:15:00.000Z");
  assert.equal(alarms.parseReminderRequest("Me lembra hoje às 10h de estudar", now), null);
  assert.equal(alarms.parseReminderRequest("Me lembra amanhã às 25h de estudar", now), null);
});

test("não interpreta mensagens comuns como lembretes", () => {
  assert.equal(alarms.parseReminderRequest("Como está meu dia?", now), undefined);
});

test("alarmes permanecem locais mesmo quando solicitados pelo WhatsApp", () => {
  assert.equal(alarms.parseAlarmRequest("Crie um alarme às 14h30").target, "dashboard");
  assert.equal(alarms.parseAlarmRequest("Crie um alarme às 14h30 pelo WhatsApp").target, "dashboard");
});

test("alarme diário avança para o dia seguinte após o horário", () => {
  assert.equal(alarms.nextDaily("daily:14:30", now).toISOString(), "2026-12-31T17:30:00.000Z");
});
