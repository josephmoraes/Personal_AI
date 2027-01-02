"use client";

import { useEffect, useState, type FormEvent } from "react";
import { readJson } from "../lib/client-json";
import "./notes-dashboard.css";

type Item = { id: string; type: "note" | "task" | "reminder"; title: string; content: string; category: string; pinned: boolean; status: string; dueAt: string | null; updatedAt: string };
type NoteData = { notes: Item[]; candidates: Item[]; links: { noteId: string; itemId: string }[] };
const blank = () => ({ title: "", content: "", category: "Pessoal", pinned: false });
const categories = ["Pessoal", "Trabalho", "Estudos", "Ideias", "Projetos", "Outros"];
const dateLabel = (value: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(value));
const normalized = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

export function NoteReminderRuntime({ refresh }: { refresh: () => Promise<void> }) {
  const [due, setDue] = useState<{ id: string; title: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let mounted = true;
    async function check() {
      try {
        const response = await fetch("/api/notes?due=1", { cache: "no-store" });
        const result = await readJson<{ due: { id: string; title: string } | null }>(response);
        if (mounted && response.ok) setDue(result.due);
      } catch { /* Retry on the next poll. */ }
    }
    void check();
    const timer = setInterval(check, 15000);
    return () => { mounted = false; clearInterval(timer); };
  }, []);
  async function acknowledge() {
    if (!due) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ackReminder", id: due.id }) });
      if (!response.ok) throw new Error("Não foi possível confirmar o lembrete.");
      setDue(null); void refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao confirmar."); }
    finally { setBusy(false); }
  }
  if (!due) return null;
  return <div className="alarm-backdrop" role="alertdialog" aria-modal="true" aria-label="Lembrete de nota">
    <section className="alarm-ringing"><div className="alarm-pulse">◷</div><span>LEMBRETE</span><h2>{due.title}</h2>
      {error && <p role="alert">{error}</p>}<div><button className="dismiss" disabled={busy} onClick={() => void acknowledge()}>Entendi</button></div>
    </section>
  </div>;
}

