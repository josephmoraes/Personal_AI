import test from "node:test";
import assert from "node:assert/strict";

import {
    shouldHandleAccountScope,
    shouldRespondToMessage
} from "./responsePolicy.js";

const config = {
    mentionId: "bot@lid",
    ownerId: "owner@lid",
    privateMode: "owner"
};

test("grupo exige menção ao bot", () => {
    assert.equal(shouldRespondToMessage({
        isGroup: true,
        mentionedJids: ["bot@lid"],
        senderId: "person@lid"
    }, config), true);

    assert.equal(shouldRespondToMessage({
        isGroup: true,
        mentionedJids: [],
        senderId: "person@lid"
    }, config), false);
});

test("modo privado owner responde apenas ao proprietário", () => {
    assert.equal(shouldRespondToMessage({
        isGroup: false,
        mentionedJids: [],
        senderId: "owner@lid"
    }, config), true);

    assert.equal(shouldRespondToMessage({
        isGroup: false,
        mentionedJids: [],
        senderId: "person@lid"
    }, config), false);
});

test("modo privado pode ser liberado ou desligado", () => {
    const message = {
        isGroup: false,
        mentionedJids: [],
        senderId: "person@lid"
    };

    assert.equal(shouldRespondToMessage(message, {
        ...config,
        privateMode: "all"
    }), true);

    assert.equal(shouldRespondToMessage(message, {
        ...config,
        privateMode: "off"
    }), false);
});

test("modo privado authorized aceita contatos autorizados e rejeita bloqueados", () => {
    assert.equal(shouldRespondToMessage({
        isGroup: false,
        senderId: "person@lid",
        privateAllowed: true,
        privateBlocked: false
    }, { ...config, privateMode: "authorized" }), true);

    assert.equal(shouldRespondToMessage({
        isGroup: false,
        senderId: "person@lid",
        privateAllowed: true,
        privateBlocked: true
    }, { ...config, privateMode: "authorized" }), false);
});

test("reconhece o proprietário pelo ID alternativo", () => {
    assert.equal(shouldRespondToMessage({
        isGroup: false,
        senderId: "owner@s.whatsapp.net",
        privateOwner: true
    }, config), true);
});

test("separa grupos no assistente e privados no número pessoal", () => {
    assert.equal(shouldHandleAccountScope({ isGroup: true }, "groups"), true);
    assert.equal(shouldHandleAccountScope({ isGroup: false }, "groups"), false);
    assert.equal(shouldHandleAccountScope({ isGroup: false }, "private"), true);
    assert.equal(shouldHandleAccountScope({ isGroup: true }, "private"), false);
});
