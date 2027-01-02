import test from "node:test";
import assert from "node:assert/strict";

import { buildPrompt } from "./promptBuilder.js";

test("usa a mensagem citada como referência da pergunta atual", () => {
    const result = buildPrompt({
        prompt: "Isso ainda vale?",
        senderName: "Usuário",
        groupName: "Grupo",
        quotedText: "A reunião será às 19h.",
        quotedSenderId: "pessoa@lid"
    });

    assert.match(
        result,
        /MENSAGEM CITADA:\s+pessoa@lid: A reunião será às 19h\./
    );
    assert.match(
        result,
        /PERGUNTA ATUAL:\s+Isso ainda vale\?/
    );
    assert.match(
        result,
        /trate-a como a referência principal da pergunta atual/
    );
});

test("indica quando a pergunta não responde a outra mensagem", () => {
    const result = buildPrompt({
        prompt: "Qual é o horário?"
    });

    assert.match(
        result,
        /MENSAGEM CITADA:\s+Nenhuma mensagem citada\./
    );
});

test("instrui a IA a analisar a mídia anexada", () => {
    const result = buildPrompt({
        prompt: "O que aparece aqui?",
        media: {
            type: "image",
            mimeType: "image/jpeg",
            fileName: "foto.jpg"
        }
    });

    assert.match(result, /MÍDIA ANEXADA:\s+Tipo: image/);
    assert.match(result, /examine seu conteúdo/);
});
