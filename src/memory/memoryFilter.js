const MIN_TEXT_LENGTH = 8;

const IGNORED_MESSAGES = [
    "kkk",
    "kkkk",
    "kkkkk",
    "bom dia",
    "boa tarde",
    "boa noite",
    "ok",
    "blz",
    "beleza",
    "sim",
    "não",
    "nao",
    "verdade",
    "pode ser",
    "entendi",
    "obrigado",
    "obrigada"
];

import { detectCommand } from "../commands/commandRegistry.js";

function normalizeText(text) {
    return text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/@\S+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
}


export function shouldRemember(message) {
    const rawText = message?.text?.trim();

    if (!rawText) {
        return false;
    }

    const text = normalizeText(rawText);

    if (!text) {
        return false;
    }

    if (text.length < MIN_TEXT_LENGTH) {
        return false;
    }

    if (IGNORED_MESSAGES.includes(text)) {
        return false;
    }

    if (detectCommand(rawText)) {
        return false;
    }

    if (/^(?:k+|h+a+h+a+|a+h+a+h+|rs+)[!?.,\s]*$/i.test(text)) {
        return false;
    }

    if (!/[a-z0-9]/i.test(text)) {
        return false;
    }

    return true;
}
