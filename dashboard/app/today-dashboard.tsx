"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { readJson } from "../lib/client-json";
import { financeToday, money, monthlySummary, type FinanceEntry } from "../lib/finance";
import { taskPriority, validImportance, type TaskImportance } from "../lib/task-priority";
import { comparePreferredTasks, type PersonalPreferences } from "../lib/personal-preferences";
import type { SummarySchedule } from "../lib/daily-summary";
import { buildPersonalInsights } from "../lib/personal-insights";
import { DashboardIcon } from "./dashboard-icons";
import { NewsPreview } from "./content-dashboard";
import DailyBriefing from "./daily-briefing";
import { RoutineToday } from "./profile-dashboard";
import { WellnessToday } from "./wellness-dashboard";

type Item = { id: string; type: string; title: string; content: string; status: string; category: string; dueAt: string | null; updatedAt: string; pinned?: boolean; importance?: string | null; completedAt?: string | null };
type Props = {
  preferences: PersonalPreferences;
  items: Item[]; schedules: SummarySchedule[]; name: string; connected: boolean;
  personal: (body: Record<string, unknown>) => Promise<void>; go: (page: string) => void;
  composerOpen: boolean; setComposerOpen: (open: boolean) => void;
  focus: { active: boolean; until: number; minutes: number; toggle: () => void };
};
const zone = "America/Sao_Paulo";
const time = (value: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(new Date(value));
const dateKey = (value: string) => financeToday(new Date(value));
const shortDate = (value: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: zone, day: "2-digit", month: "short" }).format(new Date(value)).replace(".", "");
const validTime = (value: string | null): value is string => !!value && Number.isFinite(Date.parse(value));
const greeting = (date: Date) => {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }).format(date));
  return hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
};
const longDate = (date: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: zone, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(date);
const capitalize = (s: string) => s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1);
const priorityLabel = { high: "Alta", medium: "Média", low: "Baixa" };
function localInput(value: string | null) {
  if (!validTime(value)) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(value));
  const part = (type: string) => parts.find(p => p.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}

