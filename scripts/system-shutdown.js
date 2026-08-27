import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const runtime = resolve(root, ".runtime");

function readPid(name) {
  try {
    const state = JSON.parse(readFileSync(resolve(runtime, `${name}.pid.json`), "utf8"));
    return Number.isInteger(state?.pid) ? state.pid : null;
  } catch {
    return null;
  }
}

function isRunning(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function control(script, action = "stop") {
  return spawnSync(process.execPath, [resolve(root, "scripts", script), action], {
    cwd: root,
    windowsHide: true,
    stdio: "ignore",
    env: process.env,
  });
}

async function waitForExit(pid, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (isRunning(pid) && Date.now() < deadline) {
    await new Promise(resolveDelay => setTimeout(resolveDelay, 200));
  }
}

// Dá tempo para a ponte confirmar ao dashboard que o comando foi aceito.
await new Promise(resolveDelay => setTimeout(resolveDelay, 2_500));
const servicePid = readPid("service");
control("service-control.js");
await waitForExit(servicePid);
control("bot-control.js");
control("bridge-control.js");
