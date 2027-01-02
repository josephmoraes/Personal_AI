import {
    loadSettings,
    updateSettings
} from "../config/settingsStore.js";

const VALID_PREFERENCES = new Set([
    "automatic",
    "gemini",
    "groq",
    "openrouter"
]);

const savedPreferences =
    loadSettings().providerPreferences ?? {};

const preferences = new Map(
    Object.entries(savedPreferences).filter(([, preference]) =>
        VALID_PREFERENCES.has(preference) && preference !== "automatic"
    )
);

function persistPreferences() {
    updateSettings(settings => ({
        ...settings,
        providerPreferences: Object.fromEntries(preferences)
    }));
}

export function setProviderPreference(
    chatId,
    preference,
    { persist = true } = {}
) {
    if (!chatId || !VALID_PREFERENCES.has(preference)) {
        return false;
    }

    if (preference === "automatic") {
        preferences.delete(chatId);
    } else {
        preferences.set(chatId, preference);
    }

    if (persist) {
        persistPreferences();
    }

    return true;
}

export function getProviderPreference(chatId) {
    return preferences.get(chatId) ?? "automatic";
}

export function orderProviders(providers, preference) {
    if (!preference || preference === "automatic") {
        return [...providers];
    }

    return [...providers].sort((left, right) => {
        if (left.id === preference) return -1;
        if (right.id === preference) return 1;
        return 0;
    });
}

export function applyProviderOrder(providers) {
    const configuredOrder = loadSettings().providerOrder;
    if (!Array.isArray(configuredOrder)) return [...providers];
    const positions = new Map(configuredOrder.map((id, index) => [id, index]));
    return [...providers].sort((left, right) =>
        (positions.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
        (positions.get(right.id) ?? Number.MAX_SAFE_INTEGER)
    );
}

export function providerIsEnabled(id, settings = loadSettings()) {
    return settings.providerEnabled?.[id] !== false;
}
