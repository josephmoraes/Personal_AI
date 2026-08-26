import test from "node:test";
import assert from "node:assert/strict";

import {
    BOT_COMMANDS,
    detectCommand,
    formatCommandList,
    isCommandListRequest
} from "./commandRegistry.js";

test("reconhece os atalhos para listar comandos", () => {
    for (const text of [
        "comandos",
        "Listar comandos!",
        "quais são os comandos?",
        "/help"
    ]) {
        assert.equal(isCommandListRequest(text), true, text);
    }
});

test("detecta comandos de privacidade pelo catálogo central", () => {
    assert.equal(detectCommand("minha memória")?.id, "memory:view");
    assert.equal(detectCommand("esquecer de mim")?.id, "memory:delete");
    assert.equal(detectCommand("esquecer de mim")?.ownerOnly, true);
});

test("detecta autorização de grupo com ID dinâmico", () => {
    assert.equal(
        detectCommand("autorizar grupo 123456@g.us")?.id,
        "groups:add"
    );
});

test("detecta comandos dinâmicos de contatos privados", () => {
    assert.equal(detectCommand("autorizar contato 123@lid")?.id, "contacts:add");
    assert.equal(
        detectCommand("bloquear contato 123@s.whatsapp.net")?.id,
        "contacts:block"
    );
    assert.equal(detectCommand("remover contato 123@lid")?.id, "contacts:remove");
});

test("não intercepta uma conversa comum", () => {
    assert.equal(
        isCommandListRequest("Explique como criar comandos"),
        false
    );
});

test("proprietário vê todo o catálogo", () => {
    const output = formatCommandList({ isOwner: true });

    for (const command of BOT_COMMANDS) {
        assert.match(output, new RegExp(command.usage.replace(/[?]/g, "\\?")));
    }
});

test("demais usuários não veem comandos administrativos", () => {
    const output = formatCommandList({ isOwner: false });

    assert.match(output, /comandos/);
    assert.doesNotMatch(output, /testar gemini/);
    assert.doesNotMatch(output, /apagar minha memória/);
});
