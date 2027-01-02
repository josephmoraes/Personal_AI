import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
import { createServer as createNetServer } from "node:net";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import nacl from "tweetnacl";
import type { Plugin } from "vite";

const port = 3180;
const keyPath = resolve(process.cwd(), "../.runtime/mobile-gateway-key.json");
const enabledPath = resolve(keyPath, "../mobile-gateway-enabled");
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");
function bytes(value: unknown, length?: number) {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new Error("Invalid envelope");
  const result = Buffer.from(value, "base64");
  if (length && result.length !== length) throw new Error("Invalid envelope");
  return new Uint8Array(result);
}
function keys() {
  if (existsSync(keyPath)) {
    const value = JSON.parse(readFileSync(keyPath, "utf8"));
    const secretKey = bytes(value.secretKey, 32);
    return nacl.box.keyPair.fromSecretKey(secretKey);
  }
  const pair = nacl.box.keyPair();
  mkdirSync(resolve(keyPath, ".."), { recursive: true });
  writeFileSync(keyPath, JSON.stringify({ secretKey: b64(pair.secretKey) }), { mode: 0o600, flag: "wx" });
  return pair;
}
function isLocalAddress(address: string) {
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address);
}
function addresses() {
  return [...new Set(Object.values(networkInterfaces()).flatMap(list => list || [])
    .filter(a => a.family === "IPv4" && !a.internal && isLocalAddress(a.address))
    .map(a => a.address))];
}
function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(JSON.stringify(value));
}
async function readBody(req: IncomingMessage, limit = 100000) {
  const chunks: Buffer[] = []; let size = 0;
  for await (const chunk of req) {
    const b = Buffer.from(chunk); size += b.length;
    if (size > limit) throw new Error("Too large");
    chunks.push(b);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
}
type Inner = { method?: string; action?: string; body?: Record<string, unknown>; token?: string; commandId?: string; view?: string; timestamp?: number };
const desktopMethods: Record<string, readonly string[]> = {
  admin: ["GET", "POST"], assistant: ["GET", "POST"], finance: ["GET", "POST"], learning: ["GET", "POST"],
  news: ["GET", "POST"], notes: ["GET", "POST"], notifications: ["GET", "POST"], pending: ["GET", "POST"],
  personal: ["GET", "POST"], profile: ["GET", "POST"], wellness: ["GET", "POST"],
  "local-ai-settings": ["GET", "POST"], "local-ai-chat": ["POST"], "sync-items": ["POST"]
};
export function desktopTarget(path: unknown, method: unknown) {
  if (typeof path !== "string" || path.length > 2048 || !path.startsWith("/api/")) return null;
  const url = new URL(path, "http://localhost");
  const match = /^\/api\/([a-z-]+)$/.exec(url.pathname);
  if (url.origin !== "http://localhost" || !match || typeof method !== "string" || !Object.hasOwn(desktopMethods, match[1]) || !desktopMethods[match[1]].includes(method)) return null;
  return url.pathname + url.search;
}
async function forward(inner: Inner) {
  const token = typeof inner.token === "string" && /^[a-f0-9]{64}$/.test(inner.token) ? inner.token : "";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const base = "http://localhost:3100";
  const call = (path: string, init: RequestInit) => fetch(base + path, { ...init, signal: AbortSignal.timeout(120000) });
  if (inner.method === "POST" && inner.action === "desktopRpc") {
    if (!token) return { status: 401, data: { error: "Pareamento necessário." } };
    const auth = await call("/api/mobile?deviceAuth=1", { headers });
    const context = await auth.json() as { user?: { role?: string } };
    if (!auth.ok || context.user?.role !== "owner") return { status: 403, data: { error: "Acesso negado." } };
    const method = inner.body?.method, path = desktopTarget(inner.body?.path, method), body = inner.body?.body;
    if (!path || typeof method !== "string" || body !== undefined && (typeof body !== "string" || body.length > 1600000))
      return { status: 400, data: { error: "Solicitação inválida." } };
    const rpcHeaders: Record<string, string> = { "Content-Type": "application/json" };
    if (path.startsWith("/api/local-ai-") ) rpcHeaders["X-Personal-AI-Local"] = "1";
    if (path.startsWith("/api/assistant")) rpcHeaders["X-Personal-AI-Local-Chat"] = "1";
    const response = await call(path, { method, headers: rpcHeaders, redirect: "error", ...(method !== "GET" && typeof body === "string" ? { body } : {}) });
    return { status: 200, data: { status: response.status, body: await response.text(), contentType: response.headers.get("content-type") || "application/json" } };
  }
  if (inner.view === "personal" && inner.method === "GET" || inner.method === "POST" && ["financeEntry", "wellnessLog"].includes(inner.action || "")) {
    if (!token) return { status: 401, data: { error: "Pareamento necessário." } };
    const auth = await call("/api/mobile?deviceAuth=1", { headers });
    const context = await auth.json() as { user?: { role?: string } };
    if (!auth.ok || context.user?.role !== "owner") return { status: 403, data: { error: "Acesso negado." } };
    if (inner.method === "GET") {
      const responses = await Promise.all(["/api/finance", "/api/profile", "/api/wellness"].map(path => call(path, { headers })));
      if (responses.some(r => !r.ok)) return { status: 503, data: { error: "Resumo pessoal indisponível." } };
      const [finance, profile, wellness] = await Promise.all(responses.map(r => r.json()));
      return { status: 200, data: { finance, profile, wellness } };
    }
    const path = inner.action === "financeEntry" ? "/api/finance" : "/api/wellness";
    const body = inner.action === "financeEntry" ? { ...inner.body, action: "entryCreate" } : { action: "log", log: inner.body?.log };
    const response = await call(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
  }
  if (inner.method === "POST" && inner.action === "assistantChat") {
    if (!token) return { status: 401, data: { error: "Pareamento necessário." } };
    const auth = await call("/api/mobile?deviceAuth=1", { headers });
    const context = await auth.json() as { user?: { role?: string }; error?: string };
    if (!auth.ok || context.user?.role !== "owner") return { status: 403, data: { error: "Acesso negado." } };
    const message = typeof inner.body?.message === "string" ? inner.body.message.trim().slice(0, 4000) : "";
    if (!message) return { status: 400, data: { error: "Escreva uma mensagem." } };
    const localHeaders = { "Content-Type": "application/json", "X-Personal-AI-Local-Chat": "1" };
    const body = { message, history: Array.isArray(inner.body?.history) ? inner.body.history.slice(-12) : [] };
    const first = await call("/api/assistant", { method: "POST", headers: localHeaders, body: JSON.stringify(body) });
    const result = await first.json() as { local?: boolean; reply?: string; error?: string };
    if (!first.ok || !result.local) return { status: first.status, data: result };
    const generated = await call("/api/local-ai-chat", { method: "POST", headers: { "Content-Type": "application/json", "X-Personal-AI-Local": "1" }, body: JSON.stringify(body) });
    const reply = await generated.json() as { reply?: string; error?: string };
    if (!generated.ok || !reply.reply) return { status: generated.status === 200 ? 503 : generated.status, data: reply };
    const saved = await call("/api/assistant", { method: "POST", headers: localHeaders, body: JSON.stringify({ localResult: reply }) });
    return { status: saved.status, data: saved.ok ? reply : { error: "Não foi possível salvar a resposta." } };
  }
  let path = "/api/mobile";
  if (inner.method === "GET") {
    if (!token) return { status: 401, data: { error: "Pareamento necessário." } };
    if (inner.commandId && /^[a-zA-Z0-9_-]{1,80}$/.test(inner.commandId)) path += "?commandId=" + encodeURIComponent(inner.commandId);
  } else if (inner.method === "POST") {
    if (!["pair", "createTask", "toggleTask", "createAlarm"].includes(inner.action || "")) return { status: 403, data: { error: "Ação não permitida." } };
    if (inner.action !== "pair" && !token) return { status: 401, data: { error: "Pareamento necessário." } };
  } else if (inner.method !== "DELETE" || !token) return { status: 403, data: { error: "Ação não permitida." } };
  const supplied = inner.body || {};
  const allowedBody = inner.action === "pair" ? { code: supplied.code, name: supplied.name } :
    inner.action === "createTask" ? { title: supplied.title, content: supplied.content } :
    inner.action === "toggleTask" ? { id: supplied.id } :
    inner.action === "createAlarm" ? { title: supplied.title, description: supplied.description, scheduleType: supplied.scheduleType,
      dailyTime: supplied.dailyTime, runAt: supplied.runAt, whatsappAlert: false } : {};
  const response = await call(path, { method: inner.method, headers,
    ...(inner.method === "POST" ? { body: JSON.stringify({ ...allowedBody, action: inner.action }) } : {}) });
  return { status: response.status, data: await response.json() };
}

export function createMobileHandler(pair: nacl.BoxKeyPair, dispatch = forward) {
  const seen = new Map<string, number>(), rates = new Map<string, { count: number; until: number }>();
  return async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== "POST" || req.url !== "/v1" || !String(req.headers["content-type"] || "").startsWith("application/json"))
      return json(res, 404, { error: "Not found" });
    const now = Date.now(), ip = req.socket.remoteAddress || "unknown";
    for (const [k, v] of rates) if (v.until < now) rates.delete(k);
    for (const [k, v] of seen) if (v < now) seen.delete(k);
    const rate = rates.get(ip) || { count: 0, until: now + 60000 };
    if (++rate.count > 120 || rates.size > 1000 || seen.size > 20000) return json(res, 429, { error: "Too many requests" });
    rates.set(ip, rate);
    let publicKey: Uint8Array, nonce: Uint8Array;
    try {
      const envelope = await readBody(req, 3000000);
      publicKey = bytes(envelope.publicKey, 32); nonce = bytes(envelope.nonce, 24);
      const cipher = bytes(envelope.ciphertext);
      const plain = nacl.box.open(cipher, nonce, publicKey, pair.secretKey);
      if (!plain) throw new Error("Invalid envelope");
      const inner = JSON.parse(Buffer.from(plain).toString("utf8")) as Inner;
      const key = b64(publicKey) + ":" + b64(nonce);
      if (!Number.isSafeInteger(inner.timestamp) || Math.abs(now - Number(inner.timestamp)) > 120000 || seen.has(key)) throw new Error("Expired");
      seen.set(key, now + 240000);
      let result;
      try { result = await dispatch(inner); } catch { result = { status: 503, data: { error: "A Astra no computador não respondeu." } }; }
      const responseNonce = new Uint8Array(randomBytes(24));
      const response = nacl.box(new Uint8Array(Buffer.from(JSON.stringify(result))), responseNonce, publicKey, pair.secretKey);
      return json(res, 200, { nonce: b64(responseNonce), ciphertext: b64(response) });
    } catch { return json(res, 400, { error: "Invalid envelope" }); }
  };
}

