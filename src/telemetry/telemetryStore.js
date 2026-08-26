import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = path.resolve(ROOT, "data/telemetry.json");
const EMPTY = { messageCount: 0, aiRequestCount: 0, aiFailureCount: 0, conversations: {}, providers: {}, logs: [] };
let cache;

function load() {
  if (cache) return cache;
  try { cache = { ...EMPTY, ...JSON.parse(fs.readFileSync(FILE, "utf8")) }; }
  catch { cache = structuredClone(EMPTY); }
  return cache;
}
function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const temporary = `${FILE}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(cache, null, 2), "utf8");
  fs.renameSync(temporary, FILE);
}
function log(source, level, message) {
  const state = load();
  state.logs = [{ id: crypto.randomUUID(), source, level, message, at: new Date().toISOString() }, ...(state.logs || [])].slice(0, 300);
}
export function recordMessage({ chatId, kind, name, direction, senderName, text, provider = null, aiResponded = false }) {
  if (!chatId || !text) return;
  const state = load(); const now = new Date().toISOString();
  const current = state.conversations[chatId] || { id: chatId, kind, channel: "whatsapp", name: name || "Conversa", messageCount: 0, aiReplyCount: 0, messages: [] };
  current.kind = kind; current.name = name || current.name; current.lastMessage = String(text).slice(0, 240); current.lastMessageAt = now; current.messageCount += 1; current.aiReplyCount += aiResponded ? 1 : 0; current.lastProvider = provider || current.lastProvider || null;
  current.messages = [...(current.messages || []), { id: crypto.randomUUID(), direction, senderName: senderName || "", content: String(text).slice(0, 2000), provider, aiResponded, createdAt: now }].slice(-200);
  state.conversations[chatId] = current; state.messageCount += 1; save();
}
export function recordProviderResult({ id, name, model, duration, success, error }) {
  if (!["gemini", "groq", "openrouter"].includes(id)) return;
  const state = load(); const current = state.providers[id] || { id, name, model, requestCount: 0, failureCount: 0 };
  current.name = name; current.model = model || current.model || ""; current.latencyMs = duration; current.requestCount += 1; current.failureCount += success ? 0 : 1; current.lastUsedAt = new Date().toISOString(); current.lastError = success ? null : String(error || "Erro desconhecido").slice(0, 500); current.available = success;
  state.providers[id] = current; state.aiRequestCount += 1; state.aiFailureCount += success ? 0 : 1; log(id, success ? "info" : "error", success ? `${name} respondeu em ${duration}ms` : `${name} falhou: ${current.lastError}`); save();
}
export function getTelemetrySnapshot() {
  const state = load();
  return { messageCount: state.messageCount, aiRequestCount: state.aiRequestCount, aiFailureCount: state.aiFailureCount, conversations: Object.values(state.conversations).map(({ messages, ...conversation }) => conversation).sort((a, b) => Date.parse(b.lastMessageAt || 0) - Date.parse(a.lastMessageAt || 0)), providers: Object.values(state.providers), logs: state.logs || [] };
}
export function getTelemetrySyncSnapshot() {
  const state = load();
  const conversations = Object.values(state.conversations)
    .sort((a, b) => Date.parse(b.lastMessageAt || 0) - Date.parse(a.lastMessageAt || 0))
    .slice(0, 50);
  const histories = Object.fromEntries(conversations.slice(0, 25).map(conversation => [
    conversation.id,
    (conversation.messages || []).slice(-40).map(message => ({ ...message, content: String(message.content || "").slice(0, 1000) })),
  ]));
  return { ...getTelemetrySnapshot(), conversations: conversations.map(({ messages, ...conversation }) => conversation), histories };
}
export function getConversationHistory(chatId) { return [...(load().conversations?.[chatId]?.messages || [])]; }
