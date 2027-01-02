"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { readJson } from "../lib/client-json";
import type { NotificationPage, NotificationRecord } from "../lib/notification-rules";
import { DashboardIcon } from "./dashboard-icons";

type Inbox = { notifications: NotificationRecord[]; unread: number; total: number; pageSize: number; page: number };
const empty: Inbox = { notifications: [], unread: 0, total: 0, pageSize: 50, page: 0 };

export function useNotifications(focus: boolean, ready: boolean) {
  const [inbox, setInbox] = useState<Inbox>(empty);
  const [page, setPage] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef(0);
  const load = useCallback(async () => {
    const token = ++request.current;
    try {
      const response = await fetch(`/api/notifications?page=${page}&focus=${focus ? 1 : 0}`, { cache: "no-store" });
      const data = await readJson<Inbox & { error?: string }>(response);
      if (!response.ok) throw new Error(data.error || "Falha ao carregar notificações.");
      if (token === request.current) { setInbox(data); setError(""); }
    } catch (e) { if (token === request.current) setError(e instanceof Error ? e.message : "Falha ao carregar notificações."); }
  }, [page, focus]);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    const requests = request;
    queueMicrotask(() => { if (active) void load(); });
    const timer = setInterval(load, 15000);
    return () => { active = false; clearInterval(timer); ++requests.current; };
  }, [load, ready]);
  async function mark(id?: string) {
    setBusy(true);
    try {
      const response = await fetch("/api/notifications", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { action: "read", id } : { action: "readAll" }) });
      const data = await readJson<{ error?: string }>(response);
      if (!response.ok) throw new Error(data.error || "Não foi possível marcar como lida.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível marcar como lida."); }
    finally { setBusy(false); }
  }
  return { ...inbox, page, setPage, error, busy, mark, refresh: load };
}

const labels = { task: "Tarefa", agenda: "Agenda", finance: "Financeiro", insight: "Insight", focus: "Modo Foco" };
const date = (value: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(value));

export function NotificationBell({ unread, open }: { unread: number; open: () => void }) {
  return <button type="button" className="notification-bell" onClick={open} aria-label={`Notificações, ${unread} não lidas`} title="Central de notificações">
    <DashboardIcon name="bell" size={20}/>{unread > 0 && <span aria-hidden="true">{unread > 99 ? "99+" : unread}</span>}
  </button>;
}

export function NotificationCenter({ inbox, go }: { inbox: ReturnType<typeof useNotifications>; go: (page: NotificationPage) => void }) {
  return <section className="notification-center">
    <header><div><h1>Notificações</h1><p>Histórico de avisos do seu Astra · {inbox.unread} não lidas</p></div>
      <button disabled={!inbox.unread || inbox.busy} onClick={() => void inbox.mark()}>Marcar todas como lidas</button></header>
    {inbox.error && <p role="alert" className="notification-error">{inbox.error}</p>}
    <div className="notification-list">
      {inbox.notifications.map(item => <article className={"notification-row" + (item.readAt ? "" : " unread")} key={item.id}>
        <div className="notification-row-meta"><span>{labels[item.kind]}</span><time>{date(item.createdAt)}</time>{!item.readAt && <b>Não lida</b>}</div>
        <strong>{item.title}</strong><p>{item.detail}</p>
        <div className="notification-row-actions"><button onClick={() => go(item.page)}>Abrir seção</button>
          {!item.readAt && <button disabled={inbox.busy} onClick={() => void inbox.mark(item.id)}>Marcar como lida</button>}</div>
      </article>)}
      {!inbox.notifications.length && !inbox.error && <p className="notification-empty">Nenhuma notificação registrada por enquanto.</p>}
    </div>
    <footer><button disabled={inbox.page === 0} onClick={() => inbox.setPage(inbox.page - 1)}>Anterior</button>
      <span>Página {inbox.page + 1}</span><button disabled={(inbox.page + 1) * inbox.pageSize >= inbox.total} onClick={() => inbox.setPage(inbox.page + 1)}>Próxima</button></footer>
  </section>;
}
