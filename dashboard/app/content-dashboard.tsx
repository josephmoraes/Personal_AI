"use client";

import { useEffect, useState } from "react";
import { readJson } from "../lib/client-json";
import { newsTopics, type NewsArticle, type NewsTopic } from "../lib/news-core";
import "./content-dashboard.css";

type NewsData = { topics: NewsTopic[]; learnedTopics: NewsTopic[]; learningEnabled: boolean; articles: NewsArticle[]; unavailable: string[]; checkedAt: string };
type PendingData = {
  items: { id: string; type: string; title: string; dueAt: string | null }[];
  bills: { id: string; title: string; date: string }[];
};
const topicLabel = (topic: string) => newsTopics.find(t => t.id === topic)?.label || "Geral";
const formatDate = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value.length === 10 ? value + "T12:00:00Z" : value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short" }).format(date) : "";
};
async function getNews() {
  const response = await fetch("/api/news", { cache: "no-store" });
  if (!response.ok) throw new Error("Não foi possível carregar as notícias.");
  return readJson<NewsData>(response);
}
function ArticleCard({ article, learning }: { article: NewsArticle; learning: boolean }) {
  function observe() {
    if (!learning || article.topic === "geral") return;
    void fetch("/api/learning", { method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
      body: JSON.stringify({ action: "observe", preference: { kind: "newsTopic", value: article.topic } }) }).catch(() => {});
  }
  return <a className="news-card" href={article.url} target="_blank" rel="noopener noreferrer" onClick={observe}>
    <span>{topicLabel(article.topic)} · {article.source}</span><strong>{article.title}</strong>
    <small>{formatDate(article.publishedAt)} ↗</small>
  </a>;
}
export function NewsPreview({ open }: { open: () => void }) {
  const [articles, setArticles] = useState<NewsArticle[] | null>(null);
  const [learning, setLearning] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    getNews().then(data => { if (active) { setArticles(data.articles.slice(0, 3)); setLearning(data.learningEnabled); } })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  return <section className="content-preview"><header><h3>Notícias para você</h3><button onClick={open}>Ver notícias →</button></header>
    {failed || articles?.length === 0 ? <p>Fontes de notícias indisponíveis no momento.</p> : articles === null ? <p>Carregando notícias…</p>
      : <div className="news-preview-grid">{articles.map(a => <ArticleCard key={a.url} article={a} learning={learning}/>)}</div>}
  </section>;
}
function NewsSection() {
  const [data, setData] = useState<NewsData | null>(null);
  const [topics, setTopics] = useState<NewsTopic[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function load() { const result = await getNews(); setData(result); setTopics(result.topics); }
  useEffect(() => {
    let active = true;
    getNews().then(result => { if (active) { setData(result); setTopics(result.topics); } })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : "Falha ao carregar."); });
    return () => { active = false; };
  }, []);
  async function save() {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/news", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topics }) });
      if (!response.ok) throw new Error("Não foi possível salvar os interesses.");
      await load(); setNotice("Interesses salvos.");
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao salvar."); }
    finally { setBusy(false); }
  }
  async function reload() {
    setBusy(true); setError(""); setNotice("");
    try { await load(); } catch (e) { setError(e instanceof Error ? e.message : "Falha ao carregar."); }
    finally { setBusy(false); }
  }
  return <>
    <details className="content-settings"><summary>Seus interesses</summary>
      <p>Escolha os assuntos que deseja acompanhar. Sem seleção, serão exibidas notícias gerais.</p>
      <div className="topic-grid">{newsTopics.map(t => <label key={t.id}><input type="checkbox" checked={topics.includes(t.id)}
        onChange={e => setTopics(current => e.target.checked ? [...current, t.id] : current.filter(id => id !== t.id))}/> {t.label}</label>)}</div>
      <button className="content-primary" disabled={busy} onClick={() => void save()}>Salvar interesses</button>
      {!!data?.learnedTopics.length && <p>Interesses aprendidos e aprovados em Configurações · {data.learnedTopics.map(topicLabel).join(", ")}</p>}
      <p>As fontes RSS recebem apenas a solicitação do feed escolhido. Seus dados pessoais não são enviados.</p>
    </details>
    <div className="content-section-head"><div><h3>Notícias</h3><p>Manchetes de fontes públicas com links para a publicação original.</p></div>
      <button disabled={busy} onClick={() => void reload()}>Recarregar</button></div>
    {error && <p role="alert" className="content-error">{error}</p>}{notice && <p role="status" className="content-success">{notice}</p>}
    {!data && !error && <p>Carregando fontes…</p>}
    {data?.unavailable.length ? <p className="content-muted">Algumas fontes estão indisponíveis. As demais continuam disponíveis.</p> : null}
    {data && (data.articles.length ? <div className="news-grid">{data.articles.map(a => <ArticleCard key={a.url} article={a} learning={data.learningEnabled}/>)}</div> : <p>Nenhuma notícia disponível agora.</p>)}
  </>;
}
function PendingSection(){
 const [data,setData]=useState<PendingData|null>(null),[error,setError]=useState("");
 const load=async()=>{try{setError("");const r=await fetch("/api/pending",{cache:"no-store"});if(!r.ok)throw Error();setData(await readJson<PendingData>(r));}catch{setError("Não foi possível carregar as pendências.");}};
 useEffect(()=>{let active=true;fetch("/api/pending",{cache:"no-store"}).then(r=>{if(!r.ok)throw Error();return readJson<PendingData>(r);}).then(value=>{if(active)setData(value);}).catch(()=>{if(active)setError("Não foi possível carregar as pendências.");});return()=>{active=false;};},[]);
 return <><div className="content-section-head"><div><h3>Pendências reunidas</h3><p>Tarefas, agenda e contas.</p></div><button onClick={()=>void load()}>Recarregar</button></div>
 {error&&<p role="alert">{error}</p>}{!data&&!error&&<p>Carregando pendências…</p>}{data&&<>
 <section className="content-block"><h4>Astra</h4>{data.items.map(i=><div className="content-row" key={i.id}><div><strong>{i.title}</strong><small>{i.type==="task"?"Tarefa":i.type==="reminder"?"Lembrete":"Agenda"} {i.dueAt&&" · "+formatDate(i.dueAt)}</small></div></div>)}{!data.items.length&&<p>Nenhuma tarefa ou lembrete aberto.</p>}</section>
 <section className="content-block"><h4>Contas a pagar</h4>{data.bills.map(b=><div className="content-row" key={b.id}><div><strong>{b.title}</strong><small>Vencimento · {formatDate(b.date)}</small></div></div>)}{!data.bills.length&&<p>Nenhuma conta pendente.</p>}</section></>}</>;
}
function IntegrationsSection() {
  return <div className="content-block"><h3>Integrações</h3>
    <div className="content-row"><div><strong>ChatGPT e OpenAI API</strong><small>Planejamento da integração oficial</small></div></div>
    <p>A proposta é acompanhar uso e custos de uma organização da API com autorização administrativa. A assinatura do ChatGPT tem cobrança separada. A exportação do histórico do ChatGPT é manual.</p>
    <p>Nenhuma chave foi configurada e nenhuma chamada paga foi ativada nesta etapa.</p>
    <div className="content-links"><a href="https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/costs" target="_blank" rel="noopener noreferrer">API de custos ↗</a>
      <a href="https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/completions" target="_blank" rel="noopener noreferrer">API de uso ↗</a>
      <a href="https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform" target="_blank" rel="noopener noreferrer">Cobrança oficial ↗</a>
      <a href="https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data" target="_blank" rel="noopener noreferrer">Exportação de dados ↗</a></div>
    <p className="content-muted">A integração com e-mail permanece adiada.</p>
  </div>;
}
export default function ContentDashboard() {
  const [tab, setTab] = useState<"news" | "pending" | "integrations">("news");
  return <div className="content-page"><div><span className="eyebrow">INFORMAÇÃO PESSOAL</span><h2>Conteúdo e integrações</h2></div>
    <div className="content-tabs" role="tablist" aria-label="Conteúdo e integrações">
      {([["news", "Notícias"], ["pending", "Pendências"], ["integrations", "Integrações"]] as const).map(([id, label]) =>
        <button role="tab" aria-selected={tab === id} className={tab === id ? "active" : ""} key={id} onClick={() => setTab(id)}>{label}</button>)}
    </div>
    {tab === "news" ? <NewsSection/> : tab === "pending" ? <PendingSection/> : <IntegrationsSection/>}
  </div>;
}
