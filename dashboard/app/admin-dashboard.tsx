/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect */
"use client";

import { readJson } from "../lib/client-json";
import { requestAssistant } from "../lib/assistant-client";
import { featureByPage, featureVisibility, optionalFeatures, type FeatureId, type FeatureVisibility } from "../lib/feature-visibility";

import { useEffect, useState } from "react";
import FinanceDashboard, { FinanceReminderRuntime } from "./finance-dashboard";
import AssistantChat from "./assistant-chat";
import ContentDashboard from "./content-dashboard";
import NotesDashboard, { NoteReminderRuntime } from "./notes-dashboard";
import TodayDashboard from "./today-dashboard";
import DashboardCommand from "./dashboard-command";
import { DashboardIcon, pageIcon } from "./dashboard-icons";
import { usePanelFocus } from "./panel-focus";
import PersonalPreferencesSettings from "./personal-preferences-settings";
import LocalAiSettings from "./local-ai-settings";
import MobileConnectionSettings from "./mobile-connection-settings";
import ProfileDashboard from "./profile-dashboard";
import WellnessDashboard from "./wellness-dashboard";
import LearningSettings from "./learning-settings";
import { personalPreferences, type PersonalPreferences } from "../lib/personal-preferences";
import { NotificationBell, NotificationCenter, useNotifications } from "./notification-center";
import "./admin-dashboard.css";
import "./operations.css";
import "./power-controls.css";
import "./dashboard-refresh.css";
import "./system-theme.css";

type Provider={id:string;name:string;model:string;priority:number;enabled:boolean;available:boolean;latencyMs:number|null;requestCount:number;failureCount:number;lastUsedAt:string|null;lastError:string|null};
type Conversation={id:string;name:string;kind:string;channel?:string;lastMessage:string;lastMessageAt:string|null;messageCount:number;aiReplyCount:number;lastProvider:string|null};
type Item={id:string;type:string;title:string;content:string;status:string;category:string;dueAt:string|null;updatedAt:string;pinned?:boolean};
type AppUser={id:string;name:string;email?:string|null;role:"owner"|"member";permissions:string[];status:"active"|"disabled";createdAt:string;updatedAt:string};
type PermissionDefinition={id:string;label:string;description:string};
type AdminData={personalPreferences?:PersonalPreferences;learnedTaskCategory?:PersonalPreferences["preferredCategory"];metrics:any;bridge:{connected:boolean;configured:boolean;error?:string};whatsapp:any;providers:Provider[];conversations:Conversation[];logs:any[];items:Item[];automations:any[];activities:any[];featureVisibility?:FeatureVisibility;assistantMessages?:any[];mobileDevices?:any[];appUsers?:AppUser[];permissionCatalog?:PermissionDefinition[];user?:{displayName:string;email:string}|null};
const empty:AdminData={metrics:{},bridge:{connected:false,configured:false},whatsapp:null,providers:[],conversations:[],logs:[],items:[],automations:[],activities:[],assistantMessages:[]};
const mainMenu = [["Hoje", "⌂"], ["Assistente", "✦"], ["Notas", "▤"], ["Alarmes", "◷"], ["Financeiro", "R$"], ["Conteúdo", "◇"], ["Meu perfil", "♙"], ["Bem-estar", "♡"]];
const systemMenu=[["Status","▦"],["IA","◇"],["Memória","◎"],["Relatórios","▥"],["Logs","≡"],["Usuários","♙"],["Configurações","⚙"]];
const fmt=(value?:string|null)=>value?new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short"}).format(new Date(value)):"—";
const logDate=(value?:string|null)=>value?new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date(value)):"Data indisponível";
const logTime=(value?:string|null)=>value?new Intl.DateTimeFormat("pt-BR",{hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false}).format(new Date(value)):"—";

