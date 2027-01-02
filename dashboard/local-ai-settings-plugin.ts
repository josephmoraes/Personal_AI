import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

const ids = ["gemini", "groq", "openrouter"] as const;
type ProviderId = typeof ids[number];
const root = resolve(process.cwd(), "..");
const settingsPath = resolve(root, "data/settings.json");
const envPath = resolve(root, ".env");
function readSettings(): Record<string, unknown> {
  if (!existsSync(settingsPath)) return {};
  const value: unknown = JSON.parse(readFileSync(settingsPath, "utf8"));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Configuração local inválida.");
  return value as Record<string, unknown>;
}
function status() {
  const settings = readSettings();
  const enabled = settings.providerEnabled as Record<string, unknown> | undefined;
  const env = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
  const order = Array.isArray(settings.providerOrder) ? settings.providerOrder : [];
  const orderedIds = [...ids].sort((a, b) => {
    const position = (id: ProviderId) => order.includes(id) ? order.indexOf(id) : ids.indexOf(id) + ids.length;
    return position(a) - position(b);
  });
  return orderedIds.map(id => {
    const name = `${id.toUpperCase()}_API_KEY`;
    const match = env.match(new RegExp(`^\\s*${name}\\s*=([^\\r\\n]*)`, "m"));
    const value = match?.[1]?.trim().replace(/^(['"])(.*)\1$/, "$2").trim();
    return { id, enabled: enabled?.[id] !== false, configured: Boolean(value || process.env[name]?.trim()) };
  });
}
function saveSettings(settings: Record<string, unknown>) {
  mkdirSync(resolve(root, "data"), { recursive: true });
  const temp = settingsPath + "." + randomUUID() + ".tmp";
  writeFileSync(temp, JSON.stringify(settings, null, 2), { encoding: "utf8", flag: "wx" });
  renameSync(temp, settingsPath);
}
function respond(res: ServerResponse, code: number, data: unknown) {
  res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(JSON.stringify(data));
}
function localRequest(req: IncomingMessage) {
  const host = req.headers.host || "";
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) return false;
  if (req.headers.origin && req.headers.origin !== `http://${host}`) return false;
  return !req.headers["sec-fetch-site"] || ["same-origin", "none"].includes(String(req.headers["sec-fetch-site"]));
}
async function body(req: IncomingMessage, limit = 2048): Promise<Record<string, unknown>> {
  let content = "";
  for await (const chunk of req) {
    content += String(chunk);
    if (content.length > limit) throw new Error("Solicitação inválida.");
  }
  const parsed: unknown = JSON.parse(content);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Solicitação inválida.");
  return parsed as Record<string, unknown>;
}

async function localChat(input: Record<string, unknown>) {
  const audio = typeof input.audioBase64 === "string" ? input.audioBase64 : "";
  const message = typeof input.message === "string" ? input.message.trim().slice(0, 4000) : "";
  if ((!message && !audio) || audio.length > 1_500_000 || (audio && !/^[A-Za-z0-9+/]+={0,2}$/.test(audio))) {
    return { error: "Mensagem ou áudio inválido." };
  }
  const history = Array.isArray(input.history) ? input.history.slice(-12) : [];
  const recentMessages = history.filter(item => item && typeof item.content === "string").map(item => ({
    senderName: item.role === "assistant" ? "Astra" : "Usuário", text: item.content.slice(0, 1200)
  }));
  const serviceUrl = pathToFileURL(resolve(root, "src/ai/aiService.js")).href;
  const { generateResponse } = await import(/* @vite-ignore */ serviceUrl) as { generateResponse: (data: Record<string, unknown>) => Promise<string> };
  if (audio && status().some(p => p.id === "groq" && p.enabled && p.configured)) {
    let transcript = "";
    try {
      const voiceUrl = pathToFileURL(resolve(root, "src/ai/voiceTranscription.js")).href;
      const { transcribeWithGroq } = await import(/* @vite-ignore */ voiceUrl) as { transcribeWithGroq: (bytes: Buffer, mime: string) => Promise<string> };
      transcript = await transcribeWithGroq(Buffer.from(audio, "base64"), String(input.mimeType || "audio/webm").split(";")[0].toLowerCase());
    } catch { /* Gemini pode processar o áudio quando a transcrição falha. */ }
    if (transcript) {
      const groqPath = resolve(root, "src/ai/providers/groqProvider.js");
      const groqUrl = pathToFileURL(groqPath).href + "?v=" + statSync(groqPath).mtimeMs;
      const { generateResponse: groqReply } = await import(/* @vite-ignore */ groqUrl) as { generateResponse: (data: Record<string, unknown>) => Promise<string> };
      const reply = await groqReply({ chatId: "personal-ai-user-owner", senderName: "Usuário", groupName: "Astra", recentMessages,
        prompt: `Responda em português brasileiro, de forma útil e concisa. Pedido atual: ${transcript}` });
      return { transcript, reply: String(reply) };
    }
  }
  const raw = await generateResponse({ chatId: "personal-ai-user-owner", senderName: "Usuário", groupName: "Astra",
    recentMessages, ...(audio ? { media: { type: "audio", mimeType: String(input.mimeType || "audio/webm").split(";")[0].slice(0, 80), data: Buffer.from(audio, "base64") } } : {}),
    prompt: audio ? 'Ouça o áudio e retorne somente JSON válido no formato {"transcript":"transcrição em português","reply":"resposta em português"}.' :
      `Responda em português brasileiro, de forma útil e concisa. Pedido atual: ${message}` });
  if (!audio) return { reply: String(raw) };
  try {
    const parsed = JSON.parse(String(raw).replace(/^```json\s*|\s*```$/g, ""));
    return { transcript: String(parsed.transcript || "Mensagem de voz"), reply: String(parsed.reply || "") };
  } catch { return { transcript: "Mensagem de voz", reply: String(raw) }; }
}
async function openKeys() {
  const wscript = resolve(process.env.SystemRoot || "C:/Windows", "System32/wscript.exe");
  const child = spawn(wscript, [resolve(root, "Configurar chaves de IA.vbs")], { detached: true, windowsHide: true, stdio: "ignore" });
  await new Promise<void>((done, fail) => { child.once("spawn", done); child.once("error", fail); });
  child.unref();
}

async function saveKeys(input: unknown) {
  if (!input || typeof input !== "object" || process.platform !== "win32") throw new Error("Chaves inválidas.");
  const supplied = input as Record<string, unknown>, values: Record<string, string> = {};
  for (const id of ids) {
    const name = `${id.toUpperCase()}_API_KEY`, value = supplied[name];
    if (value === undefined || value === "") continue;
    if (typeof value !== "string" || !/^[A-Za-z0-9_.-]{1,512}$/.test(value)) throw new Error("Chaves inválidas.");
    values[name] = value;
  }
  if (!Object.keys(values).length) throw new Error("Informe uma chave.");
  const shell = resolve(process.env.SystemRoot || "C:/Windows", "System32/WindowsPowerShell/v1.0/powershell.exe");
  await new Promise<void>((done, fail) => {
    const child = spawn(shell, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", resolve(root, "scripts/save-provider-keys.ps1")], { windowsHide: true, stdio: ["pipe", "ignore", "ignore"] });
    child.once("error", fail); child.once("exit", code => code === 0 ? done() : fail(new Error("Não foi possível salvar as chaves.")));
    child.stdin.on("error", () => {}); child.stdin.end(JSON.stringify(values));
  });
}

async function testProvider(id: ProviderId) {
  const serviceUrl = pathToFileURL(resolve(root, "src/diagnostics/aiDiagnosticsService.js")).href;
  const { testAIProviders } = await import(/* @vite-ignore */ serviceUrl) as {
    testAIProviders: (id: string) => Promise<Array<{ success: boolean; duration: number }>>;
  };
  const [result] = await testAIProviders(id);
  return { success: Boolean(result?.success), duration: result?.duration || 0 };
}

export function localAiSettings(): Plugin {
  return {
    name: "personal-ai-local-settings", apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split("?")[0];
        if (path !== "/api/local-ai-settings" && path !== "/api/local-ai-chat") return next();
        if (!localRequest(req)) return respond(res, 403, { error: "Disponível apenas neste computador." });
        void (async () => {
          if (req.method === "GET" && path === "/api/local-ai-settings") return respond(res, 200, { providers: status() });
          if (req.method !== "POST" || req.headers["x-personal-ai-local"] !== "1" ||
            !String(req.headers["content-type"] || "").startsWith("application/json")) return respond(res, 403, { error: "Solicitação não autorizada." });
          if (path === "/api/local-ai-chat") {
            try {
              const result = await localChat(await body(req, 1_550_000));
              return respond(res, "error" in result ? 400 : 200, result);
            } catch (error) {
              const code = (error as { code?: string })?.code;
              return respond(res, 503, { error: code === "NO_AI_PROVIDER" ? "Nenhum provedor habilitado com chave cadastrada." :
                "Os provedores disponíveis não conseguiram responder. Confira as chaves e os limites de uso." });
            }
          }
          const input = await body(req);
          if (input.action === "saveKeys") {
            try { await saveKeys(input.keys); return respond(res, 200, { providers: status() }); }
            catch { return respond(res, 400, { error: "Não foi possível salvar as chaves. Confira o formato e as permissões." }); }
          }
          if (input.action === "openKeys") { await openKeys(); return respond(res, 200, { ok: true }); }
          if (input.action === "test" && ids.includes(input.id as ProviderId)) {
            const provider = status().find(p => p.id === input.id);
            if (!provider?.enabled || !provider.configured) return respond(res, 400, { error: "Ative o provedor e cadastre uma chave antes de testar." });
            return respond(res, 200, await testProvider(provider.id));
          }
          if (input.action === "order") {
            const order = input.order;
            if (!Array.isArray(order) || order.length !== ids.length || new Set(order).size !== ids.length ||
              !order.every(id => ids.includes(id as ProviderId))) {
              return respond(res, 400, { error: "Ordem de provedores inválida." });
            }
            saveSettings({ ...readSettings(), providerOrder: order });
            return respond(res, 200, { providers: status() });
          }
          if (input.action !== "toggle" || !ids.includes(input.id as ProviderId) || typeof input.enabled !== "boolean") {
            return respond(res, 400, { error: "Provedor inválido." });
          }
          const settings = readSettings();
          const enabled = settings.providerEnabled && typeof settings.providerEnabled === "object" ? settings.providerEnabled as Record<string, unknown> : {};
          const updated = { ...settings, providerEnabled: { ...enabled, [input.id as string]: input.enabled } };
          saveSettings(updated);
          return respond(res, 200, { providers: status() });
        })().catch(() => respond(res, 500, { error: "Não foi possível atualizar a configuração local." }));
      });
    }
  };
}
