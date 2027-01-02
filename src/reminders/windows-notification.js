import { spawn } from "node:child_process";
import { resolve } from "node:path";

const notificationScript = `
    $ErrorActionPreference = 'Stop'
    [Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
    $message = [Console]::In.ReadToEnd()
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    $notification = New-Object System.Windows.Forms.NotifyIcon
    try {
        $notification.Icon = [System.Drawing.SystemIcons]::Information
        $notification.Visible = $true
        $notification.ShowBalloonTip(5000, 'Astra', $message, 'Info')
        Start-Sleep -Seconds 6
    } finally {
        $notification.Dispose()
    }
`;

export function notifyWindows({ title, dueAt }) {
    const executable = resolve(process.env.SystemRoot ?? "C:/Windows", "System32/WindowsPowerShell/v1.0/powershell.exe");
    return new Promise((resolveNotification, reject) => {
        const child = spawn(executable, [
            "-NoProfile", "-NonInteractive", "-STA",
            "-EncodedCommand", Buffer.from(notificationScript, "utf16le").toString("base64")
        ], { windowsHide: true, stdio: ["pipe", "ignore", "ignore"], timeout: 15000 });
        child.once("error", reject);
        child.once("exit", code => {
            if (code === 0) resolveNotification();
            else reject(new Error("O Windows não aceitou a notificação."));
        });
        child.stdin.once("error", reject);
        const prefix = Date.now() - dueAt > 60_000 ? "Lembrete atrasado: " : "Lembrete: ";
        child.stdin.end(prefix + title, "utf8");
    });
}