function Card({ title, meta, children, className = "" }: { title: string; meta?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={"home-card " + className}><div className="home-card-heading"><h2>{title}</h2>{meta && <div className="home-card-meta">{meta}</div>}</div>{children}</section>;
}

function FinanceChart({ entries, today }: { entries: FinanceEntry[]; today: string }) {
  const month = today.slice(0, 7);
  const days = Number(today.slice(8));
  const points: number[] = [];
  for (let day = 1; day <= days; day++) {
    const date = month + "-" + String(day).padStart(2, "0");
    const summary = monthlySummary(entries.filter(entry => (entry.kind === "bill" ? entry.paidAt || "9999" : entry.date) <= date), month);
    points.push(summary.balance);
  }
  const hasData = entries.some(entry => (entry.kind === "bill" ? entry.paidAt : entry.date)?.startsWith(month) && (entry.kind === "bill" ? entry.paidAt! : entry.date) <= today);
  const min = Math.min(0, ...points), max = Math.max(0, ...points);
  const range = max - min || 1;
  const coords = points.map((v, i) => [points.length === 1 ? 0 : i / (points.length - 1) * 400, 69 - (v - min) / range * 60]);
  const line = coords.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const end = coords.at(-1)?.[0] ?? 0;
  const labels = [...new Set([1, Math.max(1, Math.round(days / 3)), Math.max(1, Math.round(days * 2 / 3)), days])];
  return <div className="home-chart" aria-label={hasData ? "Evolução do saldo registrado neste mês" : "Sem lançamentos neste mês"}>
    <svg viewBox="0 0 400 80" preserveAspectRatio="none" role="img" aria-label="Gráfico do saldo acumulado">
      <defs><linearGradient id="home-chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#34d399" stopOpacity=".42"/><stop offset="100%" stopColor="#10b981" stopOpacity=".02"/></linearGradient></defs>
      {hasData && <path d={`${line} L${end} 79 L0 79 Z`} fill="url(#home-chart-fill)"/>}
      <path d={hasData ? line : "M0 60 L400 60"} fill="none" stroke={hasData ? "#43cba5" : "#34434a"} strokeWidth="2" vectorEffect="non-scaling-stroke"/>
    </svg>
    <div className="home-chart-labels">{labels.map(day => <span key={day}>{String(day).padStart(2, "0")}</span>)}</div>
  </div>;
}

export default function TodayDashboard({ items, schedules, name, connected, personal, go, composerOpen, setComposerOpen, focus, preferences }: Props) {
  const [now, setNow] = useState<Date | null>(null);
  const [entries, setEntries] = useState<FinanceEntry[] | null>(null);
  const [financeError, setFinanceError] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Pessoal");
  const [due, setDue] = useState("");
  const [importance, setImportance] = useState<TaskImportance>("normal");
  const [editing, setEditing] = useState<Item | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showInsights, setShowInsights] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick(); const timer = setInterval(tick, 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const response = await fetch("/api/finance", { cache: "no-store" });
        const result = await readJson<{ entries?: FinanceEntry[]; error?: string }>(response);
        if (!response.ok || !result.entries) throw new Error();
        if (alive) { setEntries(result.entries); setFinanceError(false); }
      } catch { if (alive) setFinanceError(true); }
    };
    void load(); const timer = setInterval(load, 15000);
    return () => { alive = false; clearInterval(timer); };
  }, []);
  useEffect(() => {
    if (!composerOpen) return;
    titleRef.current?.focus();
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setComposerOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [composerOpen, setComposerOpen]);

  const today = now ? financeToday(now) : "1970-01-01";
  const currentTime = now?.getTime() ?? 0;
  const tasks = items.filter(item => item.type === "task" && item.status !== "archived");
  const pending = tasks.filter(item => item.status !== "done").sort((a, b) => comparePreferredTasks(a, b, currentTime, preferences.preferredCategory));
  const orderedTasks = [...pending, ...tasks.filter(item => item.status === "done")];
  const shownTasks = showAll ? orderedTasks : orderedTasks.slice(0, 4);
  const events = items.filter(item => (item.type === "event" || item.type === "reminder") && item.status === "open" && validTime(item.dueAt))
    .sort((a, b) => Date.parse(a.dueAt!) - Date.parse(b.dueAt!));
  const todayEvents = events.filter(item => dateKey(item.dueAt!) === today);
  const nextEvents = todayEvents.length ? todayEvents : events.filter(item => Date.parse(item.dueAt!) >= currentTime);
  const summary = monthlySummary((entries || []).filter(entry => (entry.kind === "bill" ? entry.paidAt || "9999" : entry.date) <= today || (entry.kind === "bill" && !entry.paidAt)), today.slice(0, 7));
  const insights = now ? buildPersonalInsights(items, schedules, financeError ? [] : entries || [], now, focus.active, preferences.preferredCategory) : [];

  async function update(body: Record<string, unknown>) {
    setSaving(true); setError("");
    try { await personal(body); return true; }
    catch (e) { setError(e instanceof Error ? e.message : "Ação não concluída."); return false; }
    finally { setSaving(false); }
  }
  function openComposer(task: Item | null = null) {
    setError(""); setEditing(task); setTitle(task?.title || "");
    setCategory(task?.category || "Pessoal"); setDue(localInput(task?.dueAt || null));
    setImportance(validImportance(task?.importance) ? task.importance : "normal");
    setComposerOpen(true);
  }
  async function add(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || saving) return;
    const dueAt = due ? new Date(due + "-03:00").toISOString() : null;
    if (await update({ action: editing ? "taskUpdate" : "create", id: editing?.id, type: "task", title: title.trim(), category, dueAt, importance })) {
      setEditing(null); setComposerOpen(false);
    }
  }
  return <div className="home-dashboard">
    <div className="home-welcome">
      <div><h1>{now ? greeting(now) : "Olá"}, {name.split(" ")[0]}</h1><p>{now ? capitalize(longDate(now)) : "Seu painel pessoal"}</p></div>
      <div className="home-actions">
        <span className="home-status"><DashboardIcon name="sparkle" size={15}/>{connected ? "Astra disponível" : "Modo local"}</span>
        <button className="home-icon-button" aria-label="Abrir notificações" title="Central de notificações" onClick={() => go("Notificações")}><DashboardIcon name="bell" size={19}/></button>
        <button className="home-icon-button" aria-label="Nova tarefa" title="Nova tarefa" onClick={() => openComposer()}><DashboardIcon name="plus" size={20}/></button>
      </div>
    </div>
    {error && !composerOpen && <div className="home-error" role="alert">{error}</div>}
    <div className="home-grid">
      <Card title="Tarefas abertas" meta={`${pending.length} ${pending.length === 1 ? "pendente" : "pendentes"}`}>
        <div className="home-task-list">
          {shownTasks.map(task => <div className="home-task-row" key={task.id}><button className={"home-task " + (task.status === "done" ? "is-done" : "")} disabled={saving}
            aria-label={(task.status === "done" ? "Reabrir: " : "Concluir: ") + task.title} onClick={() => void update({ action: "toggle", id: task.id })}>
            <span className="home-check">{task.status === "done" && <DashboardIcon name="check" size={15}/>}</span>
            <span className="home-task-info"><span className="home-task-title">{task.title}</span>
              <span className="home-task-details">
                {task.status !== "done" && <span className={"home-priority " + taskPriority(task, currentTime).level} title={taskPriority(task, currentTime).reason}>Prioridade {priorityLabel[taskPriority(task, currentTime).level]}</span>}
                <span>{task.category || "Pessoal"}</span>
                <time>{validTime(task.dueAt) ? (dateKey(task.dueAt) === today ? time(task.dueAt) : shortDate(task.dueAt) + " · " + time(task.dueAt)) : "Sem prazo"}</time>
              </span>
            </span>
          </button><button className="home-task-edit" aria-label={"Editar: " + task.title} title="Editar tarefa" disabled={saving} onClick={() => openComposer(task)}><DashboardIcon name="edit" size={17}/></button></div>)}
          {!shownTasks.length && <div className="home-empty"><DashboardIcon name="check" size={22}/><span>Nenhuma tarefa por enquanto.</span><button onClick={() => openComposer()}>Adicionar tarefa</button></div>}
          {!!shownTasks.length && <div className="home-task-links"><button className="home-inline-link" onClick={() => openComposer()}><DashboardIcon name="plus" size={15}/> Adicionar tarefa</button>
            {orderedTasks.length > 4 && <button className="home-inline-link" onClick={() => setShowAll(!showAll)}>{showAll ? "Mostrar menos" : `Ver todas (${orderedTasks.length})`}</button>}</div>}
        </div>
      </Card>
      <Card title="Agenda e lembretes" meta={todayEvents.length ? `Hoje · ${todayEvents.length} ${todayEvents.length === 1 ? "item" : "itens"}` : "Próximos"}>
        <div className="home-agenda">
          {nextEvents.slice(0, 4).map(item => <div className="home-event" key={item.id}>
            <time>{dateKey(item.dueAt!) === today ? time(item.dueAt!) : shortDate(item.dueAt!)}</time><i/>
            <span className={Date.parse(item.dueAt!) >= currentTime ? "upcoming" : ""}>{item.title}</span>
          </div>)}
          {!nextEvents.length && <div className="home-empty"><DashboardIcon name="calendar" size={23}/><span>Nenhum compromisso próximo.</span><button onClick={() => go("Alarmes")}>Abrir alarmes</button></div>}
        </div>
      </Card>
      <Card title="Resumo financeiro" meta={<button className="home-chip" onClick={() => go("Financeiro")}>Este mês</button>} className="home-finance">
        {financeError ? <div className="home-empty">Não foi possível carregar os dados financeiros.</div> : <>
          <div className="home-finance-numbers">
            <div><strong>{entries ? money(summary.balance) : "—"}</strong><small>Saldo do mês</small></div>
            <div className="home-finance-detail"><span>Receitas <b>{entries ? money(summary.income) : "—"}</b></span><span>Despesas <b>{entries ? money(summary.expense) : "—"}</b></span></div>
          </div>
          {entries && <FinanceChart entries={entries} today={today}/>}
        </>}
      </Card>
      <Card title="Insights da IA" className="home-insights" meta={<DashboardIcon name="sparkle" size={23}/>}>
        <div className="home-insight-list" aria-live="polite">
          {insights.slice(0, showInsights ? 3 : 2).map(insight => <div className="home-insight-item" key={insight.id}>
            <span className={"home-insight-tag" + (insight.attention ? " attention" : "")}>{insight.label}</span>
            <strong>{insight.title}</strong><p>{insight.description}</p>
            <button className="home-inline-link" onClick={() => {
              const target = insight.target;
              if (target.kind === "page") go(target.page);
              else { const task = items.find(item => item.id === target.id); if (task) openComposer(task); }
            }}>{insight.actionLabel} →</button>
          </div>)}
          {now && !insights.length && <p>Nenhuma sugestão no momento. Novas recomendações aparecem conforme seus dados mudam.</p>}
        </div>
        {insights.length > 2 && <button className="home-inline-link home-insight-more" onClick={() => setShowInsights(!showInsights)}>{showInsights ? "Mostrar menos" : "Mais sugestões"}</button>}
        <div className="home-focus"><span>{focus.active ? `Modo Foco até ${time(new Date(focus.until).toISOString())}` : "Ativar Modo Foco para hoje?"}</span>
          <button onClick={focus.toggle}>{focus.active ? "Encerrar" : `Ativar · ${focus.minutes} min`}</button></div>
        <div className="home-insight-note"><i/> {focus.active ? "Sugestões de notas e finanças pausadas. Alarmes seguem ativos." : "Sugestões locais baseadas nos seus dados."}</div>
      </Card>
    </div>
    <div className="home-extra"><DailyBriefing items={items} schedules={schedules} now={now} entries={financeError ? null : entries} go={go}
      selectTask={task => { const item = items.find(value => value.id === task.id); if (item) openComposer(item); }}/></div>
    <div className="home-extra"><RoutineToday go={go}/></div>
    <div className="home-extra"><WellnessToday go={go}/></div>
    {items.some(item => item.type === "note" && item.pinned && item.status !== "archived") && <div className="home-extra">
      <Card title="Notas destacadas" meta={<button className="home-chip" onClick={() => go("Notas")}>Abrir notas</button>}>
        {items.filter(item => item.type === "note" && item.pinned && item.status !== "archived").slice(0, 5).map(item => <p key={item.id}>{item.title}</p>)}
      </Card>
    </div>}
    <div className="home-extra"><NewsPreview open={() => go("Conteúdo")}/></div>
    {composerOpen && <div className="home-modal-backdrop">
      <section className="home-modal" role="dialog" aria-modal="true" aria-labelledby="new-task-heading">
        <div className="home-card-heading"><h2 id="new-task-heading">{editing ? "Editar tarefa" : "Nova tarefa"}</h2><button className="home-icon-button" aria-label="Fechar" disabled={saving} onClick={() => setComposerOpen(false)}><DashboardIcon name="close" size={18}/></button></div>
        <form onSubmit={add}>
          <label>Tarefa<input ref={titleRef} value={title} onChange={event => setTitle(event.target.value)} placeholder="O que você precisa fazer?" maxLength={200} required/></label>
          <label>Categoria<select value={category} onChange={event => setCategory(event.target.value)}>{[...new Set(["Pessoal", "Trabalho", "Estudos", "Outros", category])].map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Importância<select value={importance} onChange={event => setImportance(event.target.value as TaskImportance)}><option value="low">Baixa</option><option value="normal">Normal</option><option value="high">Alta</option></select></label>
          <small className="home-priority-help">A prioridade é calculada pela importância e pela proximidade do prazo.</small>
          <label>Prazo opcional<input type="datetime-local" value={due} onChange={event => setDue(event.target.value)}/></label>
          {error && <p className="home-error" role="alert">{error}</p>}
          <button className="home-submit" disabled={saving || !title.trim()}>{saving ? "Salvando…" : editing ? "Salvar alterações" : "Criar tarefa"}</button>
        </form>
      </section>
    </div>}
  </div>;
}
