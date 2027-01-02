"use client";

import { useEffect, useState, type FormEvent } from "react";
import { readJson } from "../lib/client-json";
import { financeToday, money, monthlySummary, parseMoney, type FinanceEntry, type FinanceGoal, type FinanceKind } from "../lib/finance";
import "./finance-dashboard.css";

type FinanceData = { entries: FinanceEntry[]; goals: FinanceGoal[]; error?: string };
const kindLabel: Record<FinanceKind, string> = { income: "Receita", expense: "Despesa", bill: "Conta a pagar" };
const categories = ["Alimentação", "Moradia", "Transporte", "Saúde", "Educação", "Lazer", "Receitas", "Outros"];
const dateLabel = (date: string) => date.split("-").reverse().join("/");
const amountInput = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
const blankEntry = () => ({ kind: "expense" as FinanceKind, title: "", category: "Outros", amount: "", date: financeToday(), paidAt: null as string | null, remind: true });
const blankGoal = () => ({ title: "", target: "", saved: "", targetDate: "" });

type DueBill = { id: string; title: string; amountCents: number };

export function FinanceReminderRuntime({ refresh }: { refresh: () => Promise<void> }) {
  const [due, setDue] = useState<DueBill | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let mounted = true;
    async function check() {
      try {
        const response = await fetch("/api/finance?dueReminders=1", { cache: "no-store" });
        const result = await readJson<{ due: DueBill | null }>(response);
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
      const response = await fetch("/api/finance", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ackReminder", id: due.id }) });
      if (!response.ok) throw new Error("Não foi possível confirmar o lembrete.");
      setDue(null);
      void refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao confirmar."); }
    finally { setBusy(false); }
  }
  if (!due) return null;
  return <div className="alarm-backdrop" role="alertdialog" aria-modal="true" aria-label="Lembrete financeiro">
    <section className="alarm-ringing">
      <div className="alarm-pulse">R$</div><span>LEMBRETE FINANCEIRO</span>
      <h2>{due.title}</h2><p>Conta a pagar de {money(due.amountCents)}.</p>
      {error && <p role="alert">{error}</p>}
      <div><button className="dismiss" disabled={busy} onClick={() => void acknowledge()}>Entendi</button></div>
    </section>
  </div>;
}

export default function FinanceDashboard({ refresh }: { refresh: () => Promise<void> }) {
  const [data, setData] = useState<FinanceData>({ entries: [], goals: [] });
  const [month, setMonth] = useState(() => financeToday().slice(0, 7));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [entryOpen, setEntryOpen] = useState(false);
  const [entryId, setEntryId] = useState<string | null>(null);
  const [entry, setEntry] = useState(blankEntry);
  const [goalOpen, setGoalOpen] = useState(false);
  const [goalId, setGoalId] = useState<string | null>(null);
  const [goal, setGoal] = useState(blankGoal);

  async function loadFinance() {
    const response = await fetch("/api/finance", { cache: "no-store" });
    const result = await readJson<FinanceData>(response);
    if (!response.ok) throw new Error(result.error || "Não foi possível carregar o Financeiro.");
    setData(result);
  }
  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      try {
        const response = await fetch("/api/finance", { cache: "no-store" });
        const result = await readJson<FinanceData>(response);
        if (!response.ok) throw new Error(result.error || "Falha ao carregar.");
        if (!cancelled) setData(result);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Falha ao carregar.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void initialize();
    return () => { cancelled = true; };
  }, []);

  async function mutate(body: Record<string, unknown>, message: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/finance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await readJson<{ error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "Não foi possível salvar.");
      await loadFinance();
      void refresh();
      setNotice(message);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível concluir a ação.");
      return false;
    } finally { setBusy(false); }
  }
  function newEntry() {
    setEntryId(null); setEntry(blankEntry()); setEntryOpen(true); setError(""); setNotice("");
  }
  function editEntry(item: FinanceEntry) {
    setEntryId(item.id);
    setEntry({ kind: item.kind, title: item.title, category: item.category, amount: amountInput(item.amountCents), date: item.date, paidAt: item.paidAt, remind: Boolean(item.reminderId) });
    setEntryOpen(true); setError(""); setNotice("");
  }
  async function submitEntry(event: FormEvent) {
    event.preventDefault();
    const amountCents = parseMoney(entry.amount);
    if (!amountCents) { setError("Informe um valor válido, como 45,90."); return; }
    if (await mutate({ ...entry, amountCents, action: entryId ? "entryUpdate" : "entryCreate", id: entryId }, "Lançamento salvo.")) setEntryOpen(false);
  }
  async function togglePaid(item: FinanceEntry) {
    await mutate({ ...item, action: "entryUpdate", paidAt: item.paidAt ? null : financeToday(), remind: Boolean(item.reminderId) }, item.paidAt ? "Conta reaberta." : "Conta marcada como paga.");
  }
  function newGoal() { setGoalId(null); setGoal(blankGoal()); setGoalOpen(true); setError(""); setNotice(""); }
  function editGoal(item: FinanceGoal) {
    setGoalId(item.id); setGoal({ title: item.title, target: amountInput(item.targetCents), saved: amountInput(item.savedCents), targetDate: item.targetDate || "" });
    setGoalOpen(true); setError(""); setNotice("");
  }
  async function submitGoal(event: FormEvent) {
    event.preventDefault();
    const targetCents = parseMoney(goal.target);
    const savedCents = !goal.saved.trim() || /^0(?:[,.]0{1,2})?$/.test(goal.saved.trim()) ? 0 : parseMoney(goal.saved);
    if (!targetCents || savedCents === null) { setError("Confira os valores da meta."); return; }
    if (await mutate({ action: goalId ? "goalUpdate" : "goalCreate", id: goalId, title: goal.title, targetCents, savedCents, targetDate: goal.targetDate }, "Meta salva.")) setGoalOpen(false);
  }
  const summary = monthlySummary(data.entries, month);
  const visible = data.entries.filter(item => item.date.startsWith(month) || (item.kind === "bill" && item.paidAt?.startsWith(month)));
  const otherPending = data.entries.filter(item => item.kind === "bill" && !item.paidAt && !item.date.startsWith(month));
  function entryRow(item: FinanceEntry) {
    return <article className="finance-row" key={item.id}>
      <div className={`finance-mark ${item.kind}`}>{item.kind === "income" ? "+" : item.kind === "bill" ? "◷" : "−"}</div>
      <div className="finance-row-info"><strong>{item.title}</strong><small>{kindLabel[item.kind]} · {item.category} · {dateLabel(item.date)}{item.expected ? " · Prevista" : ""}{item.kind === "bill" ? item.paidAt ? ` · Paga em ${dateLabel(item.paidAt)}` : " · Pendente" : ""}</small></div>
      <strong className={`finance-amount ${item.kind}`}>{money(item.amountCents)}</strong>
      <div className="finance-actions">
        {item.kind === "income" && item.expected && <button disabled={busy} onClick={() => void mutate({ action: "confirmIncome", id: item.id, date: financeToday() }, "Receita confirmada.")}>Recebi hoje</button>}
        {item.kind === "bill" && <button disabled={busy} onClick={() => togglePaid(item)}>{item.paidAt ? "Reabrir" : "Marcar paga"}</button>}
        <button disabled={busy} onClick={() => editEntry(item)}>Editar</button>
        <button disabled={busy} className="danger" onClick={() => { if (window.confirm("Excluir este lançamento?")) void mutate({ action: "entryDelete", id: item.id }, "Lançamento excluído."); }}>Excluir</button>
      </div>
    </article>;
  }

  return <div className="finance-page">
    <div className="finance-heading"><div><span className="eyebrow">CONTROLE PESSOAL</span><h2>Suas finanças</h2><p>Receitas, despesas, contas e metas em um só lugar.</p></div>
      <label>Mês de referência<input type="month" value={month} onChange={e => { if (e.target.value) setMonth(e.target.value); }} /></label></div>
    {error && <div className="finance-error" role="alert">{error}</div>}
    {notice && <div className="finance-notice" role="status">{notice}</div>}
    {loading ? <p>Carregando finanças…</p> : <>
      <div className="finance-summary">
        {([["Receitas", summary.income, "income"], ["Despesas pagas", summary.expense, "expense"], ["Saldo do mês", summary.balance, "balance"], ["Contas pendentes", summary.pending, "bill"]] as const).map(([label, value, style]) =>
          <article key={label} className={style}><small>{label}</small><strong>{money(value)}</strong></article>)}
      </div>
      <section className="finance-panel">
        <div className="finance-section-head"><div><h3>Lançamentos</h3><p>Movimentações do mês selecionado.</p></div><button className="finance-primary" onClick={newEntry}>+ Lançamento</button></div>
        {entryOpen && <form className="finance-form" onSubmit={submitEntry}>
          <h4>{entryId ? "Editar lançamento" : "Novo lançamento"}</h4>
          <div className="finance-fields">
            <label>Tipo<select value={entry.kind} onChange={e => setEntry({ ...entry, kind: e.target.value as FinanceKind, paidAt: null })}>
              <option value="expense">Despesa</option><option value="income">Receita</option><option value="bill">Conta a pagar</option></select></label>
            <label>Descrição<input required maxLength={120} value={entry.title} onChange={e => setEntry({ ...entry, title: e.target.value })} placeholder="Ex. Mercado" /></label>
            <label>Categoria<input required maxLength={60} list="finance-categories" value={entry.category} onChange={e => setEntry({ ...entry, category: e.target.value })} />
              <datalist id="finance-categories">{categories.map(c => <option key={c} value={c} />)}</datalist></label>
            <label>Valor em R$<input required inputMode="decimal" value={entry.amount} onChange={e => setEntry({ ...entry, amount: e.target.value })} placeholder="45,90" /></label>
            <label>{entry.kind === "bill" ? "Vencimento" : "Data"}<input required type="date" value={entry.date} onChange={e => setEntry({ ...entry, date: e.target.value })} /></label>
          </div>
          {entry.kind === "bill" && !entry.paidAt && <label className="finance-check"><input type="checkbox" checked={entry.remind} onChange={e => setEntry({ ...entry, remind: e.target.checked })} /> Criar lembrete às 9h no vencimento</label>}
          <div className="finance-actions"><button type="submit" className="finance-primary" disabled={busy}>Salvar</button><button type="button" onClick={() => setEntryOpen(false)}>Cancelar</button></div>
        </form>}
        {visible.length ? visible.map(entryRow) : <p className="finance-empty">Nenhum lançamento neste mês.</p>}
      </section>
      {otherPending.length > 0 && <section className="finance-panel"><div className="finance-section-head"><div><h3>Outras contas pendentes</h3><p>Vencimentos fora do mês selecionado.</p></div></div>{otherPending.map(entryRow)}</section>}
      <section className="finance-panel">
        <div className="finance-section-head"><div><h3>Metas financeiras</h3><p>Acompanhe o valor guardado para cada objetivo.</p></div><button className="finance-primary" onClick={newGoal}>+ Meta</button></div>
        {goalOpen && <form className="finance-form" onSubmit={submitGoal}>
          <h4>{goalId ? "Editar meta" : "Nova meta"}</h4>
          <div className="finance-fields">
            <label>Nome<input required maxLength={120} value={goal.title} onChange={e => setGoal({ ...goal, title: e.target.value })} placeholder="Ex. Reserva de emergência" /></label>
            <label>Valor da meta em R$<input required inputMode="decimal" value={goal.target} onChange={e => setGoal({ ...goal, target: e.target.value })} /></label>
            <label>Valor guardado em R$<input inputMode="decimal" value={goal.saved} onChange={e => setGoal({ ...goal, saved: e.target.value })} placeholder="0,00" /></label>
            <label>Prazo opcional<input type="date" value={goal.targetDate} onChange={e => setGoal({ ...goal, targetDate: e.target.value })} /></label>
          </div>
          <div className="finance-actions"><button type="submit" className="finance-primary" disabled={busy}>Salvar meta</button><button type="button" onClick={() => setGoalOpen(false)}>Cancelar</button></div>
        </form>}
        {data.goals.length ? data.goals.map(item => <article className="finance-goal" key={item.id}>
          <div><strong>{item.title}</strong><small>{money(item.savedCents)} de {money(item.targetCents)}{item.targetDate ? ` · Até ${dateLabel(item.targetDate)}` : ""}</small>
            <progress max={item.targetCents} value={Math.min(item.savedCents, item.targetCents)} aria-label={`Progresso de ${item.title}`} /></div>
          <div className="finance-actions"><button onClick={() => editGoal(item)} disabled={busy}>Editar</button><button className="danger" disabled={busy} onClick={() => { if (window.confirm("Excluir esta meta?")) void mutate({ action: "goalDelete", id: item.id }, "Meta excluída."); }}>Excluir</button></div>
        </article>) : <p className="finance-empty">Nenhuma meta cadastrada.</p>}
      </section>
      <p className="finance-tip">No Assistente, experimente “Gastei R$ 45 no mercado hoje” ou “Resumo financeiro”.</p>
    </>}
  </div>;
}
