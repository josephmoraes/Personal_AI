import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../lib/voice.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const voice = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

test("preferências inválidas usam limites e padrões seguros", () => {
  assert.deepEqual(voice.readVoicePreferences("{"), voice.defaultVoicePreferences);
  const prefs = voice.readVoicePreferences(JSON.stringify({ rate: 8, pitch: -1, engine: "browser", continuous: false }));
  assert.equal(prefs.rate, 1.3);
  assert.equal(prefs.pitch, .8);
  assert.equal(prefs.engine, "browser");
  assert.equal(prefs.continuous, false);
  assert.equal(voice.readVoicePreferences('{"engine":"unknown"}').engine, "bridge");
});

test("prioriza português brasileiro e vozes locais", () => {
  const input = [
    { voiceURI: "en", name: "English", lang: "en-US", localService: true, default: true },
    { voiceURI: "pt", name: "Português", lang: "pt-PT", localService: true, default: false },
    { voiceURI: "br1", name: "Online", lang: "pt-BR", localService: false, default: false },
    { voiceURI: "br2", name: "Local", lang: "pt-BR", localService: true, default: false }
  ];
  assert.deepEqual(voice.rankPortugueseVoices(input).map(v => v.voiceURI), ["br2", "br1", "pt"]);
});

test("nível do microfone e divisão de fala preservam o texto", () => {
  assert.equal(voice.microphoneLevel(new Uint8Array([128, 128])), 0);
  assert.equal(voice.microphoneLevel(new Uint8Array([0, 0])), 1);
  const text = "Seu saldo é R$ 1.234,50. A próxima conta vence amanhã.";
  const parts = voice.splitSpeechText(text, 25);
  assert.equal(parts.join(" "), text);
  assert.ok(parts.every(part => part.length <= 25));
  assert.deepEqual(voice.splitSpeechText(""), []);
});
