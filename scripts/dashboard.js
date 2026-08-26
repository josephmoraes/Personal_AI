import { spawn } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const childOptions = { stdio: ["ignore", "inherit", "inherit"], windowsHide: true };
const api = spawn(process.execPath, [resolve(root, "scripts/dashboard-api.js")], {
  cwd: root,
  ...childOptions,
});
const webCommand = process.platform === "win32" ? (process.env.ComSpec || "C:\\Windows\\System32\\cmd.exe") : "npm";
const webArgs = process.platform === "win32"
  ? ["/d", "/c", "npm", "run", "dev", "--", "--port", "3100"]
  : ["run", "dev", "--", "--port", "3100"];
const web = spawn(webCommand, webArgs, {
  cwd: resolve(root, "dashboard"),
  ...childOptions,
});

let stopping = false;

function stop() {
  if (stopping) return;
  stopping = true;
  api.kill("SIGTERM");
  web.kill("SIGTERM");
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const child of [api, web]) {
  child.on("error", error => {
    console.error("Falha ao iniciar o dashboard:", error.message);
    stop();
    process.exitCode = 1;
  });
  child.on("exit", code => {
    if (!stopping && code !== 0) {
      console.error(`Um serviço do dashboard encerrou com código ${code}.`);
      stop();
      process.exitCode = code || 1;
    }
  });
}
