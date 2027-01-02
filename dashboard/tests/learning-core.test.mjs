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
const preferences = await moduleUrl("../lib/personal-preferences.ts", { "./task-priority": priority });
const news = await moduleUrl("../lib/news-core.ts");
const core = await import(await moduleUrl("../lib/learning-core.ts", { "./personal-preferences": preferences, "./news-core": news }));
const prefs = await import(preferences);
const newsCore = await import(news);
const signal = (kind, value, day) => ({ kind, value, day });

test("aprendizado começa desligado e exige três dias distintos", () => {
  const signals = [signal("newsTopic", "ciencia", "1"), signal("newsTopic", "ciencia", "1"), signal("newsTopic", "ciencia", "2")];
  assert.equal(core.learningState({}).enabled, false);
  assert.deepEqual(core.learningSuggestions(core.learningState({ enabled: true }), signals), []);
  signals.push(signal("newsTopic", "ciencia", "3"));
  assert.equal(core.learningSuggestions(core.learningState({ enabled: true }), signals)[0].days, 3);
  assert.deepEqual(core.learningSuggestions(core.learningState({}), signals), []);
});
test("respeita sugestões dispensadas e preferências manuais", () => {
  const state = core.learningState({ enabled: true, approved: [{ kind: "taskCategory", value: "Trabalho" }, { kind: "newsTopic", value: "ciencia" }], dismissed: ["newsTopic:saude"] });
  assert.equal(core.effectiveCategory(prefs.personalPreferences({}), state), "Trabalho");
  assert.equal(core.effectiveCategory(prefs.personalPreferences({ preferredCategory: "Estudos" }), state), "Estudos");
  assert.deepEqual(core.learnedNewsTopics(state), ["ciencia"]);
  assert.deepEqual(core.learningSuggestions(state, [1, 2, 3].map(day => signal("newsTopic", "saude", String(day)))), []);
  assert.deepEqual(core.learnedNewsTopics({ ...state, enabled: false }), []);
});
test("recusa assuntos e categorias desconhecidos", () => {
  assert.equal(core.validLearningPreference({ kind: "newsTopic", value: "segredo" }), false);
  assert.equal(core.validLearningPreference({ kind: "taskCategory", value: "Trabalho" }), true);
});
test("varia assuntos de descoberta sem repetir interesses selecionados", () => {
  const first = newsCore.discoveryTopics("2027-01-01", ["saude"]);
  const next = newsCore.discoveryTopics("2027-01-02", ["saude"]);
  assert.equal(first.length, 3);
  assert.ok(!first.includes("saude"));
  assert.notDeepEqual(first, next);
  assert.deepEqual(newsCore.discoveryTopics("inválido", []), []);
});
