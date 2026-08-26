import test from "node:test";
import assert from "node:assert/strict";
import { classifyPrivateConversation, PRIVATE_AI_SESSION_MS, PRIVATE_INACTIVITY_MS } from "./privateConversationState.js";

test("IA atende durante dez minutos", () => {
    const now = 1_000_000;
    assert.equal(classifyPrivateConversation({ phase: "ai_active", expiresAt: now + PRIVATE_AI_SESSION_MS }, now), "ai_active");
    assert.equal(classifyPrivateConversation({ phase: "ai_active", expiresAt: now }, now), "expired");
});

test("conversa assumida pelo Joseph só é nova após quinze minutos sem atividade", () => {
    const now = 2_000_000;
    assert.equal(classifyPrivateConversation({ phase: "owner_active", lastActivityAt: now - PRIVATE_INACTIVITY_MS + 1 }, now), "owner_active");
    assert.equal(classifyPrivateConversation({ phase: "owner_active", lastActivityAt: now - PRIVATE_INACTIVITY_MS }, now), "new");
});

test("conversa encerrada pela IA permite um novo atendimento", () => {
    assert.equal(classifyPrivateConversation({ phase: "closed" }), "new");
});