export default function NotesDashboard({ refresh }: { refresh: () => Promise<void> }) {
  const [data, setData] = useState<NoteData>({ notes: [], candidates: [], links: [] });
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(blank);
  const [dirty, setDirty] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [linkId, setLinkId] = useState("");
  const [linkType, setLinkType] = useState<"task" | "reminder">("task");
  const [linkTitle, setLinkTitle] = useState("");
  const [linkDate, setLinkDate] = useState("");

  useEffect(() => {
    if (!dirty) return;
    const beforeNavigation = (event: Event) => {
      if (!window.confirm("Descartar as alterações não salvas?")) event.preventDefault();
    };
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("personal-ai-before-navigation", beforeNavigation);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("personal-ai-before-navigation", beforeNavigation);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [dirty]);

  async function load() {
    const response = await fetch("/api/notes", { cache: "no-store" });
    const result = await readJson<NoteData & { error?: string }>(response);
    if (!response.ok) throw new Error(result.error || "Falha ao carregar notas.");
    setData(result);
  }
  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      try {
        const response = await fetch("/api/notes", { cache: "no-store" });
        const result = await readJson<NoteData & { error?: string }>(response);
        if (!response.ok) throw new Error(result.error || "Falha ao carregar notas.");
        if (!cancelled) { setData(result); setError(""); }
      } catch (e) { if (!cancelled) setError(e instanceof Error ? e.message : "Falha ao carregar notas."); }
      finally { if (!cancelled) setLoading(false); }
    }
    void initialize();
    window.addEventListener("astra-synced", initialize);
    return () => { cancelled = true; window.removeEventListener("astra-synced", initialize); };
  }, []);
  async function mutate(body: Record<string, unknown>, message: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await readJson<{ id?: string; error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "Não foi possível concluir a ação.");
      await load(); void refresh(); setNotice(message);
      return { ok: true, id: result.id };
    } catch (e) { setError(e instanceof Error ? e.message : "Falha na ação."); return { ok: false, id: undefined }; }
    finally { setBusy(false); }
  }
  function canLeave() { return !dirty || window.confirm("Descartar as alterações não salvas?"); }
  function choose(note: Item) {
    if (!canLeave()) return;
    setSelected(note.id); setDraft({ title: note.title, content: note.content, category: note.category, pinned: note.pinned });
    setEditing(true); setDirty(false); setError(""); setNotice(""); setLinkId("");
  }
  function create() {
    if (!canLeave()) return;
    setSelected(null); setDraft(blank()); setEditing(true); setDirty(false); setError(""); setNotice(""); setLinkId("");
  }
  function change(values: Partial<ReturnType<typeof blank>>) { setDraft(current => ({ ...current, ...values })); setDirty(true); }
  async function save(event: FormEvent) {
    event.preventDefault();
    const result = await mutate({ action: selected ? "update" : "create", id: selected, ...draft }, "Nota salva.");
    if (result.ok) { if (result.id) setSelected(result.id); setDirty(false); }
  }
  async function pin(note: Item) {
    const result = await mutate({ action: "pin", id: note.id, pinned: !note.pinned }, note.pinned ? "Destaque removido." : "Nota destacada.");
    if (result.ok && selected === note.id) setDraft(current => ({ ...current, pinned: !note.pinned }));
  }
  async function createLink(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    if (linkType === "reminder" && !linkDate) { setError("Informe a data e a hora do lembrete."); return; }
    const result = await mutate({ action: "createLinked", id: selected, type: linkType, title: linkTitle,
      dueAt: linkType === "reminder" ? new Date(linkDate + "-03:00").toISOString() : null }, "Vínculo criado.");
    if (result.ok) { setLinkTitle(""); setLinkDate(""); }
  }
  const allCategories = [...new Set([...categories, ...data.notes.map(n => n.category)])].sort((a,b) => a.localeCompare(b,"pt-BR"));
  const filtered = data.notes.filter(n => (!category || n.category === category) && normalized(n.title + " " + n.content + " " + n.category).includes(normalized(query)));
  const linkedIds = new Set(data.links.filter(l => l.noteId === selected).map(l => l.itemId));
  const linked = data.candidates.filter(item => linkedIds.has(item.id));

  return <div className="notes-page">
    <div className="notes-heading"><div><span className="eyebrow">ORGANIZAÇÃO PESSOAL</span><h2>Bloco de notas</h2><p>Guarde ideias e conecte suas notas à rotina.</p></div>
      <button className="notes-primary" onClick={create}>+ Nova nota</button></div>
    {error && <div className="notes-error" role="alert">{error}</div>}
    {notice && <div className="notes-notice" role="status">{notice}</div>}
    {loading ? <p>Carregando notas…</p> : <div className="notes-layout">
      <aside className="notes-list">
        <label>Buscar notas<input value={query} onChange={e => setQuery(e.target.value)} placeholder="Título ou conteúdo…" /></label>
        <label>Categoria<select value={category} onChange={e => setCategory(e.target.value)}><option value="">Todas</option>{allCategories.map(c => <option key={c}>{c}</option>)}</select></label>
        <div className="notes-list-items">{filtered.map(note => <article key={note.id}><button className={selected === note.id && editing ? "selected" : ""} onClick={() => choose(note)}>
          <strong>{note.pinned ? "★ " : ""}{note.title}</strong><span>{note.category} · {dateLabel(note.updatedAt)}</span><small>{note.content.slice(0, 100) || "Sem conteúdo"}</small>
        </button><button className="notes-pin" disabled={busy} aria-label={note.pinned ? "Remover destaque de " + note.title : "Destacar " + note.title} onClick={() => void pin(note)}>{note.pinned ? "★" : "☆"}</button></article>)}
          {!filtered.length && <p className="notes-muted">Nenhuma nota encontrada.</p>}</div>
      </aside>
      <section className="notes-editor">
        {editing ? <>
          <form onSubmit={save} className="notes-form">
            <label>Título<input required maxLength={160} value={draft.title} onChange={e => change({ title: e.target.value })} placeholder="Título da nota" /></label>
            <label>Categoria<input required maxLength={60} list="notes-categories" value={draft.category} onChange={e => change({ category: e.target.value })} />
              <datalist id="notes-categories">{allCategories.map(c => <option key={c} value={c} />)}</datalist></label>
            <label>Conteúdo<textarea maxLength={100000} rows={12} value={draft.content} onChange={e => change({ content: e.target.value })} placeholder="Escreva sua nota…" /></label>
            <label className="notes-check"><input type="checkbox" checked={draft.pinned} onChange={e => change({ pinned: e.target.checked })} /> Destacar em Hoje</label>
            <div className="notes-actions"><button className="notes-primary" disabled={busy || (!!selected && !dirty)}>Salvar nota</button>
              <button type="button" onClick={() => { if (canLeave()) { setEditing(false); setDirty(false); } }}>Fechar</button>
              {selected && <button type="button" className="notes-danger" disabled={busy} onClick={async () => {
                if (window.confirm("Excluir esta nota? As tarefas e lembretes vinculados serão mantidos.")) {
                  const result = await mutate({ action: "delete", id: selected }, "Nota excluída.");
                  if (result.ok) { setSelected(null); setEditing(false); setDirty(false); }
                }
              }}>Excluir nota</button>}
            </div>
          </form>
          {selected && <section className="notes-links"><h3>Tarefas e lembretes vinculados</h3>
            {linked.map(item => <div className="notes-link-row" key={item.id}><div><strong>{item.title}</strong><small>{item.type === "task" ? "Tarefa" : "Lembrete"} · {item.status === "done" ? "Concluído" : "Aberto"}{item.dueAt ? " · " + dateLabel(item.dueAt) : ""}</small></div>
              <button disabled={busy} onClick={() => void mutate({ action: "unlink", id: selected, itemId: item.id }, "Vínculo removido.")}>Desvincular</button></div>)}
            <div className="notes-actions"><select aria-label="Selecionar tarefa ou lembrete" value={linkId} onChange={e => setLinkId(e.target.value)}>
              <option value="">Selecionar existente…</option>{data.candidates.filter(i => !linkedIds.has(i.id)).map(i => <option key={i.id} value={i.id}>{i.type === "task" ? "Tarefa" : "Lembrete"} · {i.title}</option>)}</select>
              <button disabled={!linkId || busy} onClick={async () => { const result = await mutate({ action: "link", id: selected, itemId: linkId }, "Vínculo criado."); if (result.ok) setLinkId(""); }}>Vincular</button></div>
            <form className="notes-form" onSubmit={createLink}><h4>Criar vínculo</h4>
              <div className="notes-fields"><label>Tipo<select value={linkType} onChange={e => setLinkType(e.target.value as "task" | "reminder")}><option value="task">Tarefa</option><option value="reminder">Lembrete</option></select></label>
                <label>Título<input required maxLength={160} value={linkTitle} onChange={e => setLinkTitle(e.target.value)} /></label>
                {linkType === "reminder" && <label>Data e hora de São Paulo<input required type="datetime-local" value={linkDate} onChange={e => setLinkDate(e.target.value)} /></label>}</div>
              <div><button disabled={busy}>Criar e vincular</button></div>
            </form>
          </section>}
        </> : <div className="notes-placeholder"><strong>Selecione uma nota</strong><p>Abra uma nota na lista ou crie uma nova.</p></div>}
      </section>
    </div>}
    {data.notes.some(n => n.pinned) && <div className="notes-muted">★ Notas destacadas também aparecem em Hoje.</div>}
  </div>;
}
