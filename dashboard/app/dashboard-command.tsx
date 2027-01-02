"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { readJson } from "../lib/client-json";
import { requestAssistant } from "../lib/assistant-client";
import { DashboardIcon } from "./dashboard-icons";

export default function DashboardCommand({ refresh }: { refresh: () => Promise<void> }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const [text, setText] = useState("");
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    alive.current = true;
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => { alive.current = false; window.removeEventListener("keydown", shortcut); };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const message = text.trim();
    if (!message || working) return;
    setWorking(true); setFailed(false); setNotice("Consultando o assistente…");
    try {
      const response = await requestAssistant({ message });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || "O assistente não respondeu.");
      setText("");
      let reply = result.reply || "";
      if (result.queued && result.commandId) {
        for (let attempt = 0; attempt < 30 && alive.current; attempt++) {
          await new Promise(resolve => setTimeout(resolve, 2000));
          if (!alive.current) return;
          const poll = await fetch("/api/assistant?commandId=" + encodeURIComponent(result.commandId), { cache: "no-store" });
          const state = await readJson(poll);
          if (!poll.ok || state.status === "failed") throw new Error(state.error || "A ponte não conseguiu responder.");
          if (state.status === "succeeded") { reply = state.reply || "Solicitação concluída."; break; }
        }
        if (!reply) throw new Error("A ponte demorou para responder. Confira o Assistente e a conexão local.");
      }
      if (alive.current) setNotice(reply || "Solicitação concluída.");
      await refresh();
    } catch (error) {
      if (alive.current) { setFailed(true); setNotice(error instanceof Error ? error.message : "Falha ao consultar o assistente."); }
    } finally { if (alive.current) setWorking(false); }
  }

  return <div className="dashboard-command-wrap">
    <form className="dashboard-command" onSubmit={submit}>
      <DashboardIcon name="sparkle" size={21}/>
      <input ref={inputRef} aria-label="Pergunte ao Astra" placeholder="Pergunte à sua IA ou pressione Ctrl+K…" value={text} onChange={event => setText(event.target.value)} maxLength={4000}/>
      <button type="submit" disabled={working || !text.trim()} aria-label="Enviar comando">{working ? "…" : text.trim() ? "Enviar" : <kbd>Ctrl K</kbd>}</button>
    </form>
    {notice && <div className={"dashboard-command-notice" + (failed ? " error" : "")} role="status">
      <DashboardIcon name="sparkle" size={18}/><span>{notice}</span>
      <button type="button" aria-label="Fechar resposta" onClick={() => setNotice("")}><DashboardIcon name="close" size={16}/></button>
    </div>}
  </div>;
}
