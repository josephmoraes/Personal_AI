import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../lib/feature-visibility.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { featureVisibility, optionalFeatures, featureByPage } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

test("áreas opcionais começam ocultas", () => {
  assert.ok(Object.values(featureVisibility(null)).every(value => value === false));
  assert.equal(Object.keys(featureVisibility({})).length, optionalFeatures.length);
});

test("somente opções conhecidas e explicitamente ativadas aparecem", () => {
  const result = featureVisibility({ whatsapp: true, status: "true", unknown: true });
  assert.equal("whatsapp" in result, false);
  assert.equal(result.status, false);
  assert.equal("unknown" in result, false);
  assert.equal(featureByPage.WhatsApp, undefined);
});
