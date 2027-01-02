"use client";

import { useState } from "react";
import { buildDailySummary, defaultSummaryPeriod, type SummaryItem, type SummaryPeriod, type SummarySchedule } from "../lib/daily-summary";
import { money, monthlySummary, type FinanceEntry } from "../lib/finance";
import { DashboardIcon } from "./dashboard-icons";

const clock = (value: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date(value));

function SummaryList({ title, items, empty, detail, select }: {
  title: string; items: SummaryItem[]; empty: string;
  detail?: (item: SummaryItem) => string; select?: (item: SummaryItem) => void;
}) {
  return <section className="briefing-column"><h3>{title}</h3>
    {items.length ? <ul>{items.slice(0, 3).map(item => <li key={item.id}>
      {select ? <button type="button" onClick={() => select(item)}>{item.title}</button> : <span>{item.title}</span>}
      {detail && <small>{detail(item)}</small>}
    </li>)}</ul> : <p className="briefing-empty">{empty}</p>}
    {items.length > 3 && <small className="briefing-more">+ {items.length - 3} outros</small>}
  </section>;
}

export default function DailyBriefing({ items, schedules, now, entries, selectTask, go }: {
  items: SummaryItem[]; schedules: SummarySchedule[]; now: Date | null; entries: FinanceEntry[] | null;
  selectTask: (item: SummaryItem) => void; go: (page: string) => void;
}) {
  const [choice, setChoice] = useState<SummaryPeriod | null>(null);
  if (!now) return null;
  const summary = buildDailySummary(items, now, schedules);
  const period = choice || defaultSummaryPeriod(now);
  const evening = period === "evening";
  const todayEntries = (entries || []).filter(entry => (entry.kind === "bill" ? entry.paidAt : entry.date) === summary.today);
  const finance = monthlySummary(todayEntries, summary.today.slice(0, 7));
  return <section className="home-card daily-briefing" aria-labelledby="briefing-heading">
    <div className="briefing-header">
      <div><span className="briefing-eyebrow"><DashboardIcon name="sparkle" size={15}/> Rotina diária</span>
        <h2 id="briefing-heading">Resumo diário</h2>
        <p>{evening ? "Balanço do dia e preparação para amanhã." : "Um panorama das suas prioridades e compromissos."}</p></div>
      <div className="briefing-tabs" aria-label="Período do resumo">
        <button type="button" aria-pressed={!evening} onClick={() => setChoice("morning")}>Manhã</button>
        <button type="button" aria-pressed={evening} onClick={() => setChoice("evening")}>Fim do dia</button>
        {choice && <button type="button" className="briefing-auto" onClick={() => setChoice(null)}>Automático</button>}
      </div>
    </div>
    <div className="briefing-grid">
      {evening ? <>
        <SummaryList title={`Concluídas hoje · ${summary.completed.length}`} items={summary.completed} empty="Nenhuma conclusão registrada hoje."/>
        <SummaryList title={`Pendências · ${summary.pending.length}`} items={summary.pending} empty="Nenhuma tarefa aberta." select={selectTask}/>
        <SummaryList title="Agenda de amanhã" items={summary.nextDay} empty="Nenhum compromisso registrado para amanhã." detail={item => clock(item.dueAt!)}/>
      </> : <>
        <SummaryList title={`Prioridades · ${summary.pending.length} abertas`} items={summary.pending} empty="Nenhuma tarefa aberta." select={selectTask}
          detail={item => item.dueAt && Date.parse(item.dueAt) < now.getTime() ? "Prazo vencido" : item.importance === "high" ? "Importância alta" : "Em aberto"}/>
        <SummaryList title="Restante da agenda" items={summary.remainingToday} empty="Nenhum compromisso restante hoje." detail={item => clock(item.dueAt!)}/>
        <SummaryList title="Notas destacadas" items={summary.notes} empty="Nenhuma nota destacada."/>
      </>}
    </div>
    <div className="briefing-footer">
      {summary.overdue.length > 0 && <span>{summary.overdue.length} {summary.overdue.length === 1 ? "tarefa vencida" : "tarefas vencidas"}</span>}
      {!!todayEntries.length && <button type="button" onClick={() => go("Financeiro")}>Hoje · Receitas {money(finance.income)} · Despesas {money(finance.expense)}</button>}
      {!evening && summary.notes.length > 0 && <button type="button" onClick={() => go("Notas")}>Abrir notas</button>}
      {evening && summary.untracked && <small>Conclusões antigas sem data não entram na contagem.</small>}
    </div>
  </section>;
}
