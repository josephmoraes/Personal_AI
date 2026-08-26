import test from "node:test";
import assert from "node:assert/strict";

import {
    getProviderPreference,
    orderProviders,
    setProviderPreference
} from "./providerPreference.js";

test("prioriza o provedor escolhido sem remover o fallback", () => {
    const providers = [
        { id: "gemini" },
        { id: "groq" },
        { id: "openrouter" }
    ];

    assert.deepEqual(
        orderProviders(providers, "groq").map(provider => provider.id),
        ["groq", "gemini", "openrouter"]
    );
});

test("preferência é isolada por conversa e pode voltar ao automático", () => {
    setProviderPreference("chat-a", "openrouter", { persist: false });
    assert.equal(getProviderPreference("chat-a"), "openrouter");
    assert.equal(getProviderPreference("chat-b"), "automatic");

    setProviderPreference("chat-a", "automatic", { persist: false });
    assert.equal(getProviderPreference("chat-a"), "automatic");
});
