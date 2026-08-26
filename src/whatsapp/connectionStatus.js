import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const CONNECTION_STATUS_FILE = path.resolve(MODULE_DIR, "../../data/connection-status.json");
let cachedStatus;

export function readConnectionStatus() {
    try { return JSON.parse(fs.readFileSync(CONNECTION_STATUS_FILE, "utf8")); }
    catch { return {}; }
}

export function updateConnectionStatus(accountId, changes) {
    const current = cachedStatus ?? readConnectionStatus();
    const previous = current[accountId] ?? {};
    const { event, ...statusChanges } = changes;
    const events = event
        ? [
            ...(previous.events ?? []),
            {
                type: event,
                at: new Date().toISOString(),
                code: changes.disconnectCode ?? null
            }
        ].slice(-30)
        : previous.events ?? [];
    const next = {
        ...current,
        [accountId]: {
            ...previous,
            id: accountId,
            ...statusChanges,
            events,
            updatedAt: new Date().toISOString()
        }
    };
    fs.mkdirSync(path.dirname(CONNECTION_STATUS_FILE), { recursive: true });
    cachedStatus = next;
    try {
        fs.writeFileSync(
            CONNECTION_STATUS_FILE,
            JSON.stringify(next, null, 2),
            "utf8"
        );
    } catch (error) {
        // O OneDrive pode bloquear este arquivo por alguns instantes.
        // O monitoramento não deve derrubar as conexões do WhatsApp.
        console.warn("⚠️ Não consegui atualizar o painel agora:", error?.code ?? error?.message ?? error);
    }
    return next[accountId];
}
