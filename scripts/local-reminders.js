import { notifyWindows } from "../src/reminders/windows-notification.js";
import { mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { createReminder, listReminders, notifyNextReminder, openReminders } from "../src/reminders/local-reminders.js";

if (process.platform !== "win32") throw new Error("O aviso local requer Windows.");

const host = "127.0.0.1";
const port = 3102;
const origin = `http://${host}:${port}`;
const directory = resolve(import.meta.dirname, "../data/local-reminders");
const page = readFileSync(new URL("./local-reminders.html", import.meta.url));
mkdirSync(directory, { recursive: true });
const db = openReminders(resolve(directory, "reminders.sqlite"));

function json(response, status, data) {
    response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify(data));
}

async function readMessage(request) {
    let size = 0;
    const chunks = [];
    for await (const chunk of request) {
        size += chunk.length;
        if (size > 4096) return null;
        chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"))?.message;
}

const server = createServer(async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    if (request.headers.host !== `${host}:${port}` || request.headers["sec-fetch-site"] === "cross-site") {
        return json(response, 403, { error: "Acesso restrito ao painel local." });
    }
    if (request.method === "GET" && request.url === "/") {
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return response.end(page);
    }
    if (request.url !== "/api/reminders") return json(response, 404, { error: "Página indisponível." });
    try {
        if (request.method === "GET") return json(response, 200, { reminders: listReminders(db) });
        if (request.method !== "POST") return json(response, 405, { error: "Método indisponível." });
        if (request.headers.origin !== origin || request.headers["content-type"] !== "application/json") {
            return json(response, 403, { error: "Envie lembretes pelo painel local." });
        }
        let message;
        try {
            message = await readMessage(request);
        } catch {
            return json(response, 400, { error: "Mensagem inválida." });
        }
        const reminder = createReminder(db, message);
        if (!reminder) return json(response, 400, { error: "Use um horário futuro de hoje ou amanhã. Exemplo: Me lembra amanhã às 9h de pagar a internet." });
        return json(response, 201, { reminder });
    } catch {
        return json(response, 500, { error: "Não foi possível acessar os lembretes locais." });
    }
});

let notifying = false;
async function checkReminders() {
    if (notifying) return;
    notifying = true;
    try {
        await notifyNextReminder(db, notifyWindows);
    } catch (error) {
        console.error(error.message);
    } finally {
        notifying = false;
    }
}

server.listen(port, host, () => {
    console.log(`Lembretes do Astra em ${origin}. Mantenha este processo ativo para receber os avisos.`);
    void checkReminders();
    setInterval(checkReminders, 5000);
});
