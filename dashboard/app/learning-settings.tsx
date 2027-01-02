"use client";

import { useCallback, useEffect, useState } from "react";
import { readJson } from "../lib/client-json";
import { learningId, learningValues, type LearningKind, type LearningPreference, type LearningSuggestion } from "../lib/learning-core";
import { newsTopics } from "../lib/news-core";

type View = { enabled: boolean; approved: LearningPreference[]; suggestions: LearningSuggestion[] };
function label(p: LearningPreference) {
  return p.kind === "taskCategory" ? `Categoria de tarefas · ${p.value}` : `Notícias · ${newsTopics.find(t => t.id === p.value)?.label || p.value}`;
}

export default function LearningSettings() {
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/learning", { cache: "no-store" });
      if (!response.ok) throw new Error();
      setView(await readJson<View>(response));
    } catch { setNotice("Não foi possível carregar o aprendizado."); }
  }, []);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load(); });
    return () => { active = false; };
  }, [load]);
  async function action(input: Record<string, unknown>) {
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/learning", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
      const result = await readJson<View & { error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "Ação não concluída.");
      setView(result); setNotice("Alterações salvas.");
    } catch (e) { setNotice(e instanceof Error ? e.message : "Ação não concluída."); }
    finally { setBusy(false); }
  }
  return <section className="personal-preferences learning-settings">
    <header><h3>Aprendizado de preferências</h3><p>A Astra sugere interesses a partir de categorias de tarefas concluídas e notícias abertas em dias diferentes.</p></header>
    {view && <>
      <label className="learning-toggle"><input type="checkbox" checked={view.enabled} disabled={busy}
        onChange={e => void action({ action: "enable", enabled: e.target.checked })}/> Permitir aprendizado gradual</label>
      <p>Quando ativado, são registrados apenas a categoria ou o assunto e o dia, por até 30 dias. As notícias incluem assuntos variados para descoberta. Títulos e conteúdo não são registrados. Cada sugestão exige sua aprovação.</p>
      {view.enabled && <div className="learning-group"><h4>Sugestões para revisar</h4>
        {view.suggestions.map(p => <div className="preference-memory" key={learningId(p)}><span>{label(p)}<small>Observado em {p.days} dias</small></span>
          <button disabled={busy} onClick={() => void action({ action: "approve", preference: p })}>Aprovar</button>
          <button disabled={busy} onClick={() => void action({ action: "dismiss", preference: p })}>Dispensar</button></div>)}
        {!view.suggestions.length && <small>Ainda não há padrões suficientes. Uma sugestão aparece após observações em pelo menos 3 dias.</small>}
        <button className="home-inline-link" disabled={busy} onClick={() => void load()}>Atualizar sugestões</button>
      </div>}
      <div className="learning-group"><h4>Preferências aprovadas</h4>
        {view.approved.map(p => <div className="preference-memory" key={learningId(p)}><span>{label(p)}</span>
          <label>Corrigir para <select disabled={busy} value={p.value} onChange={e => void action({ action: "correct", previous: p, preference: { kind: p.kind as LearningKind, value: e.target.value } })}>
            {learningValues(p.kind).map(value => <option key={value} value={value}>{p.kind === "newsTopic" ? newsTopics.find(t => t.id === value)?.label : value}</option>)}
          </select></label>
          <button disabled={busy} onClick={() => void action({ action: "remove", preference: p })}>Remover</button></div>)}
        {!view.approved.length && <small>Nenhuma preferência aprovada.</small>}
      </div>
      <p>Ao pausar, a coleta e o uso das preferências aprendidas param. As preferências manuais continuam valendo.</p>
      <button className="local-ai-toggle" disabled={busy} onClick={() => { if (window.confirm("Apagar todas as preferências aprendidas e o histórico de observações?")) void action({ action: "reset" }); }}>Apagar aprendizado</button>
    </>}
    <p role="status">{notice}</p>
  </section>;
}
