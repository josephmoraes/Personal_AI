"use client";
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { readJson } from "../lib/client-json";

type Gateway = { running: boolean; port: number; addresses: string[]; publicKey: string; previewRunning: boolean; previewHost: string; previewPort: number; error?: string };
export default function MobileConnectionSettings({ pair }: { pair: () => Promise<{ code: string; expiresAt: string }> }) {
  const [gateway, setGateway] = useState<Gateway | null>(null);
  const [address, setAddress] = useState("");
  const [qr, setQr] = useState({ value: "", image: "" });
  const [previewQr, setPreviewQr] = useState({ value: "", image: "" });
  const [code, setCode] = useState("");
  const [expires, setExpires] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const response = await fetch("/api/local-mobile-gateway", { cache: "no-store" });
    const result = await readJson<Gateway>(response);
    if (!response.ok || !Array.isArray(result.addresses)) throw new Error("Conexão local indisponível.");
    setGateway(result); setAddress(a => result.addresses.includes(a) ? a : result.addresses[0] || "");
  }, []);
  useEffect(() => {
    queueMicrotask(() => { void load().catch(() => setError("Conexão local indisponível.")); });
    const timer = setInterval(() => { void load().catch(() => {}); }, 5000);
    return () => clearInterval(timer);
  }, [load]);
  const running = gateway?.running, publicKey = gateway?.publicKey;
  const previewHost = gateway?.previewHost, previewPort = gateway?.previewPort, previewRunning = gateway?.previewRunning;
  const payload = running && publicKey && address ? "astra1:" + btoa(JSON.stringify({ host: address, port: 3180, key: publicKey })) : "";
  useEffect(() => {
    let live = true;
    if (!payload) return;
    void QRCode.toDataURL(payload, { width: 260, margin: 2 }).then(image => { if (live) setQr({ value: payload, image }); }).catch(() => setError("Não foi possível gerar o QR Code."));
    return () => { live = false; };
  }, [payload]);
  useEffect(() => {
    let live = true;
    if (!previewRunning || !previewHost) return;
    const value = `exp://${previewHost}:${previewPort}`;
    void QRCode.toDataURL(value, { width: 260, margin: 2 })
      .then(image => { if (live) setPreviewQr({ value, image }); }).catch(() => setError("Não foi possível gerar o QR da prévia."));
    return () => { live = false; };
  }, [previewRunning, previewHost, previewPort]);
  async function action(value: "start" | "stop" | "startPreview" | "stopPreview") {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/local-mobile-gateway", { method: "POST",
        headers: { "Content-Type": "application/json", "X-Astra-Local": "1" }, body: JSON.stringify({ action: value, address }) });
      const result = await readJson<Gateway>(response);
      if (!response.ok) throw new Error(result.error || "Falha na conexão.");
      setGateway(result); setAddress(a => result.addresses.includes(a) ? a : result.addresses[0] || "");
      if (value === "stop") { setCode(""); setExpires(""); }
    } catch (e) { setError(e instanceof Error ? e.message : "Falha na conexão."); }
    finally { setBusy(false); }
  }
  async function makeCode() {
    setBusy(true); setError("");
    try { const result = await pair(); setCode(result.code); setExpires(result.expiresAt); }
    catch { setError("Não foi possível gerar o código de pareamento."); }
    finally { setBusy(false); }
  }
  return <section className="personal-preferences mobile-connection">
    <header><h3>Aplicativo Android</h3><p>Conecte pela rede local ou escolha o IP Tailscale para sincronizar também fora do Wi-Fi.</p></header>
    <p>{gateway?.running ? "Conexão local ativa." : "Conexão local desligada."}</p>
    <button disabled={busy || !gateway} onClick={() => void action(gateway?.running ? "stop" : "start")}>
      {gateway?.running ? "Desativar conexão" : "Ativar conexão Android"}</button>
    {gateway?.running && <>
      <label>Endereço da rede <select value={address} onChange={e => setAddress(e.target.value)}>
        {gateway.addresses.map(a => <option key={a}>{a}</option>)}</select></label>
      {!gateway.addresses.length && <p>Nenhum endereço de rede privada encontrado.</p>}
      <h4>1. Abrir a prévia Android</h4>
      <p>Instale o Expo Go no celular. A prévia disponibiliza o código do app na rede local enquanto estiver ativa.</p>
      <button disabled={busy || !address} onClick={() => void action(previewRunning ? "stopPreview" : "startPreview")}>
        {previewRunning ? "Parar prévia Android" : "Iniciar prévia Android"}</button>
      {previewRunning && previewQr.value === `exp://${previewHost}:${previewPort}` && <img src={previewQr.image} alt="QR Code para abrir no Expo Go" width={220} height={220}/>}
      {previewRunning && <small>Aguarde a prévia iniciar antes de escanear no Expo Go.</small>}
      <h4>2. Conectar à sua Astra</h4>
      {payload && qr.value === payload && <img src={qr.image} alt="QR Code de conexão com a Astra" width={220} height={220}/>}
      <p>Escaneie o QR no app e informe o código de uso único.</p>
      {payload && <details><summary>Código de conexão para colar</summary><textarea readOnly value={payload} onFocus={e => e.target.select()}/></details>}
      <button disabled={busy} onClick={() => void makeCode()}>Gerar código de pareamento</button>
      {code && <p role="status"><strong>{code}</strong> · válido até {new Date(expires).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</p>}
    </>}
    {error && <p role="alert">{error}</p>}
    <small>Ao ativar a conexão, a Astra volta a aceitar o celular sempre que o painel iniciar.</small>
  </section>;
}
