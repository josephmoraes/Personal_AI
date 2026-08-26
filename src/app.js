import appConfig from "./config/appConfig.js";
import { BOT_CONFIG, validateBotConfig } from "./config/botConfig.js";
import { startWhatsApp } from "./whatsapp/client.js";
import { loadSettings } from "./config/settingsStore.js";
import { updateConnectionStatus } from "./whatsapp/connectionStatus.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

console.log(`${appConfig.name} v${appConfig.version}`);

validateBotConfig();

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ACCOUNT_COMMAND_FILE = path.resolve(ROOT, ".runtime/account-command.json");
const AUTOMATION_COMMAND_FILE = path.resolve(ROOT, ".runtime/automation-commands.json");
const accounts = [
    { accountId: "assistant", label: "Número do assistente", scope: "groups", authDirectory: "data/auth" },
    { accountId: "personal", label: "Número pessoal", scope: "private", authDirectory: "data/auth-personal" }
];
const sockets = new Map();
const disabledAccounts = new Set();

async function startAccount(account) {
    if (sockets.has(account.accountId)) return;
    disabledAccounts.delete(account.accountId);
    sockets.set(account.accountId, await startWhatsApp({
        ...account,
        canReconnect: () => !disabledAccounts.has(account.accountId),
        onSocket: socket => sockets.set(account.accountId, socket)
    }));
}

async function stopAccount(accountId, { resetSession = false } = {}) {
    const account = accounts.find(item => item.accountId === accountId);
    if (!account) return;
    if (resetSession) disabledAccounts.delete(accountId);
    else disabledAccounts.add(accountId);
    const socket = sockets.get(accountId);
    if (socket) {
        socket.ev?.removeAllListeners();
        try {
            if (resetSession) await socket.logout?.();
            else socket.end?.(new Error("Conta desligada pelo painel"));
        } catch (error) {
            console.warn(`⚠️ Falha ao encerrar ${account.label}:`, error?.message ?? error);
        }
        sockets.delete(accountId);
    }
    if (resetSession) {
        const authPath = path.resolve(ROOT, account.authDirectory);
        if (authPath.startsWith(path.resolve(ROOT, "data") + path.sep)) {
            fs.rmSync(authPath, { recursive: true, force: true });
        }
        updateConnectionStatus(accountId, { state: "reset", qr: null, qrAvailable: false, event: "session_reset" });
        await startAccount(account);
    } else {
        updateConnectionStatus(accountId, { state: "disabled", qr: null, qrAvailable: false, event: "disabled" });
    }
}

async function processAccountCommand() {
    if (!fs.existsSync(ACCOUNT_COMMAND_FILE)) return;
    let command;
    try {
        command = JSON.parse(fs.readFileSync(ACCOUNT_COMMAND_FILE, "utf8"));
        fs.rmSync(ACCOUNT_COMMAND_FILE, { force: true });
    } catch { return; }
    const account = accounts.find(item => item.accountId === command.accountId);
    if (!account) return;
    if (command.action === "connect") await startAccount(account);
    if (command.action === "stop") await stopAccount(account.accountId);
    if (command.action === "disconnect") await stopAccount(account.accountId);
    if (command.action === "reconnect") {
        await stopAccount(account.accountId);
        await startAccount(account);
    }
    if (command.action === "reset") await stopAccount(account.accountId, { resetSession: true });
}

async function processAutomationCommand() {
    if (!fs.existsSync(AUTOMATION_COMMAND_FILE)) return;
    let commands=[];
    try { commands=JSON.parse(fs.readFileSync(AUTOMATION_COMMAND_FILE,"utf8")); } catch { return; }
    if (!Array.isArray(commands)||!commands.length) return;
    const [command,...remaining]=commands;
    fs.writeFileSync(AUTOMATION_COMMAND_FILE,JSON.stringify(remaining,null,2),"utf8");
    const socket=sockets.get(command.target==="assistant"?"assistant":"personal");
    if (!socket) throw new Error("Conta da automação não está conectada");
    await socket.sendMessage(BOT_CONFIG.ownerId,{text:`⏰ ${command.title}\n${command.message}`});
    console.log(`✅ Automação executada: ${command.title}`);
}

try {
    const enabled = loadSettings().connectionEnabled ?? {};
    for (const account of accounts) {
        if (enabled[account.accountId] === false) {
            disabledAccounts.add(account.accountId);
            updateConnectionStatus(account.accountId, {
                label: account.label,
                scope: account.scope,
                state: "disabled",
                qr: null,
                event: "disabled"
            });
            continue;
        }
        await startAccount(account);
    }
    setInterval(() => processAccountCommand().catch(error => console.error("❌ Comando de conexão falhou:", error)), 500).unref();
    setInterval(() => processAutomationCommand().catch(error => console.error("❌ Automação falhou:", error)), 1000).unref();
} catch (error) {
    console.error("❌ Falha ao iniciar o bot:", error?.message ?? error);
    process.exitCode = 1;
}

async function shutdown(signal) {
    console.log(`🛑 Encerrando após ${signal}...`);
    for (const socket of sockets.values()) {
        socket?.ev?.removeAllListeners();
        socket?.end?.(new Error(`Encerrado por ${signal}`));
    }
    process.exit(0);
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
