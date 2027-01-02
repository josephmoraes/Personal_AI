import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function load(name) {
  const source = await readFile(new URL("../lib/" + name + ".ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
}
const news = await load("news-core");
test("interesses aceitam apenas temas conhecidos", () => {
  assert.deepEqual(news.normalizeTopics(["saude", "saude", "invalido", "economia"]), ["economia", "saude"]);
  assert.deepEqual(news.normalizeTopics(null), []);
});
test("links de notícias aceitam apenas fontes HTTPS autorizadas", () => {
  assert.equal(news.safeArticleUrl("https://www.bbc.com/portuguese/articles/abc?x=1&amp;y=2"), "https://www.bbc.com/portuguese/articles/abc");
  for (const url of ["javascript:alert(1)", "https://www.bbc.com.evil.test/x", "http://www.bbc.com/x", "https://user@www.bbc.com/x"])
    assert.equal(news.safeArticleUrl(url), null);
  assert.equal(news.decodeFeedText("Ci&#234;ncia &amp; sa&#xFA;de"), "Ciência & saúde");
});
test("notícias alternam fontes e evitam duplicatas", () => {
  const a = { title: "A", url: "a", source: "Fonte", topic: "geral" };
  const b = { title: "B", url: "b", source: "Fonte", topic: "economia" };
  assert.deepEqual(news.arrangeNews([[a], [b, a]], ["economia"]).map(x => x.url), ["b", "a"]);
});
