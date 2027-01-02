import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureDailyBackup } from "../src/security/backupStore.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const runtime = path.resolve(root, ".runtime");
const pidFile = path.resolve(runtime, "service.pid.json");
const healthFile = path.resolve(runtime, "service-health.json");
function alive(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }
try {
    const current = JSON.parse(fs.readFileSync(pidFile, "utf8"));
    if (current.pid !== process.pid && alive(current.pid)) process.exit(0);
} catch {}
fs.mkdirSync(runtime, { recursive: true });
fs.writeFileSync(pidFile, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
function supervise() {
    let backup = true;
    try { ensureDailyBackup(); } catch { backup = false; }
    fs.writeFileSync(healthFile, JSON.stringify({ backup, checkedAt: new Date().toISOString() }));
}
supervise();
setInterval(supervise, 15000);
const close = () => { fs.rmSync(pidFile, { force: true }); process.exit(0); };
process.once("SIGINT", close);
process.once("SIGTERM", close);
