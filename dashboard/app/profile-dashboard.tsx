"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { financeToday, money, parseMoney } from "../lib/finance";
import { cardFirstDue, emptyProfile, routineForDay, weekdays, type Profile, type Routine } from "../lib/personal-profile";
import { readJson } from "../lib/client-json";
import PersonalPreferencesSettings from "./personal-preferences-settings";
import type { PersonalPreferences } from "../lib/personal-preferences";
import "./profile-dashboard.css";

type Collection = "routines" | "accounts" | "cards" | "rules" | "goals";
type Row = Profile[Collection][number];
type Forecast = { current: number; rows: { month: string; income: number; expense: number; balance: number }[] } | null;
type Result = { profile: Profile; revision: number; forecast: Forecast; error?: string };
type Edit = { collection: Collection | "extra"; row?: Row };
const amount = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
const signedMoney = (text: string) => {
  const raw = text.trim();
  if (/^-?0(?:[,.]0{1,2})?$/.test(raw)) return 0;
  const value = parseMoney(raw.replace(/^-/, ""));
  return value === null ? null : raw.startsWith("-") ? -value : value;
};
const monthLabel = (month: string) => new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(month + "-01T12:00:00Z"));
const rowTitle = (row: Row) => "name" in row ? row.name : row.title;
const labels: Record<Collection, string> = { routines: "Rotina semanal", accounts: "Contas e saldo inicial", cards: "Cartões de crédito", rules: "Receitas e despesas recorrentes", goals: "Metas pessoais" };

