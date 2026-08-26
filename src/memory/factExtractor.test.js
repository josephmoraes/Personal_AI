import test from "node:test";
import assert from "node:assert/strict";

import { extractFacts } from "./factExtractor.js";

test("transforma uma mensagem pessoal em fato curto", () => {
    assert.deepEqual(
        extractFacts("Eu trabalho com desenvolvimento web."),
        [{
            category: "work",
            fact: "Trabalha com desenvolvimento web."
        }]
    );
});

test("extrai mais de um fato da mesma mensagem", () => {
    assert.deepEqual(
        extractFacts("Eu moro em Maceió e trabalho como programador"),
        [
            { category: "city", fact: "Mora em Maceió." },
            { category: "work", fact: "Trabalha como programador." }
        ]
    );
});

test("não guarda conversa sem fato duradouro", () => {
    assert.deepEqual(
        extractFacts("Acho que isso ficou muito legal"),
        []
    );
});

test("não guarda dados potencialmente sensíveis", () => {
    assert.deepEqual(
        extractFacts("Minha senha é segredo123"),
        []
    );
    assert.deepEqual(
        extractFacts("Eu tenho uma chave Pix 123456789"),
        []
    );
});
