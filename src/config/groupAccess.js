import { BOT_CONFIG } from "./botConfig.js";
import { loadSettings, updateSettings } from "./settingsStore.js";

function loadGroups() {
    const groups = loadSettings().allowedGroups;
    return Array.isArray(groups) ? groups : BOT_CONFIG.allowedGroups;
}

const allowedGroups = new Set(loadGroups());

function saveGroups() {
    updateSettings(settings => ({
        ...settings,
        allowedGroups: [...allowedGroups]
    }));
}

export function isGroupAllowed(chatId) {
    return Boolean(chatId) && allowedGroups.has(chatId);
}

export function listAllowedGroups() {
    return [...allowedGroups];
}

export function addAllowedGroup(chatId) {
    if (!chatId?.endsWith("@g.us")) return false;
    allowedGroups.add(chatId);
    saveGroups();
    return true;
}

export function removeAllowedGroup(chatId) {
    const removed = allowedGroups.delete(chatId);
    if (removed) saveGroups();
    return removed;
}
