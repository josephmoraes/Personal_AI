import { BOT_CONFIG } from "./botConfig.js";
import { loadSettings, updateSettings } from "./settingsStore.js";

function loadSet(key) {
    const value = loadSettings()[key];
    return new Set(Array.isArray(value) ? value : []);
}

const allowedContacts = loadSet("allowedPrivateContacts");
const blockedContacts = loadSet("blockedPrivateContacts");
const pendingContacts = loadSet("pendingPrivateContacts");
const contactNames = {
    ...(loadSettings().privateContactNames ?? {})
};

function isPrivateId(contactId) {
    return typeof contactId === "string" &&
        (contactId.endsWith("@lid") || contactId.endsWith("@s.whatsapp.net"));
}

function persist() {
    updateSettings(settings => ({
        ...settings,
        allowedPrivateContacts: [...allowedContacts],
        blockedPrivateContacts: [...blockedContacts],
        pendingPrivateContacts: [...pendingContacts],
        privateContactNames: contactNames
    }));
}

export function isPrivateContactAllowed(contactId) {
    return contactId === BOT_CONFIG.ownerId || allowedContacts.has(contactId);
}

export function isPrivateContactBlocked(contactId) {
    return blockedContacts.has(contactId);
}

export function rememberPrivateContact(contactIds, name) {
    if (!name?.trim()) return false;
    let changed = false;

    for (const contactId of contactIds) {
        if (isPrivateId(contactId) && contactNames[contactId] !== name.trim()) {
            contactNames[contactId] = name.trim();
            changed = true;
        }
    }

    if (changed) persist();
    return changed;
}

export function registerPendingContact(contactId) {
    if (
        !isPrivateId(contactId) ||
        isPrivateContactAllowed(contactId) ||
        isPrivateContactBlocked(contactId) ||
        pendingContacts.has(contactId)
    ) {
        return false;
    }

    pendingContacts.add(contactId);
    persist();
    return true;
}

export function clearPendingContacts(contactIds) {
    let changed = false;

    for (const contactId of contactIds) {
        changed = pendingContacts.delete(contactId) || changed;
    }

    if (changed) persist();
    return changed;
}

export function authorizePrivateContact(contactId) {
    if (!isPrivateId(contactId)) return false;
    allowedContacts.add(contactId);
    blockedContacts.delete(contactId);
    pendingContacts.delete(contactId);
    persist();
    return true;
}

export function blockPrivateContact(contactId) {
    if (!isPrivateId(contactId) || contactId === BOT_CONFIG.ownerId) return false;
    blockedContacts.add(contactId);
    allowedContacts.delete(contactId);
    pendingContacts.delete(contactId);
    persist();
    return true;
}

export function removePrivateContact(contactId) {
    const removed = allowedContacts.delete(contactId);
    if (removed) persist();
    return removed;
}

export function listPrivateContacts() {
    const withNames = contacts => contacts.map(id => ({
        id,
        name: contactNames[id] ?? null
    }));

    return {
        allowed: withNames([...allowedContacts]),
        blocked: withNames([...blockedContacts]),
        pending: withNames([...pendingContacts])
    };
}
