import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const statePath = resolve(import.meta.dirname, "../.runtime/local-dashboard.pid.json");
let state;
try { state = JSON.parse(readFileSync(statePath, "utf8")); } catch {}
const pid = state?.pid;
function managedProcess() {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    const powershell = resolve(process.env.SystemRoot || "C:/Windows", "System32/WindowsPowerShell/v1.0/powershell.exe");
    const command = `$p=Get-CimInstance Win32_Process -Filter 'ProcessId = ${pid}'; if($p){$p.CommandLine}`;
    const line = execFileSync(powershell, ["-NoProfile", "-NonInteractive", "-Command", command], { windowsHide: true, encoding: "utf8", timeout: 10000 });
    return line.toLowerCase().includes("vinext") && /\bdev\s+--port\s+3100\b/i.test(line);
  } catch { return false; }
}
const running = managedProcess();
if (process.argv[2] === "status") {
  console.log(running ? "Painel local em execução." : "Painel local parado.");
  if (!running) process.exitCode = 1;
} else if (process.argv[2] === "stop") {
  if (running) {
    const taskkill = resolve(process.env.SystemRoot || "C:/Windows", "System32/taskkill.exe");
    execFileSync(taskkill, ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore", timeout: 15000 });
  }
  rmSync(statePath, { force: true });
  console.log("Painel local parado.");
} else {
  console.error("Uso: local-dashboard-control.js <status|stop>");
  process.exitCode = 2;
}
