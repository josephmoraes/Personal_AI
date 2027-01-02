"use client";

import { useState, type FormEvent } from "react";
import { focusDurations, personalPreferences, preferredCategories, type PersonalPreferences } from "../lib/personal-preferences";

export default function PersonalPreferencesSettings({ value, save }: {
  value?: PersonalPreferences; save: (preferences: PersonalPreferences) => Promise<void>;
}) {
  const [draft, setDraft] = useState(() => personalPreferences(value));
  const [memory, setMemory] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  function change(next: PersonalPreferences) { setDraft(next); setDirty(true); setNotice(""); }
  function addMemory() {
    const text = memory.trim();
    if (!text || draft.memories.includes(text) || draft.memories.length >= 30) return;
    change({ ...draft, memories: [...draft.memories, text] }); setMemory("");
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setNotice("");
    try { await save(draft); setDirty(false); setNotice("Preferências salvas."); }
    catch { setNotice("Não foi possível salvar. Tente novamente."); }
    finally { setBusy(false); }
  }
  return <section className="personal-preferences">
    <header><h3>Preferências pessoais</h3><p>Escolha como o painel funciona e quais informações deseja guardar.</p></header>
    <form onSubmit={submit}>
      <div className="preference-fields">
        <label>Duração do Modo Foco<select value={draft.focusMinutes} onChange={e => change({ ...draft, focusMinutes: Number(e.target.value) as PersonalPreferences["focusMinutes"] })}>
          {focusDurations.map(minutes => <option key={minutes} value={minutes}>{minutes} minutos</option>)}
        </select></label>
        <label>Categoria preferida<select value={draft.preferredCategory} onChange={e => change({ ...draft, preferredCategory: e.target.value as PersonalPreferences["preferredCategory"] })}>
          {preferredCategories.map(category => <option key={category} value={category}>{category || "Sem preferência"}</option>)}
        </select></label>
        <label>Estilo do resumo financeiro<select value={draft.responseStyle} onChange={e => change({ ...draft, responseStyle: e.target.value as PersonalPreferences["responseStyle"] })}>
          <option value="detailed">Detalhadas</option><option value="concise">Curtas</option>
        </select></label>
      </div>
      <div className="preference-memories"><h4>Memórias pessoais</h4><p>Guarde apenas o que quiser lembrar. Estes registros ficam no banco do Astra e podem ser removidos aqui.</p>
        <div className="preference-add"><input value={memory} maxLength={300} placeholder="Ex.: Prefiro reuniões pela manhã" onChange={e => setMemory(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addMemory(); } }}/>
          <button type="button" disabled={!memory.trim() || draft.memories.length >= 30} onClick={addMemory}>Adicionar</button></div>
        {draft.memories.map((text, index) => <div className="preference-memory" key={text}><span>{text}</span>
          <button type="button" aria-label={`Remover memória ${index + 1}`} onClick={() => change({ ...draft, memories: draft.memories.filter((_, i) => i !== index) })}>Remover</button></div>)}
        {!draft.memories.length && <small>Nenhuma memória pessoal salva.</small>}
      </div>
      <div className="preference-actions"><button className="primary-button" disabled={!dirty || busy}>{busy ? "Salvando…" : "Salvar preferências"}</button><span role="status">{notice}</span></div>
    </form>
  </section>;
}
