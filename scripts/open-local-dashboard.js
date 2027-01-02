import { execFileSync, spawn, spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const dashboard = resolve(root, "dashboard");
const runtime = resolve(root, ".runtime");
const logPath = resolve(runtime, "local-dashboard.log");
const lockPath = resolve(runtime, "local-dashboard-start.lock");
const statePath = resolve(runtime, "local-dashboard.pid.json");
const url = "http://localhost:3100/";
const delay = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms));

function alive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}

function stopUnhealthyManagedServer() {
  let state;
  try { state = JSON.parse(readFileSync(statePath, "utf8")); } catch { return; }
  if (!alive(state.pid)) return;
  const powershell = resolve(process.env.SystemRoot || "C:/Windows", "System32/WindowsPowerShell/v1.0/powershell.exe");
  const command = `$p=Get-CimInstance Win32_Process -Filter 'ProcessId = ${state.pid}'; if($p){$p.CommandLine}`;
  let commandLine;
  try {
    commandLine = execFileSync(powershell, ["-NoProfile", "-NonInteractive", "-Command", command], {
      windowsHide: true, encoding: "utf8", timeout: 10000,
    });
  } catch { return; }
  const cli = resolve(dashboard, "node_modules/vinext/dist/cli.js");
  if (!commandLine.toLowerCase().includes(cli.toLowerCase()) || !/\bdev\s+--port\s+3100\b/i.test(commandLine)) return;
  const taskkill = resolve(process.env.SystemRoot || "C:/Windows", "System32/taskkill.exe");
  execFileSync(taskkill, ["/PID", String(state.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore", timeout: 15000 });
  rmSync(statePath, { force: true });
}

async function ready() {
  try {
    const response = await fetch(url + "api/admin", { signal: AbortSignal.timeout(2500) });
    if (!response.ok) return false;
    const data = await response.json();
    return Array.isArray(data.items) && Array.isArray(data.automations) && Boolean(data.bridge);
  } catch { return false; }
}

async function openAppWindow() {
  const candidates = [
    process.env["ProgramFiles(x86)"] && resolve(process.env["ProgramFiles(x86)"], "Microsoft/Edge/Application/msedge.exe"),
    process.env.ProgramFiles && resolve(process.env.ProgramFiles, "Microsoft/Edge/Application/msedge.exe"),
    process.env.ProgramFiles && resolve(process.env.ProgramFiles, "Google/Chrome/Application/chrome.exe"),
    process.env["ProgramFiles(x86)"] && resolve(process.env["ProgramFiles(x86)"], "Google/Chrome/Application/chrome.exe"),
    process.env.LOCALAPPDATA && resolve(process.env.LOCALAPPDATA, "Google/Chrome/Application/chrome.exe"),
  ];
  const browserPath = candidates.find(path => path && existsSync(path));
  if (!browserPath) throw new Error("Instale o Microsoft Edge ou o Google Chrome para abrir a janela do Astra.");
  const profile = resolve(runtime, "local-dashboard-app-profile");
  const window = spawn(browserPath, [
    "--app=" + url,
    "--user-data-dir=" + profile,
    "--no-first-run",
    "--no-default-browser-check",
  ], { detached: true, windowsHide: true, stdio: "ignore" });
  await new Promise((resolveSpawn, reject) => {
    window.once("spawn", resolveSpawn);
    window.once("error", reject);
  });
  window.unref();
}

async function main() {
  const headless = process.argv.includes("--background");
  const openWindow = () => headless ? Promise.resolve() : openAppWindow();
  mkdirSync(runtime, { recursive: true });
  if (await ready()) { await openWindow(); return; }

  let lock;
  try {
    lock = openSync(lockPath, "wx");
    writeFileSync(lock, String(process.pid));
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    let owner = 0;
    try { owner = Number(readFileSync(lockPath, "utf8")); } catch {}
    if (owner && !alive(owner)) {
      rmSync(lockPath, { force: true });
      return main();
    }
    for (let attempt = 0; attempt < 90; attempt++) {
      await delay(1000);
      if (await ready()) { await openWindow(); return; }
      if (!existsSync(lockPath)) break;
    }
    throw new Error("Outra inicialização não terminou. Consulte o log.");
  }

  let log;
  try {
    // A running Vite process can outlive its failed local D1 worker.
    // Restart only the process recorded by this launcher and verified above.
    stopUnhealthyManagedServer();
    log = openSync(logPath, "a");
    writeFileSync(log, "\n--- " + new Date().toISOString() + " ---\n");
    const wrangler = resolve(dashboard, "node_modules/wrangler/bin/wrangler.js");
    const vinext = resolve(dashboard, "node_modules/vinext/dist/cli.js");
    if (!existsSync(wrangler) || !existsSync(vinext)) {
      throw new Error("Dependências do dashboard ausentes. Execute npm ci na pasta dashboard.");
    }
    const migration = spawnSync(process.execPath, [wrangler, "d1", "migrations", "apply", "DB", "--local", "--config", "wrangler.local.jsonc"], {
      cwd: dashboard, windowsHide: true, stdio: ["ignore", log, log], timeout: 60000,
    });
    if (migration.status !== 0) throw new Error("Falha ao preparar o banco local.");

    const server = spawn(process.execPath, [vinext, "dev", "--port", "3100"], {
      // Inherit the hidden console created by the VBS launcher. A detached
      // console can cause child processes such as workerd to open a visible one.
      cwd: dashboard, detached: false, windowsHide: false, stdio: ["ignore", log, log],
    });
    let failure;
    let started = false;
    server.on("error", error => { failure = error; });
    server.on("exit", code => {
      failure = new Error("Servidor encerrou com código " + code);
      if (started) {
        try { writeFileSync(logPath, "\n" + failure.message + "\n", { flag: "a" }); } catch {}
        process.exitCode = 1;
      }
    });
    // Keep this hidden launcher alive while the server uses its console.
    // Closing the parent console would terminate the server on Windows.
    for (let attempt = 0; attempt < 75; attempt++) {
      if (await ready()) {
        started = true;
        writeFileSync(statePath, JSON.stringify({ pid: server.pid, startedAt: new Date().toISOString() }, null, 2));
        await openWindow();
        return;
      }
      if (failure) throw failure;
      await delay(1000);
    }
    throw new Error("O dashboard demorou para iniciar.");
  } finally {
    if (log !== undefined) closeSync(log);
    closeSync(lock);
    rmSync(lockPath, { force: true });
  }
}

main().catch(error => {
  try {
    mkdirSync(runtime, { recursive: true });
    writeFileSync(logPath, "\n" + String(error.stack || error) + "\n", { flag: "a" });
  } catch {}
  process.exitCode = 1;
});
