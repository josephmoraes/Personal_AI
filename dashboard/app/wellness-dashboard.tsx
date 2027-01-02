"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { financeToday, shiftDate } from "../lib/finance";
import { readJson } from "../lib/client-json";
import { weekdays } from "../lib/personal-profile";
import { dailyWellness, emptyWellness, logKey, sleepMinutes, validLog, validWellness,
  type LogKind, type Wellness, type WellnessLog, type WorkoutResult } from "../lib/wellness";
import "./wellness-dashboard.css";

type Tab = "Hoje" | "Treinos" | "Hábitos" | "Sono" | "Alimentação";
type Editor = { kind: LogKind; date: string; refId?: string; log?: WellnessLog };
type Data = { settings: Wellness; revision: number; logs: WellnessLog[]; error?: string };
const tabs: Tab[] = ["Hoje", "Treinos", "Hábitos", "Sono", "Alimentação"];
const kinds: Partial<Record<Tab, LogKind[]>> = { Treinos: ["workout"], Hábitos: ["habit", "water"], Sono: ["sleep"], Alimentação: ["meal"] };
const uuid = () => crypto.randomUUID();
const duration = (m: number) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}min`;
const dateLabel = (d: string) => d.split("-").reverse().join("/");
const kindLabel: Record<LogKind, string> = { workout: "Treino", habit: "Hábito", water: "Água", sleep: "Sono", meal: "Refeição" };

export default function WellnessDashboard() {
  const [tab, setTab] = useState<Tab>("Hoje");
  const [data, setData] = useState<Data>({ settings: emptyWellness(), revision: 0, logs: [] });
  const [date, setDate] = useState(financeToday);
  const [period, setPeriod] = useState(90);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dirty = useRef(false);
  useEffect(() => {
    const guard = (event: Event) => {
      if (dirty.current && !window.confirm("Descartar alterações de configuração ainda não salvas?")) event.preventDefault();
      else dirty.current = false;
    };
    window.addEventListener("personal-ai-before-navigation", guard);
    return () => window.removeEventListener("personal-ai-before-navigation", guard);
  }, []);
  const load = useCallback(async () => {
    const response = await fetch(`/api/wellness?from=${shiftDate(financeToday(), -period + 1)}`, { cache: "no-store" });
    const result = await readJson<Data>(response);
    if (!response.ok) throw new Error(result.error || "Falha ao carregar bem-estar.");
    setData(result);
  }, [period]);
  useEffect(() => { let live = true; queueMicrotask(() => { if (live) void load().catch(() => { if (live) setError("Falha ao carregar bem-estar."); })
    .finally(() => { if (live) setLoading(false); }); }); return () => { live = false; }; }, [load]);
  async function post(body: Record<string, unknown>, message: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/wellness", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await readJson<{ error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "Não foi possível salvar.");
      await load(); setEditor(null); setNotice(message); return true;
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar."); return false; }
    finally { setBusy(false); }
  }
  const today = dailyWellness(data.settings, data.logs, date);
  const history = data.logs.filter(l => kinds[tab]?.includes(l.kind));
  function open(kind: LogKind, refId?: string, log?: WellnessLog) {
    setError(""); setNotice(""); setEditor({ kind, refId, log, date: log?.date || date });
  }
  function switchTab(next: Tab) {
    if (next === tab) return;
    if (dirty.current && !window.confirm("Descartar alterações de configuração ainda não salvas?")) return;
    dirty.current = false; setTab(next); setEditor(null); setError(""); setNotice("");
  }
  async function remove(log: WellnessLog) {
    if (window.confirm("Excluir este registro?")) await post({ action: "delete", id: log.id }, "Registro excluído.");
  }
  async function quickHabit(id: string, target: number) {
    const log: WellnessLog = { id: uuid(), kind: "habit", date, value: { habitId: id, amount: target } };
    log.id = logKey(log); await post({ action: "log", log }, "Hábito registrado.");
  }
  return <div className="wellness-page">
    <header><span className="eyebrow">ACOMPANHAMENTO PESSOAL</span><h2>Bem-estar</h2>
      <p>Organize treinos, hábitos, sono e refeições no seu ritmo.</p></header>
    <div className="wellness-tabs" role="tablist" aria-label="Áreas de bem-estar">{tabs.map(t =>
      <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "selected" : ""} onClick={() => switchTab(t)}>{t}</button>)}</div>
    {error && <p role="alert" className="wellness-error">{error} <button onClick={() => { setEditor(null); void load().then(() => setError("")).catch(() => setError("Falha ao recarregar.")); }}>Recarregar</button></p>}
    {notice && <p role="status" className="wellness-notice">{notice}</p>}
    {loading ? <p>Carregando…</p> : <>
      <div className="wellness-date"><label>Dia do registro <input type="date" value={date} min={shiftDate(financeToday(), -period + 1)}
        max={financeToday()} onChange={e => { if (e.target.value) { setDate(e.target.value); setEditor(null); } }}/></label></div>
      {tab === "Hoje" ? <div className="wellness-grid">
        <section className="wellness-panel"><h3>Treinos</h3><p>{today.rest ? "Dia de descanso planejado." : today.plans.length ? today.plans.map(p => `${p.name} · ${p.time || "sem horário"}`).join(" / ") : "Nenhum treino planejado."}</p>
          <button onClick={() => switchTab("Treinos")}>Abrir treinos</button></section>
        <section className="wellness-panel"><h3>Hábitos e água</h3><p>{today.habits.length} hábitos planejados · {today.water} ml{data.settings.water.goalMl ? ` / ${data.settings.water.goalMl} ml` : ""}</p>
          <button onClick={() => switchTab("Hábitos")}>Abrir hábitos</button></section>
        <section className="wellness-panel"><h3>Sono</h3><p>{today.logs.some(l => l.kind === "sleep") ? "Sono registrado neste dia." : "Nenhum sono registrado."}</p>
          <button onClick={() => switchTab("Sono")}>Abrir sono</button></section>
        <section className="wellness-panel"><h3>Alimentação</h3><p>{today.meals.length ? today.meals.map(m => `${m.name} · ${m.time}`).join(" / ") : "Nenhuma refeição planejada."}</p>
          <button onClick={() => switchTab("Alimentação")}>Abrir alimentação</button></section>
      </div> : <>
        <section className="wellness-panel"><h3>Registro de ${tab.toLowerCase()}</h3>
          {tab === "Treinos" && <>
            {today.rest && <p>Dia de descanso planejado.</p>}
            {data.settings.plans.length ? data.settings.plans.map(p => <div className="wellness-row" key={p.id}>
              <span><strong>{p.name}</strong><small>{p.goal} · {p.time || "Sem horário"}</small></span>
              <button onClick={() => open("workout", p.id)}>Registrar treino</button></div>) : <p>Cadastre uma ficha abaixo para começar.</p>}
          </>}
          {tab === "Hábitos" && <>
            {today.habits.map(h => {
              const log = today.logs.find(l => l.kind === "habit" && "habitId" in l.value && l.value.habitId === h.id);
              const amount = log && "amount" in log.value ? log.value.amount : 0;
              return <div className="wellness-row" key={h.id}><span><strong>{h.name}</strong><small>{amount} / {h.target} {h.unit}</small></span>
                <div className="wellness-actions"><button onClick={() => open("habit", h.id, log)}>Registrar</button>
                  {amount < h.target && <button disabled={busy} onClick={() => void quickHabit(h.id, h.target)}>Concluir</button>}</div></div>;
            })}
            <div className="wellness-row"><span><strong>Água</strong><small>{today.water} ml{data.settings.water.goalMl ? ` / ${data.settings.water.goalMl} ml` : ""}</small></span>
              <button onClick={() => open("water", undefined, today.logs.find(l => l.kind === "water"))}>Registrar água</button></div>
          </>}
          {tab === "Sono" && <div className="wellness-row"><span>Registre a noite que terminou neste dia.</span>
            <button onClick={() => open("sleep", undefined, today.logs.find(l => l.kind === "sleep"))}>Registrar sono</button></div>}
          {tab === "Alimentação" && (today.meals.length ? today.meals.map(m => <div className="wellness-row" key={m.id}>
            <span><strong>{m.name}</strong><small>{m.time || "Sem horário"}</small></span>
            <button onClick={() => open("meal", m.id, today.logs.find(l => l.kind === "meal" && "mealId" in l.value && l.value.mealId === m.id))}>Registrar refeição</button>
          </div>) : <p>Cadastre horários de refeições abaixo.</p>)}
        </section>
        {editor && <LogEditor key={editor.kind + editor.date + (editor.log?.id || editor.refId || "")} editor={editor} settings={data.settings}
          busy={busy} cancel={() => setEditor(null)} save={log => post({ action: "log", log }, "Registro salvo.")}/>}
        <WellnessConfig key={tab + data.revision} tab={tab} settings={data.settings} busy={busy}
          onDirty={() => { dirty.current = true; }}
          save={async settings => { const ok = await post({ action: "settings", settings, revision: data.revision }, "Configuração salva.");
            if (ok) dirty.current = false; return ok; }}/>
        <section className="wellness-panel"><div className="wellness-row"><h3>Histórico</h3>
          <label>Período <select value={period} onChange={e => setPeriod(Number(e.target.value))}>
            <option value={30}>30 dias</option><option value={90}>90 dias</option><option value={365}>365 dias</option></select></label></div>
          {tab === "Treinos" && <WorkoutProgress logs={history}/>}
          {history.length ? history.map(log => <div className="wellness-row" key={log.id}>
            <span><strong>{logSummary(log, data.settings)}</strong><small>{dateLabel(log.date)}</small></span>
            <div className="wellness-actions"><button onClick={() => open(log.kind, undefined, log)}>Editar</button>
              <button disabled={busy} onClick={() => void remove(log)}>Excluir</button></div>
          </div>) : <p>Nenhum registro neste período.</p>}
        </section>
      </>}
    </>}
    <p className="wellness-foot">Os lembretes são opcionais e aparecem na central de notificações enquanto a Astra estiver aberta.</p>
  </div>;
}

function logSummary(log: WellnessLog, settings: Wellness) {
  const v = log.value;
  if ("planName" in v) return `Treino · ${v.planName}`;
  if ("habitId" in v) return `${settings.habits.find(h => h.id === v.habitId)?.name || "Hábito"} · ${v.amount}`;
  if ("ml" in v) return `Água · ${v.ml} ml`;
  if ("bed" in v) return `Sono · ${duration(sleepMinutes(v.bed, v.wake))} · qualidade ${v.quality}/5`;
  if ("name" in v) return `Refeição · ${v.name}`;
  return kindLabel[log.kind];
}
function WorkoutProgress({ logs }: { logs: WellnessLog[] }) {
  const workouts = logs.filter(l => l.kind === "workout" && "planId" in l.value);
  const latest = new Map<string, { name: string; values: number[] }>();
  for (const l of workouts) if ("planId" in l.value) for (const e of l.value.exercises) {
    const key = l.value.planId + ":" + e.name;
    const item = latest.get(key) || { name: e.name, values: [] };
    if (item.values.length < 2) item.values.push(e.loadKg);
    latest.set(key, item);
  }
  if (!latest.size) return null;
  return <div className="wellness-progress"><h4>Evolução de cargas</h4>{[...latest].map(([key, item]) =>
    <p key={key}>{item.name} · {item.values[0]} kg{item.values.length > 1 ? ` · anterior ${item.values[1]} kg` : ""}</p>)}</div>;
}

function Days({ value, change }: { value: number[]; change: (days: number[]) => void }) {
  return <fieldset className="wellness-days"><legend>Dias da semana</legend>{weekdays.map((d, i) =>
    <label key={d}><input type="checkbox" checked={value.includes(i)}
      onChange={() => change(value.includes(i) ? value.filter(n => n !== i) : [...value, i].sort())}/>{d}</label>)}</fieldset>;
}
function WellnessConfig({ tab, settings, busy, save, onDirty }: {
  tab: Exclude<Tab, "Hoje">; settings: Wellness; busy: boolean; save: (w: Wellness) => Promise<boolean>; onDirty: () => void;
}) {
  const [draft, setDraft] = useState(() => structuredClone(settings));
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  function change(fn: (w: Wellness) => void) {
    const next = structuredClone(draft); fn(next); setDraft(next); setDirty(true); onDirty(); setError("");
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!validWellness(draft)) { setError("Confira nomes, dias, horários e valores. Lembretes precisam de horário."); return; }
    if (draft.plans.some(p => p.days.some(d => draft.restDays.includes(d)))) {
      setError("Um dia não pode estar marcado como treino e descanso ao mesmo tempo."); return;
    }
    if (await save(draft)) setDirty(false);
  }
  const timing = (time: string, remind: boolean, setTime: (v: string) => void, setRemind: (v: boolean) => void) =>
    <div className="wellness-fields"><label>Horário<input type="time" value={time} onChange={e => setTime(e.target.value)}/></label>
      <label className="wellness-check"><input type="checkbox" checked={remind} onChange={e => setRemind(e.target.checked)}/> Lembrar nesse horário</label></div>;
  return <section className="wellness-panel"><h3>Configurar {tab.toLowerCase()}</h3>
    <form onSubmit={submit} className="wellness-form">
      {tab === "Treinos" && <>
        <Days value={draft.restDays} change={v => change(w => { w.restDays = v; })}/>
        <div className="wellness-row"><strong>Fichas de treino</strong><button type="button" onClick={() => change(w => {
          w.plans.push({ id: uuid(), name: "", goal: "", days: [], time: "", remind: false, exercises: [{ id: uuid(), name: "", sets: 3, reps: 10 }] });
        })}>+ Ficha</button></div>
        {draft.plans.map((p, i) => <fieldset className="wellness-box" key={p.id}><legend>Ficha {i + 1}</legend>
          <div className="wellness-fields"><label>Nome<input required maxLength={120} value={p.name} onChange={e => change(w => { w.plans[i].name = e.target.value; })}/></label>
            <label>Objetivo<input required maxLength={120} placeholder="Ex. condicionamento" value={p.goal} onChange={e => change(w => { w.plans[i].goal = e.target.value; })}/></label></div>
          <Days value={p.days} change={v => change(w => { w.plans[i].days = v; })}/>
          {timing(p.time, p.remind, v => change(w => { w.plans[i].time = v; }), v => change(w => { w.plans[i].remind = v; }))}
          {p.exercises.map((ex, j) => <div className="wellness-fields" key={ex.id}>
            <label>Exercício<input required maxLength={120} value={ex.name} onChange={e => change(w => { w.plans[i].exercises[j].name = e.target.value; })}/></label>
            <label>Séries<input required type="number" min="1" max="100" value={ex.sets} onChange={e => change(w => { w.plans[i].exercises[j].sets = Number(e.target.value); })}/></label>
            <label>Repetições<input required type="number" min="1" max="1000" value={ex.reps} onChange={e => change(w => { w.plans[i].exercises[j].reps = Number(e.target.value); })}/></label>
            <button type="button" disabled={p.exercises.length === 1} onClick={() => change(w => { w.plans[i].exercises.splice(j, 1); })}>Remover exercício</button>
          </div>)}
          <div className="wellness-actions"><button type="button" onClick={() => change(w => { w.plans[i].exercises.push({ id: uuid(), name: "", sets: 3, reps: 10 }); })}>+ Exercício</button>
            <button type="button" onClick={() => { if (window.confirm("Remover esta ficha? O histórico será mantido.")) change(w => { w.plans.splice(i, 1); }); }}>Remover ficha</button></div>
        </fieldset>)}
      </>}
      {tab === "Hábitos" && <>
        <div className="wellness-row"><strong>Hábitos</strong><button type="button" onClick={() => change(w => {
          w.habits.push({ id: uuid(), name: "", days: [0,1,2,3,4,5,6], target: 1, unit: "vez", time: "", remind: false });
        })}>+ Hábito</button></div>
        {draft.habits.map((h, i) => <fieldset className="wellness-box" key={h.id}><legend>Hábito {i + 1}</legend>
          <div className="wellness-fields"><label>Nome<input required maxLength={120} placeholder="Ex. leitura" value={h.name} onChange={e => change(w => { w.habits[i].name = e.target.value; })}/></label>
            <label>Meta<input required type="number" min="1" max="100000" value={h.target} onChange={e => change(w => { w.habits[i].target = Number(e.target.value); })}/></label>
            <label>Unidade<input required maxLength={30} placeholder="páginas, minutos…" value={h.unit} onChange={e => change(w => { w.habits[i].unit = e.target.value; })}/></label></div>
          <Days value={h.days} change={v => change(w => { w.habits[i].days = v; })}/>
          {timing(h.time, h.remind, v => change(w => { w.habits[i].time = v; }), v => change(w => { w.habits[i].remind = v; }))}
          <button type="button" onClick={() => { if (window.confirm("Remover este hábito?")) change(w => { w.habits.splice(i, 1); }); }}>Remover hábito</button>
        </fieldset>)}
        <fieldset className="wellness-box"><legend>Água</legend><label>Meta diária em ml<input type="number" min="0" max="20000" value={draft.water.goalMl}
          onChange={e => change(w => { w.water.goalMl = Number(e.target.value); })}/></label>
          {timing(draft.water.time, draft.water.remind, v => change(w => { w.water.time = v; }), v => change(w => { w.water.remind = v; }))}
        </fieldset>
      </>}
      {tab === "Sono" && <fieldset className="wellness-box"><legend>Horários habituais</legend>
        <div className="wellness-fields"><label>Dormir<input type="time" value={draft.sleep.bed} onChange={e => change(w => { w.sleep.bed = e.target.value; })}/></label>
          <label>Acordar<input type="time" value={draft.sleep.wake} onChange={e => change(w => { w.sleep.wake = e.target.value; })}/></label></div>
        <label className="wellness-check"><input type="checkbox" checked={draft.sleep.remind} onChange={e => change(w => { w.sleep.remind = e.target.checked; })}/> Lembrar no horário de dormir</label>
      </fieldset>}
      {tab === "Alimentação" && <>
        <div className="wellness-row"><strong>Horários de refeições</strong><button type="button" onClick={() => change(w => {
          w.meals.push({ id: uuid(), name: "", days: [0,1,2,3,4,5,6], time: "", remind: false });
        })}>+ Refeição</button></div>
        {draft.meals.map((m, i) => <fieldset className="wellness-box" key={m.id}><legend>Refeição {i + 1}</legend>
          <label>Nome<input required maxLength={120} placeholder="Ex. almoço" value={m.name} onChange={e => change(w => { w.meals[i].name = e.target.value; })}/></label>
          <Days value={m.days} change={v => change(w => { w.meals[i].days = v; })}/>
          {timing(m.time, m.remind, v => change(w => { w.meals[i].time = v; }), v => change(w => { w.meals[i].remind = v; }))}
          <button type="button" onClick={() => { if (window.confirm("Remover esta refeição?")) change(w => { w.meals.splice(i, 1); }); }}>Remover refeição</button>
        </fieldset>)}
      </>}
      {error && <p className="wellness-error" role="alert">{error}</p>}
      <button className="wellness-primary" disabled={!dirty || busy}>{busy ? "Salvando…" : "Salvar configuração"}</button>
    </form>
  </section>;
}

function LogEditor({ editor, settings, busy, cancel, save }: {
  editor: Editor; settings: Wellness; busy: boolean; cancel: () => void; save: (l: WellnessLog) => Promise<boolean>;
}) {
  const existing = editor.log?.value;
  const [refId, setRefId] = useState(editor.refId || (existing && "planId" in existing ? (existing as WorkoutResult).planId :
    existing && "habitId" in existing ? existing.habitId : existing && "mealId" in existing ? existing.mealId : ""));
  const [exercises, setExercises] = useState(() => {
    if (existing && "planId" in existing) return structuredClone(existing.exercises);
    return (settings.plans.find(p => p.id === editor.refId)?.exercises || []).map(e => ({ name: e.name, sets: e.sets, reps: e.reps, loadKg: 0 }));
  });
  const [number, setNumber] = useState(() => existing && "ml" in existing ? existing.ml :
    existing && "amount" in existing ? existing.amount : 0);
  const [bed, setBed] = useState(existing && "bed" in existing ? existing.bed : settings.sleep.bed);
  const [wake, setWake] = useState(existing && "wake" in existing ? existing.wake : settings.sleep.wake);
  const [quality, setQuality] = useState(existing && "quality" in existing ? existing.quality : 3);
  const [notes, setNotes] = useState(existing && "notes" in existing ? existing.notes : "");
  const [error, setError] = useState("");
  const plan = settings.plans.find(p => p.id === refId);
  const habit = settings.habits.find(h => h.id === refId);
  const meal = settings.meals.find(m => m.id === refId);
  function selectPlan(id: string) {
    setRefId(id);
    setExercises((settings.plans.find(p => p.id === id)?.exercises || []).map(e => ({ name: e.name, sets: e.sets, reps: e.reps, loadKg: 0 })));
  }
  function changeExercise(i: number, key: "sets" | "reps" | "loadKg", value: number) {
    setExercises(current => current.map((e, index) => index === i ? { ...e, [key]: value } : e));
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    let value: WellnessLog["value"];
    if (editor.kind === "workout") {
      const old = existing && "planId" in existing ? existing : null;
      if (!plan && !old) { setError("Selecione uma ficha."); return; }
      value = { planId: plan?.id || old!.planId, planName: plan?.name || old!.planName, exercises };
    } else if (editor.kind === "habit") {
      if (!refId) { setError("Hábito inválido."); return; }
      value = { habitId: refId, amount: number };
    } else if (editor.kind === "water") value = { ml: number };
    else if (editor.kind === "sleep") value = { bed, wake, quality };
    else {
      const old = existing && "mealId" in existing ? existing : null;
      if (!meal && !old) { setError("Refeição inválida."); return; }
      value = { mealId: meal?.id || old!.mealId, name: meal?.name || old!.name, notes };
    }
    const log: WellnessLog = { id: editor.log?.id || uuid(), kind: editor.kind, date: editor.date, value };
    log.id = logKey(log);
    if (!validLog(log)) { setError("Confira os valores e horários do registro."); return; }
    await save(log);
  }
  return <section className="wellness-panel wellness-editor"><div className="wellness-row"><h3>Registrar {kindLabel[editor.kind].toLowerCase()}</h3>
    <span>{dateLabel(editor.date)}</span></div>
    <form className="wellness-form" onSubmit={submit}>
      {editor.kind === "workout" && <>
        {!editor.log && <label>Ficha<select required value={refId} onChange={e => selectPlan(e.target.value)}>
          <option value="">Selecione</option>{settings.plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
        {exercises.map((ex, i) => <fieldset className="wellness-box" key={i}><legend>{ex.name}</legend>
          <div className="wellness-fields">{(["sets", "reps", "loadKg"] as const).map(key => <label key={key}>
            {key === "sets" ? "Séries" : key === "reps" ? "Repetições" : "Carga (kg)"}
            <input type="number" required min={key === "loadKg" ? "0" : "1"} max={key === "loadKg" ? "2000" : key === "sets" ? "100" : "1000"}
              step={key === "loadKg" ? "0.01" : "1"} value={ex[key]} onChange={e => changeExercise(i, key, Number(e.target.value))}/></label>)}</div>
        </fieldset>)}
      </>}
      {(editor.kind === "habit" || editor.kind === "water") && <label>{editor.kind === "water" ? "Total de água (ml)" : `${habit?.name || "Hábito"} · ${habit?.unit || "quantidade"}`}
        <input required type="number" min="0" max="100000" value={number} onChange={e => setNumber(Number(e.target.value))}/></label>}
      {editor.kind === "water" && <div className="wellness-actions">{[250, 500].map(n => <button type="button" key={n}
        onClick={() => setNumber(v => Math.min(100000, v + n))}>+ {n} ml</button>)}</div>}
      {editor.kind === "sleep" && <>
        <div className="wellness-fields"><label>Hora de dormir<input required type="time" value={bed} onChange={e => setBed(e.target.value)}/></label>
          <label>Hora de acordar<input required type="time" value={wake} onChange={e => setWake(e.target.value)}/></label></div>
        <label>Qualidade percebida<select value={quality} onChange={e => setQuality(Number(e.target.value))}>
          {[1,2,3,4,5].map(n => <option key={n} value={n}>{n} / 5</option>)}</select></label>
      </>}
      {editor.kind === "meal" && <label>{meal?.name || "Refeição"} · observações opcionais
        <textarea maxLength={1000} value={notes} onChange={e => setNotes(e.target.value)} placeholder="O que você comeu?"/></label>}
      {error && <p role="alert" className="wellness-error">{error}</p>}
      <div className="wellness-actions"><button className="wellness-primary" disabled={busy}>Salvar registro</button>
        <button type="button" onClick={cancel}>Cancelar</button></div>
    </form>
  </section>;
}

export function WellnessToday({ go }: { go: (page: string) => void }) {
  const [data, setData] = useState<Data | null>(null);
  const date = financeToday();
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const response = await fetch(`/api/wellness?from=${date}&to=${date}`, { cache: "no-store" });
        const result = await readJson<Data>(response);
        if (response.ok && live) setData(result);
      } catch { /* The next refresh retries. */ }
    }
    void load(); const timer = setInterval(load, 60000);
    return () => { live = false; clearInterval(timer); };
  }, [date]);
  const day = data && dailyWellness(data.settings, data.logs, date);
  return <section className="wellness-panel wellness-today"><div className="wellness-row"><h3>Bem-estar hoje</h3>
    <button onClick={() => go("Bem-estar")}>Abrir acompanhamento</button></div>
    {day ? <p>{day.rest ? "Descanso planejado" : day.plans.length ? day.plans.map(p => p.name).join(", ") : "Sem treino planejado"}
      {" · "}{day.habits.length} hábitos · {day.water} ml de água</p> : <p>Carregando acompanhamento…</p>}
  </section>;
}