export default function ProfileDashboard({ preferences, savePreferences, go }: {
  preferences?: PersonalPreferences; savePreferences: (p: PersonalPreferences) => Promise<void>; go: (page: string) => void;
}) {
  const [data, setData] = useState<Result>({ profile: emptyProfile(), revision: 0, forecast: null });
  const [tab, setTab] = useState(0);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    const response = await fetch("/api/profile", { cache: "no-store" });
    const result = await readJson<Result>(response);
    if (!response.ok) throw new Error(result.error || "Não foi possível carregar o perfil.");
    setData(result);
  }, []);
  useEffect(() => { let live = true; void load().catch(() => { if (live) setError("Não foi possível carregar o perfil."); }).finally(() => { if (live) setLoading(false); }); return () => { live = false; }; }, [load]);
  async function save(profile: Profile) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profile, revision: data.revision }) });
      const result = await readJson<{ error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "Não foi possível salvar.");
      await load(); setNotice("Cadastro salvo."); setEdit(null); return true;
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar."); return false; }
    finally { setBusy(false); }
  }
  async function saveRow(collection: Collection, row: Row) {
    const rows: Row[] = data.profile[collection];
    const next = [...rows.filter(r => r.id !== row.id), row];
    const profile = { ...data.profile, [collection]: next } as Profile;
    if (collection === "accounts" && !profile.openingDate) profile.openingDate = financeToday();
    return save(profile);
  }
  async function remove(collection: Collection, row: Row) {
    if (!window.confirm(`Excluir ${rowTitle(row)}? Lançamentos financeiros já gerados serão mantidos.`)) return;
    await save({ ...data.profile, [collection]: data.profile[collection].filter(r => r.id !== row.id) });
  }
  async function extra(d: Record<string, string>) {
    const cents = parseMoney(d.amount);
    if (!cents) { setError("Informe um valor válido."); return false; }
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/finance", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "entryCreate", kind: "income", title: d.title, category: "Receita extra", amountCents: cents, date: d.date }) });
      const result = await readJson<{ error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "Não foi possível registrar.");
      await load(); setEdit(null); setNotice("Receita extra registrada."); return true;
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível registrar."); return false; }
    finally { setBusy(false); }
  }
  function section(collection: Collection, description: string) {
    return <section className="profile-panel" key={collection}>
      <div className="profile-head"><div><h3>{labels[collection]}</h3><p>{description}</p></div>
        <button disabled={busy} onClick={() => { setError(""); setEdit({ collection }); }}>+ Adicionar</button></div>
      {edit?.collection === collection && <ProfileEditor key={collection + (edit.row?.id || "new")} collection={collection} row={edit.row}
        cards={data.profile.cards} busy={busy} cancel={() => setEdit(null)} submit={row => saveRow(collection, row as Row)}/>}
      {data.profile[collection].map(row => <div className="profile-row" key={row.id}>
        <div><strong>{rowTitle(row)}</strong><small>{describe(collection, row)}
          {"cardId" in row && row.cardId && ` · ${data.profile.cards.find(c => c.id === row.cardId)?.name || ""}`}</small></div>
        <div className="profile-actions"><button disabled={busy} onClick={() => { setError(""); setEdit({ collection, row }); }}>Editar</button>
          {collection === "rules" && "active" in row && <button disabled={busy} onClick={() => void saveRow(collection, { ...row, active: !row.active })}>{row.active ? "Pausar" : "Retomar"}</button>}
          {collection === "goals" && "done" in row && <button disabled={busy} onClick={() => void saveRow(collection, { ...row, done: !row.done })}>{row.done ? "Reabrir" : "Concluir"}</button>}
          <button disabled={busy} onClick={() => void remove(collection, row)}>Excluir</button></div>
      </div>)}
      {!data.profile[collection].length && <p className="profile-empty">Nenhum cadastro ainda.</p>}
    </section>;
  }
  return <div className="profile-page">
    <header><span className="eyebrow">CADASTRO GUIADO</span><h2>Meu perfil</h2><p>Configure sua rotina, suas finanças e seus objetivos no seu ritmo.</p></header>
    <div className="profile-tabs" role="tablist" aria-label="Etapas do perfil">{["Minha rotina", "Minhas finanças", "Metas e preferências"].map((name, i) =>
      <button key={name} role="tab" aria-selected={tab === i} className={tab === i ? "selected" : ""} onClick={() => { setTab(i); setEdit(null); setError(""); setNotice(""); }}>{i + 1}. {name}</button>)}</div>
    {error && <p className="profile-error" role="alert">{error} <button onClick={() => { setEdit(null); void load().then(() => setError("")).catch(() => setError("Falha ao recarregar.")); }}>Recarregar</button></p>}
    {notice && <p role="status" className="profile-notice">{notice}</p>}
    {loading ? <p>Carregando perfil…</p> : <>
      {tab === 0 && section("routines", "Cadastre horários que se repetem durante a semana. Eles aparecem em Hoje.")}
      {tab === 1 && <>
        {section("accounts", "Informe o saldo de cada conta na mesma data inicial, antes dos lançamentos desse dia.")}
        <section className="profile-panel"><h3>Data do saldo inicial</h3><OpeningDate key={data.profile.openingDate} value={data.profile.openingDate} busy={busy}
          save={date => save({ ...data.profile, openingDate: date })}/></section>
        {section("cards", "Guarde os dias de fechamento e vencimento para organizar as faturas.")}
        {section("rules", "Salário, contas fixas e parcelas são gerados mensalmente na data indicada. Receitas ficam previstas até você confirmar em Financeiro.")}
        <section className="profile-panel"><div className="profile-head"><div><h3>Receita extra</h3><p>Registre um valor recebido uma única vez.</p></div>
          <button disabled={busy} onClick={() => setEdit({ collection: "extra" })}>+ Receita extra</button></div>
          {edit?.collection === "extra" && <ProfileEditor collection="extra" busy={busy} cards={[]} cancel={() => setEdit(null)} submit={async d => extra(d as Record<string, string>)}/>}
        </section>
        <section className="profile-panel"><div className="profile-head"><div><h3>Previsão de saldo</h3><p>Estimativa consolidada de seis meses, incluindo pendências e recorrências.</p></div>
          <button onClick={() => go("Financeiro")}>Abrir financeiro</button></div>
          {data.forecast ? <><p>Saldo realizado desde a data inicial <strong>{money(data.forecast.current)}</strong></p>
            <div className="profile-table"><table><thead><tr><th>Mês</th><th>Entradas previstas</th><th>Saídas previstas</th><th>Saldo estimado</th></tr></thead>
            <tbody>{data.forecast.rows.map(r => <tr key={r.month}><td>{monthLabel(r.month)}</td><td>{money(r.income)}</td><td>{money(r.expense)}</td><td>{money(r.balance)}</td></tr>)}</tbody></table></div></>
            : <p className="profile-empty">Cadastre uma conta e a data inicial para ver a previsão.</p>}
        </section>
      </>}
      {tab === 2 && <>{section("goals", "Acompanhe objetivos pessoais. Metas financeiras ficam no Financeiro.")}
        <button className="profile-link" onClick={() => go("Financeiro")}>Abrir metas financeiras →</button>
        <ReminderTime key={data.profile.reminderTime} value={data.profile.reminderTime} busy={busy} save={reminderTime => save({ ...data.profile, reminderTime })}/>
        <PersonalPreferencesSettings value={preferences} save={savePreferences}/></>}
      <div className="profile-step"><button disabled={tab === 0} onClick={() => { setTab(tab - 1); setEdit(null); }}>Voltar</button>
        {tab < 2 && <button onClick={() => { setTab(tab + 1); setEdit(null); }}>Próxima etapa →</button>}</div>
    </>}
  </div>;
}