export default function AdminDashboard({ mobile = false }: { mobile?: boolean }){
 const [mobileMenu, setMobileMenu] = useState(false);
 const [localVoiceAvailable,setLocalVoiceAvailable]=useState(false);
 useEffect(()=>{let active=true;const check=()=>{fetch("/api/local-ai-settings",{cache:"no-store"}).then(async r=>{const v=await r.json() as {providers?:Array<{id:string;enabled:boolean;configured:boolean}>};if(active)setLocalVoiceAvailable(r.ok&&Array.isArray(v.providers)&&v.providers.some((p:any)=>["gemini","groq"].includes(p.id)&&p.enabled&&p.configured));}).catch(()=>{if(active)setLocalVoiceAvailable(false);});};check();const timer=setInterval(check,15000);return()=>{active=false;clearInterval(timer);};},[]);
 const [active, setActive] = useState("Hoje");
 const [composerOpen, setComposerOpen] = useState(false);

 const [systemOpen, setSystemOpen] = useState(false);
 const[data,setData]=useState<AdminData>(empty);const[loading,setLoading]=useState(true);const[error,setError]=useState("");const[busy,setBusy]=useState("");const[assistant,setAssistant]=useState("");const[assistantReply,setAssistantReply]=useState("");
 const preferences = personalPreferences(data.personalPreferences);
 const focus = usePanelFocus(preferences.focusMinutes);
 const inbox = useNotifications(focus.active, focus.ready);
 const openPage = (page: string) => {
   if (page !== active && !window.dispatchEvent(new Event("personal-ai-before-navigation", { cancelable: true }))) return;
   setActive(page);
 };
 const features = featureVisibility(data.featureVisibility);
 const visibleSystemMenu = systemMenu.filter(([label]) => label === "Configurações" || features[featureByPage[label]]);
 useEffect(() => {
   const feature = featureByPage[active];
   if (!loading && feature && !featureVisibility(data.featureVisibility)[feature]) setActive("Hoje");
 }, [active, data.featureVisibility, loading]);
 const updateFeature = async (id: FeatureId, enabled: boolean) => {
   try { await admin({ action: "featureVisibility", features: { ...features, [id]: enabled } }); } catch { /* admin displays the error */ }
 };
 const load=async()=>{try{const response=await fetch("/api/admin",{cache:"no-store"});const result=await readJson<AdminData & {error?: string}>(response);if(!response.ok)throw new Error(result.error||"Falha ao carregar");setData(result);setError("");}catch(e){setError(e instanceof Error?e.message:"Falha ao carregar");}finally{setLoading(false);}};
 useEffect(()=>{load();const timer=setInterval(load,10000);window.addEventListener("astra-synced",load);return()=>{clearInterval(timer);window.removeEventListener("astra-synced",load);};},[]);
 const admin=async(body:Record<string,unknown>)=>{setBusy(String(body.action||"action"));try{const response=await fetch("/api/admin",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});const result=await readJson(response);if(!response.ok)throw new Error(result.error||"Ação não concluída");await load();return result;}catch(e){setError(e instanceof Error?e.message:"Ação não concluída");throw e;}finally{setBusy("");}};
 const personal=async(body:Record<string,unknown>)=>{const response=await fetch("/api/personal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});if(!response.ok){const result=await readJson(response);throw new Error(result.error||"Ação não concluída");}await load();};
 const ask=async()=>{const message=assistant.trim();if(!message)return;setBusy("assistant");try{const response=await requestAssistant({message});const result=await readJson(response);if(!response.ok)throw new Error(result.error||"O assistente não respondeu");setAssistantReply(result.reply || "");setAssistant("");await load();}catch(e){setError(e instanceof Error?e.message:"Falha no assistente");}finally{setBusy("");}};
 const content=({"Bem-estar":<WellnessDashboard/>,"Meu perfil":<ProfileDashboard preferences={data.personalPreferences} savePreferences={async preferences => { await admin({action:"personalPreferences", preferences}); }} go={openPage}/>,Conteúdo:<ContentDashboard/>,Notas:<NotesDashboard refresh={load}/>,Financeiro:<FinanceDashboard refresh={load}/>,Hoje:<TodayDashboard preferences={{...preferences, preferredCategory: data.learnedTaskCategory || preferences.preferredCategory}} items={data.items} schedules={data.automations} name={data.user?.displayName||"Usuário"} connected={true} personal={personal} go={setActive} composerOpen={composerOpen} setComposerOpen={setComposerOpen} focus={focus}/>,Status:<Overview data={data} assistant={assistant} setAssistant={setAssistant} ask={ask} reply={assistantReply} personal={personal} go={setActive}/>,Assistente:<Page title="Assistente" subtitle="Converse por texto ou voz com o Astra."><AssistantChat values={data.assistantMessages||[]} refresh={load} bridgeAvailable={localVoiceAvailable}/></Page>,IA:<AI/>,Memória:<Memory data={data} admin={admin}/>,Alarmes:<Automations values={data.automations} personal={personal}/>,Relatórios:<Reports data={data}/>,Logs:<Logs values={[...(data.logs||[]),...(data.activities||[])]}/>,Usuários:<Users data={data} admin={admin}/>,Configurações:<Settings data={data} admin={admin} features={features} updateFeature={updateFeature} saving={busy==="featureVisibility"}/>} as Record<string,React.ReactNode>);
 content["Notificações"] = <NotificationCenter inbox={inbox} go={openPage}/>;
 const openNotifications = () => { inbox.setPage(0); openPage("Notificações"); };
 const renderNavButton = ([label, icon]: string[]) => (
   <button key={label} aria-label={label} title={label} aria-current={active === label ? "page" : undefined} className={active === label ? "active" : ""} onClick={() => { if (label !== active && !window.dispatchEvent(new Event("personal-ai-before-navigation", { cancelable: true }))) return; setActive(label);  setMobileMenu(false); if (mainMenu.some(([page]) => page === label)) setSystemOpen(false); }}>
     <i aria-hidden="true">{pageIcon[label] ? <DashboardIcon name={pageIcon[label]}/> : icon}</i><span>{label}</span>
   </button>
 );
 return <main className={"admin-shell" + (mobile ? " astra-mobile" : "") + (mobileMenu ? " menu-open" : "")}>{mobile && <><button className="astra-mobile-menu-toggle" aria-label="Abrir menu" aria-expanded={mobileMenu} onClick={() => setMobileMenu(v => !v)}>☰</button>{mobileMenu && <button className="astra-mobile-backdrop" aria-label="Fechar menu" onClick={() => setMobileMenu(false)} />}</>}<aside className="admin-sidebar">
    <div className="identity"><div className="mark" aria-hidden="true"/><div><strong>Astra</strong></div></div>
   <nav className="daily-nav" aria-label="Navegação principal">
     {mainMenu.map(renderNavButton)}
      <button type="button" aria-label="Sistema" title="Sistema" className={visibleSystemMenu.some(([label]) => label === active) ? "active" : ""} aria-expanded={systemOpen} aria-controls="system-navigation" onClick={() => setSystemOpen(open => !open)}><i aria-hidden="true"><DashboardIcon name="settings"/></i><span>Sistema</span></button>
   </nav>
   <nav className="system-nav" id="system-navigation" aria-label="Sistema" hidden={!systemOpen}>{visibleSystemMenu.map(renderNavButton)}</nav>
 <div className="dashboard-profile"><span className="dashboard-avatar">{(data.user?.displayName||"Usuário").split(" ").filter(Boolean).slice(0,2).map(part=>part[0]).join("").toUpperCase()}</span><strong>{data.user?.displayName||"Usuário"}</strong><i title="Painel disponível"/></div>
  </aside><section className="admin-workspace"><header className="dashboard-topbar"><div className="dashboard-page-label">{active!=="Hoje"&&active}</div><DashboardCommand refresh={load}/><div className="dashboard-topbar-actions"><NotificationBell unread={inbox.unread} open={openNotifications}/></div></header><div className="admin-content">{error&&<div className="app-error">{error}<button onClick={()=>setError("")}>×</button></div>}{mobile ? <div className="mobile-page" key={active}>{loading?<Loading/>:content[active]}</div> : loading?<Loading/>:content[active]}</div></section><AlarmRuntime refresh={load}/>{focus.ready&&!focus.active&&<><FinanceReminderRuntime refresh={load}/><NoteReminderRuntime refresh={load}/></>}</main>;
}

function Overview({data,assistant,setAssistant,ask,reply,personal,go}:{data:AdminData;assistant:string;setAssistant:(v:string)=>void;ask:()=>void;reply:string;personal:(b:any)=>void;go:(v:string)=>void}){
 const tasks=data.items.filter(i=>i.type==="task"&&i.status!=="done");
 const upcoming=data.items.filter(i=>["event","reminder"].includes(i.type)&&i.dueAt).sort((a,b)=>Date.parse(a.dueAt!)-Date.parse(b.dueAt!));
 return <Page title="Visão geral" subtitle="Sua central pessoal Astra."><div className="metric-grid">
 <Metric title="Tarefas abertas" value={String(tasks.length)} detail="no Astra"/>
 <Metric title="Lembretes e eventos" value={String(upcoming.length)} detail="agendados"/>
 <Metric title="Automações" value={String(data.automations.filter(a=>a.enabled).length)} detail="ativas"/></div>
 <div className="assistant-command"><span>✦</span><input value={assistant} onChange={e=>setAssistant(e.target.value)} onKeyDown={e=>e.key==="Enter"&&ask()} placeholder="Peça ao Astra para criar tarefas, notas ou lembretes..."/><button onClick={ask}>Enviar</button></div>
 {reply&&<div className="assistant-result"><strong>Astra</strong><p>{reply}</p></div>}
 <div className="two-columns"><Panel title="Foco atual" action="Configurações" onAction={()=>go("Configurações")}><QuickTask personal={personal}/>{tasks.slice(0,5).map(task=><button className="focus-row" key={task.id} onClick={()=>personal({action:"toggle",id:task.id})}><i/><span>{task.title}</span></button>)}{!tasks.length&&<Empty text="Nenhuma tarefa aberta."/>}</Panel>
 <Panel title="Próximos momentos">{upcoming.slice(0,5).map(item=><div className="moment" key={item.id}><time>{fmt(item.dueAt)}</time><span>{item.title}</span></div>)}{!upcoming.length&&<Empty text="Nenhum compromisso agendado."/>}</Panel></div></Page>;
}
function AlarmRuntime({refresh}:{refresh:()=>Promise<void>}){const[alarm,setAlarm]=useState<any|null>(null);
 useEffect(()=>{let mounted=true;const check=async()=>{try{const response=await fetch("/api/personal?dueAlarms=1",{cache:"no-store"});const result=await readJson(response);if(mounted&&response.ok&&result.alarm)setAlarm((current:any)=>current||result.alarm);}catch{void 0;}};check();const timer=setInterval(check,5000);return()=>{mounted=false;clearInterval(timer);};},[]);
 useEffect(()=>{if(!alarm)return;let stopped=false;const speak=()=>{if(stopped||!("speechSynthesis"in window))return;window.speechSynthesis.cancel();const voice=new SpeechSynthesisUtterance(alarm.description||alarm.title);voice.lang="pt-BR";voice.rate=.92;window.speechSynthesis.speak(voice);};const chime=()=>{try{const AudioContextClass=window.AudioContext||(window as any).webkitAudioContext;if(!AudioContextClass)return;const context:AudioContext=new AudioContextClass();void context.resume();[0,.28,.56].forEach((delay,index)=>{const oscillator=context.createOscillator(),gain=context.createGain(),start=context.currentTime+delay;oscillator.frequency.value=index===1?740:880;gain.gain.setValueAtTime(.0001,start);gain.gain.exponentialRampToValueAtTime(.22,start+.03);gain.gain.exponentialRampToValueAtTime(.0001,start+.22);oscillator.connect(gain).connect(context.destination);oscillator.start(start);oscillator.stop(start+.24);});setTimeout(()=>void context.close(),1200);}catch{void 0;}};speak();chime();if("Notification"in window&&Notification.permission==="granted")new Notification(alarm.title,{body:alarm.description||"Está na hora.",tag:`alarm-${alarm.id}`,requireInteraction:true});const timer=setInterval(()=>{speak();chime();},9000);return()=>{stopped=true;clearInterval(timer);window.speechSynthesis?.cancel();};},[alarm]);
 const act=async(action:string,minutes?:number)=>{if(!alarm)return;await fetch("/api/personal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,id:alarm.id,minutes})});setAlarm(null);window.speechSynthesis?.cancel();await refresh();};
 if(!alarm)return null;return <div className="alarm-backdrop" role="alertdialog" aria-modal="true" aria-label="Alarme tocando"><section className="alarm-ringing"><div className="alarm-pulse">◷</div><span>ALARME</span><h2>{alarm.title}</h2><p>{alarm.description}</p><time>{new Intl.DateTimeFormat("pt-BR",{hour:"2-digit",minute:"2-digit"}).format(new Date())}</time><div><button onClick={()=>act("snoozeAlarm",5)}>Adiar 5 min</button><button className="dismiss" onClick={()=>act("dismissAlarm")}>Desligar</button></div></section></div>;}
function AI(){
 const [local,setLocal]=useState<boolean|null>(null);
 useEffect(()=>{let active=true;fetch("/api/local-ai-settings",{cache:"no-store"}).then(async response=>{
   const result=await readJson<{providers?:unknown[]}>(response);
   if(active)setLocal(response.ok&&Array.isArray(result.providers));
 }).catch(()=>{if(active)setLocal(false);});return()=>{active=false;};},[]);
 if(local===null)return <Page title="IA" subtitle="Configuração dos provedores."><p role="status">Carregando provedores locais.</p></Page>;
 if(local)return <Page title="IA" subtitle="Configuração e diagnóstico dos provedores locais."><LocalAiSettings showOrder/></Page>;
 return <Page title="IA" subtitle="Abra a Astra no computador para configurar os provedores."><p>O serviço local de IA está indisponível.</p></Page>;
}
function Memory({data}:{data:AdminData;admin:(b:any)=>Promise<any>}){
 const notes=data.items.filter(i=>i.type==="note");
 return <Page title="Memória" subtitle="Notas pessoais salvas na Astra."><Panel title="Notas pessoais">{notes.map(n=><div className="memory-row" key={n.id}><strong>{n.title}</strong><span>{n.content}</span></div>)}{!notes.length&&<Empty text="Nenhuma nota pessoal salva."/>}</Panel></Page>;
}
function Automations({values,personal}:{values:any[];personal:(b:any)=>void}){
 const [title,setTitle]=useState("Despertador"),[message,setMessage]=useState("Está na hora de acordar"),[type,setType]=useState("daily"),[runAt,setRunAt]=useState(""),[dailyTime,setDailyTime]=useState("06:30");
 const create=async()=>{if(!title.trim()||!message.trim())return;if("Notification" in window&&Notification.permission==="default")void Notification.requestPermission();
 await personal({action:"automation",kind:"alarm",title,description:message,scheduleType:type,runAt:runAt?new Date(runAt).toISOString():"",dailyTime});};
 return <Page title="Programar alarme" subtitle="Defina o horário e a mensagem do alarme."><div className="automation-builder alarm-builder">
 <input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Nome do alarme"/><input value={message} onChange={e=>setMessage(e.target.value)} placeholder="Mensagem do alarme"/>
 <select value={type} onChange={e=>setType(e.target.value)}><option value="once">Uma vez</option><option value="daily">Todos os dias</option></select>
 {type==="once"?<input type="datetime-local" value={runAt} onChange={e=>setRunAt(e.target.value)}/>:<input type="time" value={dailyTime} onChange={e=>setDailyTime(e.target.value)}/>}
 <button onClick={()=>void create()}>Criar alarme</button></div><div className="automation-grid">{values.map(value=><article key={value.id}><div className="automation-icon">◷</div><div><strong>{value.title}</strong><p>{value.description}</p><small>{value.schedule.startsWith("daily:")?`Todos os dias às ${value.schedule.replace("daily:","")}`:`Próxima execução: ${fmt(value.nextRunAt)}`}</small></div><div className="automation-actions"><button className={`switch ${value.enabled?"on":""}`} onClick={()=>personal({action:"toggleAutomation",id:value.id})}><i/></button><button onClick={()=>confirm("Remover esta automação?")&&personal({action:"deleteAutomation",id:value.id})}>×</button></div></article>)}{!values.length&&<Empty text="Nenhum alarme configurado."/>}</div></Page>;
}
function Reports({data}:{data:AdminData}){const total=Number(data.metrics.aiRequests||0),failures=Number(data.metrics.aiFailures||0);const privateCount=data.conversations.filter(value=>value.kind==="private").length,groupCount=data.conversations.filter(value=>value.kind==="group").length;const average=data.providers.filter(value=>value.latencyMs!=null).reduce((sum,value)=>sum+Number(value.latencyMs),0)/Math.max(1,data.providers.filter(value=>value.latencyMs!=null).length);return <Page title="Relatórios" subtitle="Resumo operacional com dados registrados pelo sistema."><div className="metric-grid"><Metric title="Mensagens processadas" value={String(data.metrics.messages||0)} detail="total registrado"/><Metric title="Conversas" value={String(data.metrics.conversations||0)} detail={`${privateCount} privadas · ${groupCount} grupos`}/><Metric title="Taxa de sucesso" value={total?`${Math.round((total-failures)/total*100)}%`:"—"} detail={`${total} chamadas de IA`}/><Metric title="Latência média" value={average?`${Math.round(average)}ms`:"—"} detail={`${failures} falhas registradas`}/></div><Panel title="Uso por provider">{data.providers.map(provider=><div className="report-row" key={provider.id}><strong>{provider.name}</strong><div><i style={{width:`${total?Math.max(3,provider.requestCount/total*100):3}%`}}/></div><span>{provider.requestCount||0} requisições · {provider.failureCount||0} falhas</span></div>)}</Panel></Page>}
function Logs({values}:{values:any[]}){const[query,setQuery]=useState("");const[source,setSource]=useState("all");const filtered=values.filter(entry=>{const current=entry.source||entry.kind||"system";const text=`${entry.message||entry.title||""} ${entry.detail||""}`.toLowerCase();return(source==="all"||current===source)&&text.includes(query.toLowerCase());});const exportLogs=()=>{const blob=new Blob([JSON.stringify(filtered,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=`personal-ai-logs-${new Date().toISOString().slice(0,10)}.json`;link.click();URL.revokeObjectURL(url);};return <Page title="Logs" subtitle="Assistente, AI Private, providers, comandos e sistema em um histórico pesquisável."><div className="log-toolbar"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Pesquisar nos logs…"/><select value={source} onChange={e=>setSource(e.target.value)}><option value="all">Todas as origens</option><option value="assistant">Assistente</option><option value="personal">AI Private</option><option value="system">Sistema</option><option value="command">Comandos</option><option value="security">Segurança</option></select><button onClick={exportLogs}>Exportar JSON</button></div><div className="log-list"><div className="log-list-heading"><span>Origem</span><span>Evento</span><span>Data e horário</span></div>{filtered.slice(0,200).map((entry,index)=>{const current=entry.source||entry.kind||"system";const timestamp=entry.createdAt||entry.at||entry.timestamp||entry.time;return <article className={`source-${current}`} key={entry.id||index}><i/><strong>{sourceName(current)}</strong><p>{entry.message||entry.title}{entry.detail?` · ${entry.detail}`:""}</p><time dateTime={timestamp?new Date(timestamp).toISOString():undefined}><span>{logDate(timestamp)}</span><b>{logTime(timestamp)}</b></time></article>})}{!filtered.length&&<Empty text="Nenhum log corresponde aos filtros."/>}</div></Page>}
function Users({data,admin}:{data:AdminData;admin:(b:any)=>Promise<any>}){
 const[name,setName]=useState("");const[invite,setInvite]=useState<{code:string;expiresAt:string;userName:string}|null>(null);const[drafts,setDrafts]=useState<Record<string,string[]>>({});
 const users=data.appUsers||[];const catalog=data.permissionCatalog||[];const defaultPermissions=["assistant.chat","tasks.manage","automations.manage"];
 const permissions=(user:AppUser)=>drafts[user.id]||user.permissions;
 const create=async()=>{if(!name.trim())return;await admin({action:"userCreate",name,permissions:defaultPermissions});setName("");};
 const toggle=(user:AppUser,id:string)=>setDrafts(current=>{const values=new Set(permissions(user));if(values.has(id))values.delete(id);else values.add(id);return{...current,[user.id]:[...values]};});
 const save=async(user:AppUser,status=user.status)=>{await admin({action:"userUpdate",id:user.id,name:user.name,permissions:permissions(user),status});setDrafts(current=>{const next={...current};delete next[user.id];return next;});};
 const pair=async(user:AppUser)=>{const result=await admin({action:"mobilePair",userId:user.id,name:`Android de ${user.name}`});setInvite({code:result.code||"",expiresAt:result.expiresAt||"",userName:result.userName||user.name});};
 return <Page title="Usuários" subtitle="Convites individuais, permissões por recurso e aparelhos revogáveis.">
  <div className="owner-card"><div className="owner-avatar">A</div><div><span>PROPRIETÁRIO</span><h3>{data.user?.displayName||"Proprietário"}</h3><p>{data.user?.email||"Conta autorizada pelo acesso privado"}</p></div><Status label="Acesso total" ok/></div>
  <section className="user-create"><div><strong>Adicionar pessoa para testes</strong><span>Ela começa somente com chat, tarefas e alarmes próprios.</span></div><input value={name} onChange={event=>setName(event.target.value)} onKeyDown={event=>event.key==="Enter"&&create()} placeholder="Nome da pessoa"/><button onClick={create}>Criar usuário</button></section>
  {invite&&<div className="pairing-code user-invite"><span>Convite para {invite.userName}</span><strong>{invite.code}</strong><span>válido até {fmt(invite.expiresAt)} · uso único</span></div>}
  <div className="user-grid">{users.filter(user=>user.role!=="owner").map(user=><article className="user-access-card" key={user.id}><header><div><span>USUÁRIO</span><h3>{user.name}</h3><small>Criado em {fmt(user.createdAt)}</small></div><Status label={user.status==="active"?"Ativo":"Bloqueado"} ok={user.status==="active"}/></header><div className="permission-grid">{catalog.map(item=><button className={permissions(user).includes(item.id)?"enabled":""} key={item.id} onClick={()=>toggle(user,item.id)}><i><b/></i><span><strong>{item.label}</strong><small>{item.description}</small></span></button>)}</div><footer><button onClick={()=>save(user)}>Salvar permissões</button><button onClick={()=>pair(user)} disabled={user.status!=="active"}>Gerar convite</button><button className="danger-button" onClick={()=>save(user,user.status==="active"?"disabled":"active")}>{user.status==="active"?"Bloquear usuário":"Reativar usuário"}</button></footer></article>)}{!users.some(user=>user.role!=="owner")&&<Empty text="Nenhum usuário de teste criado."/>}</div>
  <section className="device-panel"><header><div><h3>Aparelhos autorizados</h3><p>Cada aparelho está vinculado a uma pessoa e pode ser revogado individualmente.</p></div></header>{(data.mobileDevices||[]).map(device=>{const linked=users.find(user=>user.id===device.userId);return <article key={device.id}><div><strong>{device.name}</strong><span>{linked?.name||"Proprietário"} · último acesso {fmt(device.lastSeenAt)}</span></div><Status label={device.revokedAt?"Revogado":"Autorizado"} ok={!device.revokedAt}/>{!device.revokedAt&&<button onClick={()=>confirm("Revogar este aparelho?")&&admin({action:"mobileRevoke",id:device.id})}>Revogar</button>}</article>})}{!data.mobileDevices?.length&&<Empty text="Nenhum celular pareado ainda."/>}</section>
  <div className="safe-note">Permissões são verificadas pela API em todas as solicitações. Esconder uma opção na tela não é usado como proteção.</div>
 </Page>;
}
function FeatureSettings({features, updateFeature, saving}: {
  features: FeatureVisibility;
  updateFeature: (id: FeatureId, enabled: boolean) => Promise<void>;
  saving: boolean;
}) {
  return <section className="feature-settings">
    <header><h3>Funcionalidades</h3><p>Escolha quais áreas aparecem no menu Sistema. Você pode mudar isso quando quiser.</p></header>
    {optionalFeatures.map(feature => <button key={feature.id} type="button" className="setting-toggle"
      role="switch" aria-checked={features[feature.id]} disabled={saving}
      onClick={() => void updateFeature(feature.id, !features[feature.id])}>
      <div><strong>{feature.label}</strong><span>{feature.description}</span></div>
      <i className={features[feature.id] ? "on" : ""} aria-hidden="true"><b/></i>
    </button>)}
    <p className="feature-settings-note">As áreas ocultas podem ser reativadas aqui.</p>
  </section>;
}

function Settings({data,admin,features,updateFeature,saving}:{data:AdminData;admin:(b:any)=>Promise<any>;features:FeatureVisibility;updateFeature:(id:FeatureId,enabled:boolean)=>Promise<void>;saving:boolean}){
 return <Page title="Configurações" subtitle="Personalize as áreas visíveis do Astra.">
 <MobileConnectionSettings pair={async()=>{const result=await admin({action:"mobilePair",userId:"owner",name:"Astra Android"});return {code:result.code,expiresAt:result.expiresAt};}}/>
 <LocalAiSettings/><LearningSettings/><PersonalPreferencesSettings value={data.personalPreferences} save={async preferences=>{await admin({action:"personalPreferences",preferences});}}/>
 <FeatureSettings features={features} updateFeature={updateFeature} saving={saving}/></Page>;
}
function Page({title,subtitle,children}:{title:string;subtitle:string;children:React.ReactNode}){return <section className="admin-page"><div className="page-title"><h2>{title}</h2><p>{subtitle}</p></div>{children}</section>}
function Panel({title,action,onAction,children}:{title:string;action?:string;onAction?:()=>void;children:React.ReactNode}){return <section className="admin-panel"><header><h3>{title}</h3>{action&&<button onClick={onAction}>{action} →</button>}</header>{children}</section>}
function Metric({title,value,detail}:{title:string;value:string;detail:string}){return <article className="admin-metric"><span>{title}</span><strong>{value}</strong><small>{detail}</small></article>}
function Status({label,ok}:{label:string;ok:boolean}){return <em className={`status ${ok?"ok":"bad"}`}><i/>{label}</em>}
function QuickTask({personal}:{personal:(b:any)=>void}){const[value,setValue]=useState("");return <div className="quick-task"><input value={value} onChange={e=>setValue(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&value.trim()){personal({action:"create",type:"task",title:value});setValue("");}}} placeholder="Adicionar tarefa..."/><button onClick={()=>{if(value.trim()){personal({action:"create",type:"task",title:value});setValue("");}}}>+</button></div>}
function Empty({text}:{text:string}){return <div className="admin-empty"><span>✦</span><p>{text}</p></div>}
function Loading(){return <div className="loading"><i/><span>Carregando dados reais…</span></div>}
function sourceName(source:string){return({assistant:"Assistente",personal:"AI Private",system:"Sistema",gemini:"Gemini",groq:"Groq",openrouter:"OpenRouter",task:"Tarefas",note:"Memória",command:"Comandos",security:"Segurança",automation:"Automações",admin:"Administração"} as Record<string,string>)[source]||source}
