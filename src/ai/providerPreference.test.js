import test from "node:test";
import assert from "node:assert/strict";

import {
    getProviderPreference,
    orderProviders,
    providerIsEnabled,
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

test("somente provedores explicitamente desativados são excluídos", () => {
    const settings = { providerEnabled: { gemini: false, groq: true } };
    assert.equal(providerIsEnabled("gemini", settings), false);
    assert.equal(providerIsEnabled("groq", settings), true);
    assert.equal(providerIsEnabled("openrouter", settings), true);
});

test("preferência é isolada por conversa e pode voltar ao automático", () => {
    setProviderPreference("chat-a", "openrouter", { persist: false });
    assert.equal(getProviderPreference("chat-a"), "openrouter");
    assert.equal(getProviderPreference("chat-b"), "automatic");

    setProviderPreference("chat-a", "automatic", { persist: false });
    assert.equal(getProviderPreference("chat-a"), "automatic");
});
