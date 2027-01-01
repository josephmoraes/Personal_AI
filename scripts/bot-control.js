import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const projectDir = resolve(import.meta.dirname, "..");
const runtimeDir = resolve(projectDir, ".runtime");
const pidFile = resolve(runtimeDir, "bot.pid.json");
const logFile = resolve(runtimeDir, "bot.log");
const command = process.argv[2];

function readState() {
    if (!existsSync(pidFile)) return null;
    try {
        return JSON.parse(readFileSync(pidFile, "utf8"));
    } catch {
        return null;
    }
}

function isRunning(pid) {
    if (!Number.isInteger(pid) || pid <= 0) return false;
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

function clearStaleState() {
    rmSync(pidFile, { force: true });
}

function start() {
    throw new Error("O conector WhatsApp foi descontinuado.");
    const current = readState();
    if (current && isRunning(current.pid)) {
        console.log(`Bot já está rodando (PID ${current.pid}).`);
        return;
    }

    mkdirSync(runtimeDir, { recursive: true });
    clearStaleState();

    const output = openSync(logFile, "a");
    const child = spawn(process.execPath, [resolve(projectDir, "src", "app.js")], {
        cwd: projectDir,
        detached: true,
        env: process.env,
        stdio: ["ignore", output, output],
        windowsHide: true,
    });

    child.unref();
    closeSync(output);
    writeFileSync(pidFile, JSON.stringify({
        pid: child.pid,
        startedAt: new Date().toISOString(),
        logFile,
    }, null, 2));

    console.log(`Bot iniciado (PID ${child.pid}).`);
    console.log(`Log: ${logFile}`);
}

async function stop() {
    const current = readState();
    if (!current || !isRunning(current.pid)) {
        clearStaleState();
        console.log("Bot não está rodando.");
        return;
    }

    process.kill(current.pid, "SIGTERM");
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline && isRunning(current.pid)) {
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 200));
    }

    if (isRunning(current.pid)) {
        throw new Error(`O bot não encerrou em 10 segundos (PID ${current.pid}).`);
    }

    clearStaleState();
    console.log(`Bot encerrado (PID ${current.pid}).`);
}

function status() {
    const current = readState();
    if (!current || !isRunning(current.pid)) {
        clearStaleState();
        console.log("Bot parado.");
        process.exitCode = 1;
        return;
    }

    console.log(`Bot rodando (PID ${current.pid}).`);
    console.log(`Iniciado em: ${current.startedAt}`);
    console.log(`Log: ${current.logFile}`);
}

const commands = { start, stop, status };
if (!commands[command]) {
    console.error("Uso: node scripts/bot-control.js <start|stop|status>");
    process.exitCode = 2;
} else {
    try {
        await commands[command]();
    } catch (error) {
        console.error(`Falha ao executar '${command}':`, error?.message ?? error);
        process.exitCode = 1;
    }
}
