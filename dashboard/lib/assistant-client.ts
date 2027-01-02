let localAvailable: Promise<boolean> | undefined;
function hasLocalAssistant() {
  if (typeof window === "undefined") return Promise.resolve(false);
  if ((window as Window & { __ASTRA_NATIVE__?: boolean }).__ASTRA_NATIVE__) return Promise.resolve(true);
  if (!["localhost", "127.0.0.1"].includes(window.location.hostname)) return Promise.resolve(false);
  return localAvailable ??= fetch("/api/local-ai-settings", { cache: "no-store" })
    .then(async response => response.ok && Array.isArray((await response.json() as { providers?: unknown }).providers)).catch(() => false);
}

/** Use the local Windows providers when the dashboard is running on this computer. */
export async function requestAssistant(body: Record<string, unknown>, signal?: AbortSignal) {
  const local = await hasLocalAssistant();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (local) headers["X-Personal-AI-Local-Chat"] = "1";
  const response = await fetch("/api/assistant", { method: "POST", headers, body: JSON.stringify(body), signal });
  if (!local || !response.ok) return response;
  const result = await response.clone().json() as { local?: boolean };
  if (!result.local) return response;
  const generated = await fetch("/api/local-ai-chat", { method: "POST", headers: { "Content-Type": "application/json", "X-Personal-AI-Local": "1" }, body: JSON.stringify(body), signal });
  if (!generated.ok) return generated;
  const reply = await generated.json() as { reply?: string; transcript?: string; error?: string };
  if (!reply.reply) return Response.json({ error: reply.error || "O provedor retornou uma resposta vazia." }, { status: 503 });
  const saved = await fetch("/api/assistant", { method: "POST", headers, body: JSON.stringify({ localResult: { ...reply, voice: Boolean(body.audioBase64) } }), signal });
  return saved.ok ? Response.json(reply) : saved;
}