function describe(collection: Collection, row: Row) {
  if (collection === "routines" && "days" in row) return `${row.days.map(d => weekdays[d]).join(", ")} · ${row.start}${row.end ? "–" + row.end : ""}`;
  if (collection === "accounts" && "openingCents" in row) return money(row.openingCents);
  if (collection === "cards" && "closingDay" in row) return `Fecha dia ${row.closingDay} · Vence dia ${row.dueDay}`;
  if (collection === "rules" && "kind" in row) return `${row.kind === "income" ? "Receita" : "Conta"} · ${row.totalCents ? money(row.totalCents) + " no total" : money(row.amountCents) + " por mês"} · Desde ${row.startDate} · ${row.count ? row.count + " parcelas" : "Mensal"} · ${row.active ? "Ativa" : "Pausada"}`;
  if ("done" in row) return `${row.done ? "Concluída" : "Em andamento"}${row.targetDate ? " · " + row.targetDate : ""}`;
  return "";
}
function OpeningDate({ value, busy, save }: { value: string; busy: boolean; save: (date: string) => Promise<boolean> }) {
  const [date, setDate] = useState(value || financeToday());
  return <form className="profile-inline" onSubmit={e => { e.preventDefault(); void save(date); }}>
    <input aria-label="Data do saldo inicial" type="date" required max={financeToday()} value={date} onChange={e => setDate(e.target.value)}/>
    <button disabled={busy || date === value}>Salvar data</button></form>;
}
function ReminderTime({ value, busy, save }: { value: string; busy: boolean; save: (time: string) => Promise<boolean> }) {
  const [time, setTime] = useState(value);
  return <section className="profile-panel"><h3>Horário dos lembretes financeiros</h3>
    <p>Usado em novas contas recorrentes com lembrete ativado.</p>
    <form className="profile-inline" onSubmit={e => { e.preventDefault(); void save(time); }}>
      <input type="time" required aria-label="Horário dos lembretes financeiros" value={time} onChange={e => setTime(e.target.value)}/>
      <button disabled={busy || time === value}>Salvar horário</button>
    </form></section>;
}

