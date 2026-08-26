import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const SETTINGS_FILE = path.resolve(MODULE_DIR, "../../data/settings.json");

export function loadSettings() {
    try {
        return JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
    } catch (error) {
        if (error.code !== "ENOENT") {
            console.error("❌ Erro ao carregar configurações:", error.message);
        }
        return {};
    }
}

export function saveSettings(settings) {
    const directory = path.dirname(SETTINGS_FILE);
    fs.mkdirSync(directory, { recursive: true });
    const temporaryFile = `${SETTINGS_FILE}.${process.pid}.tmp`;

    fs.writeFileSync(
        temporaryFile,
        JSON.stringify(settings, null, 2),
        "utf8"
    );
    fs.renameSync(temporaryFile, SETTINGS_FILE);
}

export function updateSettings(updater) {
    const current = loadSettings();
    const updated = updater({ ...current }) ?? current;
    saveSettings(updated);
    return updated;
}