export function mobileGateway(): Plugin {
  let server: Server | null = null;
  let starting: Promise<void> | null = null;
  let pair: nacl.BoxKeyPair | null = null;
  let preview: ChildProcess | null = null, previewHost = "";
  const status = () => ({ running: Boolean(server?.listening), port, addresses: addresses(), publicKey: pair ? b64(pair.publicKey) : "",
    previewRunning: Boolean(preview && preview.exitCode === null), previewHost, previewPort: 8081 });
  function stopPreview() {
    const child = preview; preview = null; previewHost = "";
    if (!child?.pid || child.exitCode !== null) return;
    if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    else child.kill();
  }
  async function startPreview(host: string) {
    if (preview || !addresses().includes(host)) throw new Error("Invalid preview address");
    await new Promise<void>((done, fail) => {
      const probe = createNetServer();
      probe.once("error", fail);
      probe.listen(8081, "0.0.0.0", () => probe.close(() => done()));
    });
    const root = resolve(process.cwd(), "../apps/android"), cli = resolve(root, "node_modules/expo/bin/cli");
    const log = resolve(process.cwd(), "../.runtime/android-preview.log");
    mkdirSync(resolve(log, ".."), { recursive: true });
    const fd = openSync(log, "a");
    try {
      const child = spawn(process.execPath, [cli, "start", "--lan", "--port", "8081", "--clear"], {
        cwd: root, windowsHide: true, stdio: ["ignore", fd, fd],
        env: { ...process.env, EXPO_NO_TELEMETRY: "1", REACT_NATIVE_PACKAGER_HOSTNAME: host }
      });
      preview = child; previewHost = host;
      const clear = () => { if (preview === child) { preview = null; previewHost = ""; } };
      child.once("exit", clear); child.once("error", clear);
    } finally { closeSync(fd); }
  }
  function start() {
    if (server?.listening) return Promise.resolve();
    if (starting) return starting;
    starting = (async () => {
      pair = keys();
      const handler = createMobileHandler(pair);
      const next = createServer((request, response) => {
        const source = request.socket.remoteAddress || "";
        const destination = request.socket.localAddress || "";
        if (!isLocalAddress(source) || !isLocalAddress(destination)) {
          return json(response, 403, { error: "Conecte o celular à mesma rede local do computador." });
        }
        void handler(request, response);
      });
      await new Promise<void>((done, fail) => { next.once("error", fail); next.listen(port, "0.0.0.0", done); });
      server = next;
    })().finally(() => { starting = null; });
    return starting;
  }
  async function stop() {
    stopPreview();
    await starting?.catch(() => {});
    const current = server; server = null;
    if (current) await new Promise<void>(done => current.close(() => done()));
  }
  return { name: "astra-mobile-gateway", apply: "serve", configureServer(vite) {
    vite.httpServer?.once("close", () => { void stop(); });
    vite.httpServer?.once("listening", () => {
      if (existsSync(enabledPath)) void start().catch(error => vite.config.logger.error(String(error)));
    });
    vite.middlewares.use((req, res, next) => {
      if (req.url?.split("?")[0] !== "/api/local-mobile-gateway") return next();
      const host = req.headers.host || "";
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host) || req.headers.origin && req.headers.origin !== "http://" + host ||
        req.headers["sec-fetch-site"] && !["same-origin", "none"].includes(String(req.headers["sec-fetch-site"]))) return json(res, 403, { error: "Acesso local necessário." });
      void (async () => {
        if (req.method === "GET") return json(res, 200, status());
        if (req.method !== "POST" || req.headers["x-astra-local"] !== "1") return json(res, 403, { error: "Acesso negado." });
        const body = await readBody(req, 1024);
        if (body.action === "startPreview") {
          if (!server?.listening || typeof body.address !== "string") return json(res, 400, { error: "Ative a conexão e escolha a rede." });
          try { await startPreview(body.address); }
          catch { return json(res, 409, { error: "Não foi possível iniciar a prévia. Verifique a rede e se a porta 8081 está livre." }); }
        } else if (body.action === "stopPreview") stopPreview();
        else if (body.action === "start") {
          await start();
          writeFileSync(enabledPath, "");
        } else if (body.action === "stop") {
          rmSync(enabledPath, { force: true });
          await stop();
        }
        else if (body.action !== "start") return json(res, 400, { error: "Ação inválida." });
        return json(res, 200, status());
      })().catch(() => json(res, 500, { error: "Não foi possível abrir a conexão local. Verifique se a porta 3180 está livre." }));
    });
  } };
}
