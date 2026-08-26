import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const PRIVATE_CONVERSATIONS_FILE = path.resolve(MODULE_DIR, "../../data/private-conversations.json");
export const PRIVATE_INACTIVITY_MS = 15 * 60 * 1000;
export const PRIVATE_AI_SESSION_MS = 10 * 60 * 1000;
export const PRIVATE_AI_WARNING_MS = 9 * 60 * 1000;

let cachedStates;

function loadAll() {
    if (cachedStates) return cachedStates;
    try {
        cachedStates = JSON.parse(fs.readFileSync(PRIVATE_CONVERSATIONS_FILE, "utf8"));
    } catch {
        cachedStates = {};
    }
    return cachedStates;
}

function persist() {
    try {
        fs.mkdirSync(path.dirname(PRIVATE_CONVERSATIONS_FILE), { recursive: true });
        fs.writeFileSync(PRIVATE_CONVERSATIONS_FILE, JSON.stringify(cachedStates, null, 2), "utf8");
    } catch (error) {
        console.warn("⚠️ Não consegui salvar o estado das conversas privadas:", error?.code ?? error?.message ?? error);
    }
}

export function getPrivateConversation(chatId) {
    return loadAll()[chatId] ?? null;
}

export function listPrivateConversations() {
    return Object.entries(loadAll());
}

export function setPrivateConversation(chatId, state) {
    loadAll()[chatId] = { ...state, updatedAt: new Date().toISOString() };
    persist();
    return loadAll()[chatId];
}

export function markOwnerActive(chatId, now = Date.now()) {
    return setPrivateConversation(chatId, {
        phase: "owner_active",
        lastActivityAt: now
    });
}

export function startAiSession(chatId, now = Date.now()) {
    return setPrivateConversation(chatId, {
        phase: "ai_active",
        startedAt: now,
        expiresAt: now + PRIVATE_AI_SESSION_MS,
        lastActivityAt: now,
        hadFollowup: false,
        warningSent: false
    });
}

export function markAiFollowup(chatId, now = Date.now()) {
    const current = getPrivateConversation(chatId);
    if (current?.phase !== "ai_active") return current;
    return setPrivateConversation(chatId, {
        ...current,
        lastActivityAt: now,
        hadFollowup: true
    });
}

export function markAiWarningSent(chatId) {
    const current = getPrivateConversation(chatId);
    if (current?.phase !== "ai_active") return current;
    return setPrivateConversation(chatId, { ...current, warningSent: true });
}

export function closePrivateConversation(chatId, now = Date.now()) {
    return setPrivateConversation(chatId, {
        phase: "closed",
        closedAt: now,
        lastActivityAt: now
    });
}

export function classifyPrivateConversation(state, now = Date.now()) {
    if (!state || state.phase === "closed") return "new";
    if (state.phase === "ai_active") {
        return now < Number(state.expiresAt) ? "ai_active" : "expired";
    }
    if (state.phase === "owner_active") {
        return now - Number(state.lastActivityAt) < PRIVATE_INACTIVITY_MS
            ? "owner_active"
            : "new";
    }
    return state.phase;
}