function ProfileEditor({ collection, row, cards, busy, cancel, submit }: {
  collection: Collection | "extra"; row?: Row; cards: Profile["cards"]; busy: boolean; cancel: () => void;
  submit: (value: Row | Record<string, string>) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<Record<string, string>>(() => {
    const base: Record<string, string> = { title: "", name: "", start: "09:00", end: "", days: "1,2,3,4,5",
      amount: "", closingDay: "1", dueDay: "10", kind: collection === "rules" ? "income" : "", count: "0",
      date: financeToday(), startDate: financeToday(), cardId: "", targetDate: "", purchase: financeToday(), amountMode: "monthly", remind: "no" };
    if (!row) return base;
    if ("days" in row) return { ...base, title: row.title, start: row.start, end: row.end, days: row.days.join(",") };
    if ("openingCents" in row) return { ...base, name: row.name, amount: amount(row.openingCents) };
    if ("closingDay" in row) return { ...base, name: row.name, closingDay: String(row.closingDay), dueDay: String(row.dueDay) };
    if ("kind" in row) return { ...base, title: row.title, kind: row.kind, amount: amount(row.totalCents || row.amountCents),
      amountMode: row.totalCents ? "total" : "monthly", startDate: row.startDate, count: String(row.count), cardId: row.cardId, remind: row.remind ? "yes" : "no" };
    return { ...base, title: row.title, targetDate: row.targetDate };
  });
  const [error, setError] = useState("");
  const set = (key: string, value: string) => setDraft(d => ({ ...d, [key]: value }));
  const field = (key: string, label: string, type = "text", options: { required?: boolean; min?: string; max?: string; disabled?: boolean; placeholder?: string } = {}) =>
    <label>{label}<input type={type} value={draft[key]} onChange={e => set(key, e.target.value)} maxLength={type === "text" ? 120 : undefined} {...options}/></label>;
  function toggleDay(day: number) {
    const days = draft.days.split(",").filter(Boolean).map(Number);
    set("days", (days.includes(day) ? days.filter(d => d !== day) : [...days, day].sort()).join(","));
  }
  async function send(e: FormEvent) {
    e.preventDefault(); setError("");
    const id = row?.id || crypto.randomUUID();
    if (collection === "extra") { await submit({ title: draft.title.trim(), amount: draft.amount, date: draft.date }); return; }
    let value: Row;
    if (collection === "routines") {
      const days = draft.days.split(",").filter(Boolean).map(Number);
      if (!days.length || draft.end && draft.end <= draft.start) { setError("Selecione os dias e confira o horário final."); return; }
      value = { id, title: draft.title.trim(), days, start: draft.start, end: draft.end };
    } else if (collection === "accounts") {
      const cents = signedMoney(draft.amount);
      if (cents === null) { setError("Informe um saldo válido."); return; }
      value = { id, name: draft.name.trim(), openingCents: cents };
    } else if (collection === "cards") {
      value = { id, name: draft.name.trim(), closingDay: Number(draft.closingDay), dueDay: Number(draft.dueDay) };
    } else if (collection === "rules") {
      const cents = parseMoney(draft.amount);
      if (!cents) { setError("Informe um valor válido por mês ou parcela."); return; }
      const count = Number(draft.count);
      const total = draft.kind === "bill" && count > 0 && draft.amountMode === "total" ? cents : undefined;
      if (total && total < count) { setError("O total precisa comportar pelo menos um centavo por parcela."); return; }
      value = { id, title: draft.title.trim(), kind: draft.kind as "income" | "bill", amountCents: total ? Math.floor(total / count) : cents,
        ...(total ? { totalCents: total } : {}), startDate: draft.startDate, count,
        active: row && "active" in row ? row.active : true, cardId: draft.kind === "bill" ? draft.cardId : "", remind: draft.kind === "bill" && draft.remind === "yes" };
    } else value = { id, title: draft.title.trim(), targetDate: draft.targetDate, done: row && "done" in row ? row.done : false };
    await submit(value);
  }
  return <form className="profile-editor" onSubmit={send}>
    <div className="profile-fields">
      {(collection === "routines" || collection === "rules" || collection === "goals" || collection === "extra") && field("title", "Descrição", "text", { required: true })}
      {(collection === "accounts" || collection === "cards") && field("name", "Nome", "text", { required: true, placeholder: collection === "accounts" ? "Ex. Conta corrente" : "Ex. Cartão principal" })}
      {(collection === "accounts" || collection === "rules" || collection === "extra") && field("amount", collection === "accounts" ? "Saldo inicial (R$)" : collection === "extra" ? "Valor recebido (R$)" : "Valor (R$)", "text", { required: true, placeholder: "0,00" })}
      {collection === "routines" && <>{field("start", "Início", "time", { required: true })}{field("end", "Fim opcional", "time")}</>}
      {collection === "cards" && <>{field("closingDay", "Dia de fechamento", "number", { required: true, min: "1", max: "31" })}{field("dueDay", "Dia de vencimento", "number", { required: true, min: "1", max: "31" })}</>}
      {collection === "rules" && <>
        <label>Tipo<select value={draft.kind} disabled={Boolean(row)} onChange={e => set("kind", e.target.value)}><option value="income">Receita / salário</option><option value="bill">Conta / parcelamento</option></select></label>
        {field("startDate", "Primeira data", "date", { required: true, disabled: Boolean(row) })}
        {field("count", "Número de parcelas (0 = contínuo)", "number", { required: true, min: "0", max: "360" })}
        {draft.kind === "bill" && Number(draft.count) > 0 && <label>Como informar o valor<select value={draft.amountMode} onChange={e => set("amountMode", e.target.value)}>
          <option value="monthly">Valor de cada parcela</option><option value="total">Valor total da compra</option></select></label>}
        {draft.kind === "bill" && <label>Cartão opcional<select value={draft.cardId} onChange={e => set("cardId", e.target.value)}><option value="">Sem cartão</option>{cards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        {draft.kind === "bill" && draft.cardId && !row && <>
          {field("purchase", "Data da compra (opcional)", "date")}
          <button type="button" onClick={() => {
            const card = cards.find(c => c.id === draft.cardId);
            const due = card && cardFirstDue(draft.purchase, card);
            if (due) set("startDate", due); else setError("Confira a data da compra e o cartão.");
          }}>Calcular primeiro vencimento</button>
        </>}
      </>}
      {collection === "extra" && field("date", "Data do recebimento", "date", { required: true, max: financeToday() })}
      {collection === "goals" && field("targetDate", "Data da meta opcional", "date")}
    </div>
    {collection === "routines" && <fieldset className="profile-days"><legend>Dias da semana</legend>{weekdays.map((day, i) =>
      <label key={day}><input type="checkbox" checked={draft.days.split(",").includes(String(i))} onChange={() => toggleDay(i)}/>{day}</label>)}</fieldset>}
    {collection === "rules" && draft.kind === "bill" && <label className="profile-check">
      <input type="checkbox" checked={draft.remind === "yes"} onChange={e => set("remind", e.target.checked ? "yes" : "no")}/> Lembrar no dia do vencimento
    </label>}
    {collection === "rules" && <small>Datas em meses curtos são ajustadas ao último dia. Datas passadas geram lançamentos desde a primeira data informada.</small>}
    {error && <p role="alert" className="profile-error">{error}</p>}
    <div className="profile-actions"><button className="profile-save" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</button><button type="button" onClick={cancel}>Cancelar</button></div>
  </form>;
}

export function RoutineToday({ go }: { go: (page: string) => void }) {
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [failed, setFailed] = useState(false);
  const today = financeToday();
  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const response = await fetch("/api/profile", { cache: "no-store" });
        const result = await readJson<Result>(response);
        if (!response.ok) throw new Error();
        if (live) { setRoutines(result.profile.routines); setFailed(false); }
      } catch { if (live) setFailed(true); }
    };
    void load();
    const timer = setInterval(load, 60000);
    return () => { live = false; clearInterval(timer); };
  }, [today]);
  const items = routineForDay(routines, today);
  return <section className="profile-panel profile-today"><div className="profile-head"><div><h3>Rotina de hoje</h3>
    <p>{failed ? "Não foi possível carregar a rotina." : items.length ? "Seus horários habituais." : "Nenhum horário cadastrado para hoje."}</p></div>
    <button onClick={() => go("Meu perfil")}>Editar rotina</button></div>
    {items.map(r => <div className="profile-row" key={r.id}><strong>{r.title}</strong><span>{r.start}{r.end ? "–" + r.end : ""}</span></div>)}
  </section>;
}
