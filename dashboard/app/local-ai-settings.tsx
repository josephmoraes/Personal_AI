"use client";

import { useCallback, useEffect, useState } from "react";
import { readJson } from "../lib/client-json";

type Provider = { id: "gemini" | "groq" | "openrouter"; enabled: boolean; configured: boolean };
const names = { gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter" };

export default function LocalAiSettings({ showOrder = false }: { showOrder?: boolean }) {
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [keys, setKeys] = useState<Record<string, string>>({});
  const mobile = typeof window !== "undefined" && Boolean((window as Window & { __ASTRA_NATIVE__?: boolean }).__ASTRA_NATIVE__);
  async function saveMobileKeys() {
    setBusy(true); setNotice(""); setError("");
    try {
      const response = await fetch("/api/local-ai-settings", { method: "POST", headers: { "Content-Type": "application/json", "X-Personal-AI-Local": "1" }, body: JSON.stringify({ action: "saveKeys", keys }) });
      const result = await readJson<{ providers?: Provider[]; error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "Não foi possível salvar.");
      if (result.providers) setProviders(result.providers);
      setKeys({}); setEditing(false); setNotice("Chaves salvas no computador.");
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao salvar."); }
    finally { setBusy(false); }
  }
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/local-ai-settings", { cache: "no-store" });
      const result = await readJson<{ providers?: Provider[]; error?: string }>(response);
      if (!response.ok || !Array.isArray(result.providers)) throw new Error(result.error || "Controles locais indisponíveis.");
      setProviders(result.providers); setError("");
    } catch { setError("Os controles de chaves estão disponíveis no Astra local no Windows."); }
  }, []);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load(); });
    const timer = setInterval(load, 10000);
    window.addEventListener("focus", load);
    return () => { active = false; clearInterval(timer); window.removeEventListener("focus", load); };
  }, [load]);
  async function action(input: Record<string, unknown>) {
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/local-ai-settings", { method: "POST", headers: { "Content-Type": "application/json", "X-Personal-AI-Local": "1" }, body: JSON.stringify(input) });
      const result = await readJson<{ providers?: Provider[]; error?: string; success?: boolean; duration?: number }>(response);
      if (!response.ok) throw new Error(result.error || "Não foi possível salvar.");
      if (result.providers) setProviders(result.providers);
      setNotice(input.action === "openKeys" ? "Janela de cadastro aberta. Salve as chaves nela." : input.action === "test" ?
        (result.success ? `${names[input.id as Provider["id"]]} respondeu em ${result.duration} ms.` : "O provedor não respondeu. Confira a chave, o modelo e os limites da conta.") : "Configuração atualizada.");
    } catch (e) { setNotice(e instanceof Error ? e.message : "Ação não concluída."); }
    finally { setBusy(false); }
  }
  function move(index: number, direction: number) {
    if (!providers) return;
    const target = index + direction;
    if (target < 0 || target >= providers.length) return;
    const next = [...providers];
    [next[index], next[target]] = [next[target], next[index]];
    void action({ action: "order", order: next.map(provider => provider.id) });
  }
  return <section className="personal-preferences local-ai-settings">
    <header><h3>Provedores de IA</h3><p>{showOrder ? "A ordem define qual provedor o Astra tenta primeiro. Os demais são usados em caso de falha compatível." : "Gerencie as chaves locais e escolha quais provedores podem responder."}</p></header>
    {error && <p role="status">{error}</p>}
    {providers?.map((provider, index) => <div className="local-ai-row" key={provider.id}>
      <div><strong>{showOrder ? `${index + 1}. ` : ""}{names[provider.id]}</strong><small>{provider.configured ? "Chave cadastrada" : "Sem chave cadastrada"}</small></div>
      <div className="local-ai-controls">{showOrder && <><button type="button" aria-label={`Subir ${names[provider.id]}`} disabled={busy || index === 0} onClick={() => move(index, -1)}>↑</button><button type="button" aria-label={`Descer ${names[provider.id]}`} disabled={busy || index === providers.length - 1} onClick={() => move(index, 1)}>↓</button></>}<button type="button" disabled={busy || !provider.enabled || !provider.configured} onClick={() => void action({ action: "test", id: provider.id })}>Testar</button>
      <button type="button" role="switch" aria-checked={provider.enabled} aria-label={`Ativar ${names[provider.id]}`} disabled={busy}
        className={"local-ai-toggle" + (provider.enabled ? " on" : "")} onClick={() => void action({ action: "toggle", id: provider.id, enabled: !provider.enabled })}>
        {provider.enabled ? "Ativado" : "Desativado"}</button></div>
    </div>)}
    {providers && (mobile ? <button type="button" className="primary-button" disabled={busy} onClick={() => { setEditing(v => !v); setKeys({}); }}> {editing ? "Cancelar" : "Cadastrar ou substituir chaves"} </button> : <button type="button" className="primary-button" disabled={busy} onClick={() => void action({ action: "openKeys" })}>Cadastrar ou substituir chaves</button>)}
    {mobile && editing && <div className="settings-grid">{(Object.keys(names) as Provider["id"][]).map(id => {
      const name = `${id.toUpperCase()}_API_KEY`;
      return <label key={id}><span>{names[id]}</span><input type="password" autoComplete="off" value={keys[name] || ""} placeholder="Manter chave atual" onChange={e => setKeys(old => ({ ...old, [name]: e.target.value.trim() }))}/></label>;
    })}<button type="button" disabled={busy || !Object.values(keys).some(Boolean)} onClick={() => void saveMobileKeys()}>Salvar chaves</button></div>}
    <p role="status">{notice || (mobile ? "As chaves são enviadas pelo pareamento cifrado e ficam no computador. " : "As chaves são digitadas na janela local do Windows. ") + "Testar envia uma solicitação ao provedor e pode consumir cota."}</p>
  </section>;
}
