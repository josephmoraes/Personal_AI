import http from "node:http";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { resolve, dirname } from "node:path";
import "dotenv/config";
import { testAIProviders } from "../src/diagnostics/aiDiagnosticsService.js";
import { generateResponse } from "../src/ai/aiService.js";
import { getTelemetrySnapshot, getTelemetrySyncSnapshot, getConversationHistory, recordProviderResult } from "../src/telemetry/telemetryStore.js";
import { createBackup, listBackups, restoreBackup } from "../src/security/backupStore.js";

// Ponte legada descontinuada.
console.error("A ponte legada foi descontinuada. Abra a Astra pelo painel local.");
process.exit(1);

const ROOT = resolve(import.meta.dirname, "..");
const SETTINGS = resolve(ROOT, "data/settings.json");
const MEMORY = resolve(ROOT, "data/memory.json");
const PID_FILE = resolve(ROOT, ".runtime/bot.pid.json");
const LOG_FILE = resolve(ROOT, ".runtime/bot.log");
const CONNECTIONS_FILE = resolve(ROOT, "data/connection-status.json");
const ACCOUNT_COMMAND_FILE = resolve(ROOT, ".runtime/account-command.json");
const AUTOMATION_COMMAND_FILE = resolve(ROOT, ".runtime/automation-commands.json");
const SERVICE_PID_FILE = resolve(ROOT, ".runtime/service.pid.json");
const SERVICE_HEALTH_FILE = resolve(ROOT, ".runtime/service-health.json");
const ENV_FILE = resolve(ROOT, ".env");
const PORT = Number(process.env.DASHBOARD_API_PORT) || 3101;
const TOKEN = process.env.DASHBOARD_TOKEN?.trim();
if (!TOKEN || TOKEN.length < 12) { console.error("Defina DASHBOARD_TOKEN no .env com pelo menos 12 caracteres."); process.exit(1); }

const origins = new Set(["http://localhost:3100", "http://127.0.0.1:3100", "http://localhost:3000", "http://127.0.0.1:3000", "https://personal-ai-joseph.priminho-kalleb.chatgpt.site"]);
const envKeys = new Set(["BOT_MENTION_ID","BOT_OWNER_ID","MEMORY_ENABLED","PRIVATE_MEMORY_ENABLED","PRIVATE_MEMORY_AUTHORIZED_ONLY","REMEMBER_AI_BY_CONVERSATION","AI_TIMEOUT_MS","RATE_LIMIT_MS","PRIVATE_MODE","PRIVATE_OWNER_WAIT_MS","MAX_MEDIA_MB","MAX_AUDIO_SECONDS","ASSISTANT_NAME","RESPONSE_PREFIX","AI_FAILURE_MESSAGE","AI_SWITCH_MESSAGE","PERSONAL_AI_SITE_URL","PERSONAL_AI_SYNC_TOKEN","PERSONAL_AI_SITES_BYPASS_TOKEN","BACKUP_ENCRYPTION_KEY"]);
const accessKeys = {
  groups: "allowedGroups",
  private: "allowedPrivateContacts",
  blocked: "blockedPrivateContacts",
  pending: "pendingPrivateContacts"
};
function readJson(file, fallback = {}) { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return fallback; } }
function writeJson(file, value) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(value, null, 2), "utf8"); }
function parseEnv() { const result = {}; if (!existsSync(ENV_FILE)) return result; for (const line of readFileSync(ENV_FILE, "utf8").split(/\r?\n/)) { const match = line.match(/^([A-Z0-9_]+)=(.*)$/); if (match) result[match[1]] = match[2]; } return result; }
function updateEnv(changes) {
  const lines = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8").split(/\r?\n/) : [];
  const pending = new Map(Object.entries(changes).filter(([key]) => envKeys.has(key)));
  const updated = lines.map(line => { const match = line.match(/^([A-Z0-9_]+)=/); if (!match || !pending.has(match[1])) return line; const value = String(pending.get(match[1])).replace(/[\r\n]/g, " "); pending.delete(match[1]); return `${match[1]}=${value}`; });
  for (const [key, value] of pending) updated.push(`${key}=${String(value).replace(/[\r\n]/g, " ")}`);
  writeFileSync(ENV_FILE, `${updated.join("\n").replace(/\n+$/, "")}\n`, "utf8");
}
function runtime() { const state = readJson(PID_FILE, null); if (!state?.pid) return { running: false }; try { process.kill(state.pid, 0); return { running: true, ...state }; } catch { return { running: false }; } }
function privateContactRows(ids, names = {}) {
  return (Array.isArray(ids) ? ids : []).map(storedId => {
    const name = names[storedId] || null;
    const matchingLid = storedId.endsWith("@lid") ? storedId : Object.keys(names).find(id => id.endsWith("@lid") && name && names[id] === name);
    return { id: matchingLid || storedId, storedId, name };
  });
}
function systemLogs() {
  if (!existsSync(LOG_FILE)) return [];
  return readFileSync(LOG_FILE, "utf8").split(/\r?\n/).filter(Boolean).slice(-40).map((message,index) => ({
    id: index,
    source: /assistente/i.test(message) ? "assistant" : /pessoal|privad/i.test(message) ? "personal" : "system",
    message
  }));
}
function memoryOverview(memory) {
  const groups=[]; const people=new Map();
  for(const [groupId,group] of Object.entries(memory||{})){
    const entries=Object.entries(group?.people||{}); let factCount=0;
    for(const [personId,person] of entries){const sources=[...[...(person?.memories||[])].map((value,index)=>({source:"memories",index,value})),...[...(person?.summary||[])].map((value,index)=>({source:"summary",index,value}))];const facts=sources.map(item=>typeof item.value==="string"?item.value:item.value?.text||item.value?.content||JSON.stringify(item.value)).filter(Boolean).slice(-20);const count=facts.length;factCount+=count;const current=people.get(personId)||{id:personId,name:person?.name||"Nome não informado",factCount:0,facts:[],entries:[]};current.factCount+=count;current.facts=[...current.facts,...facts].slice(-20);current.entries=[...current.entries,...sources.map(item=>({groupId,personId,source:item.source,index:item.index,text:typeof item.value==="string"?item.value:item.value?.text||item.value?.content||JSON.stringify(item.value)}))].slice(-40);people.set(personId,current);}
    groups.push({id:groupId,name:group?.groupName||"Grupo sem nome",peopleCount:entries.length,factCount});
  }
  return {groups,people:[...people.values()].sort((a,b)=>b.factCount-a.factCount)};
}
function snapshot() {
  const settings = readJson(SETTINGS); const memory = readJson(MEMORY); const env = { ...process.env, ...parseEnv() }; const connections = readJson(CONNECTIONS_FILE);
  const effectiveSettings = { ...settings, allowedGroups: Array.isArray(settings.allowedGroups) ? settings.allowedGroups : String(env.ALLOWED_GROUP_IDS || "").split(",").map(value=>value.trim()).filter(Boolean) };
  effectiveSettings.allowedPrivateContactDetails = privateContactRows(settings.allowedPrivateContacts, settings.privateContactNames);
  effectiveSettings.pendingPrivateContactDetails = privateContactRows(settings.pendingPrivateContacts, settings.privateContactNames);
  const telemetry=getTelemetrySnapshot(); const overview=memoryOverview(memory); const order=Array.isArray(settings.providerOrder)?settings.providerOrder:["gemini","groq","openrouter"]; const models={gemini:"gemini-3.6-flash",groq:"qwen/qwen3.6-27b",openrouter:"openrouter/free"}; const names={gemini:"Gemini",groq:"Groq",openrouter:"OpenRouter"};
  const providerDetails=order.map((providerId,index)=>{const metric=telemetry.providers.find(value=>value.id===providerId)||{};return{id:providerId,name:names[providerId],model:models[providerId],priority:index+1,enabled:true,available:Boolean(env[`${providerId.toUpperCase()}_API_KEY`]),latencyMs:metric.latencyMs??null,requestCount:metric.requestCount??0,failureCount:metric.failureCount??0,lastUsedAt:metric.lastUsedAt??null,lastError:metric.lastError??null};});
  return { config: { mentionId:env.BOT_MENTION_ID??"", ownerId:env.BOT_OWNER_ID??"", memoryEnabled:env.MEMORY_ENABLED!=="false", privateMemoryEnabled:env.PRIVATE_MEMORY_ENABLED==="true", privateMemoryAuthorizedOnly:env.PRIVATE_MEMORY_AUTHORIZED_ONLY==="true", rememberAiByConversation:env.REMEMBER_AI_BY_CONVERSATION!=="false", timeoutMs:Number(env.AI_TIMEOUT_MS)||30000, rateLimitMs:Number(env.RATE_LIMIT_MS)||3000, privateMode:env.PRIVATE_MODE??"authorized", privateOwnerWaitMs:Number(env.PRIVATE_OWNER_WAIT_MS)||60000, maxMediaMb:Number(env.MAX_MEDIA_MB)||18, maxAudioSeconds:Number(env.MAX_AUDIO_SECONDS)||30, assistantName:env.ASSISTANT_NAME||"Assistente do Joseph", responsePrefix:env.RESPONSE_PREFIX||"Assistente do Joseph respondendo:", failureMessage:env.AI_FAILURE_MESSAGE||"Desculpe, não consegui responder agora. Tente novamente em alguns instantes.", switchMessage:env.AI_SWITCH_MESSAGE||"A inteligência atual não respondeu. Vou tentar outra opção…" }, providers:{ gemini:Boolean(env.GEMINI_API_KEY), groq:Boolean(env.GROQ_API_KEY), openrouter:Boolean(env.OPENROUTER_API_KEY) }, providerDetails, settings:effectiveSettings, runtime:runtime(), service:serviceStatus(), connections, memory:{ factCount:overview.groups.reduce((sum,group)=>sum+group.factCount,0), conversations:Object.keys(memory??{}).length, ...overview }, backups:{configured:Boolean(env.BACKUP_ENCRYPTION_KEY),items:listBackups()}, telemetry, logs:systemLogs() };
}
function syncSnapshot() { return { ...snapshot(), telemetry: getTelemetrySyncSnapshot() }; }
function runtimeProcess(pid){try{process.kill(pid,0);return true;}catch{return false;}}
function serviceStatus(){const startup=resolve(process.env.APPDATA||"", "Microsoft/Windows/Start Menu/Programs/Startup");const installed=["Personal AI Service.vbs","Personal AI Service.lnk"].some(file=>existsSync(resolve(startup,file)));const state=readJson(SERVICE_PID_FILE,null);return{installed,running:Boolean(state?.pid&&runtimeProcess(state.pid)),startedAt:state?.startedAt||null,health:readJson(SERVICE_HEALTH_FILE,null)};}
function editMemory(payload){const memory=readJson(MEMORY);const group=memory[payload.groupId],person=group?.people?.[payload.personId];if(!person||!["memories","summary"].includes(payload.source)||!Array.isArray(person[payload.source]))throw new Error("Memória não encontrada");const index=Number(payload.index);if(!Number.isInteger(index)||index<0||index>=person[payload.source].length)throw new Error("Fato não encontrado");if(payload.action==="deleteFact")person[payload.source].splice(index,1);else if(payload.action==="editFact"){const text=String(payload.text||"").trim();if(!text)throw new Error("O fato não pode ficar vazio");person[payload.source][index]=text.slice(0,500);}else throw new Error("Ação de memória inválida");writeJson(MEMORY,memory);return{ok:true};}
function authorized(req) { return req.headers.authorization === `Bearer ${TOKEN}`; }
function reply(res, status, data, origin) { res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"Authorization, Content-Type","Access-Control-Allow-Methods":"GET, PUT, POST, OPTIONS","Vary":"Origin"}); res.end(JSON.stringify(data)); }
async function body(req) { const chunks=[]; let size=0; for await(const chunk of req){size+=chunk.length;if(size>2000000)throw new Error("Dados muito grandes");chunks.push(chunk);} return JSON.parse(Buffer.concat(chunks).toString("utf8")||"{}"); }
function botAction(action) { return new Promise((ok, fail) => { const child=spawn(process.execPath,[resolve(ROOT,"scripts/bot-control.js"),action],{cwd:ROOT,windowsHide:true,env:{...process.env,...parseEnv()}});let output="";child.stdout.on("data",d=>output+=d);child.stderr.on("data",d=>output+=d);child.on("close",code=>code===0?ok(output.trim()):fail(new Error(output.trim()||"Falha no controle do bot"))); }); }
async function restartBot() { try { await botAction("stop"); } catch {} return botAction("start"); }

const remoteSite = process.env.PERSONAL_AI_SITE_URL?.replace(/\/$/, "");
const syncToken = process.env.PERSONAL_AI_SYNC_TOKEN?.trim();
const sitesBypassToken = process.env.PERSONAL_AI_SITES_BYPASS_TOKEN?.trim();
let syncInFlight = false;
const commandRoutes = {
  whatsapp: ["/api/connection", "POST"], bot: ["/api/bot", "POST"], providerTest: ["/api/providers/test", "POST"],
  providerPriority: ["/api/providers/priority", "POST"], access: ["/api/access", "POST"], settings: ["/api/dashboard", "PUT"], automation: ["/api/automations/run", "POST"], memory: ["/api/memory", "POST"], backup: ["/api/backups", "POST"], assistantChat: ["/api/assistant/chat", "POST"], assistantVoice: ["/api/assistant/voice", "POST"], systemShutdown: ["/api/system", "POST"],
};
async function localCommand(command) {
  const parsed = typeof command.payload === "string" ? JSON.parse(command.payload) : command.payload;
  const [path, method] = commandRoutes[parsed?.action] || [];
  if (!path) throw new Error("Comando remoto inválido");
  const response = await fetch(`http://127.0.0.1:${PORT}${path}`, { method, headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(parsed.payload || {}) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Falha no comando local");
  return result;
}
async function syncRemote() {
  if (!remoteSite || !syncToken || !sitesBypassToken || syncInFlight) return;
  syncInFlight = true;
  const headers = { Authorization: `Bearer ${syncToken}`, "OAI-Sites-Authorization": `Bearer ${sitesBypassToken}`, "Content-Type": "application/json" };
  try {
    const commandResponse = await fetch(`${remoteSite}/api/bridge`, { headers });
    if (!commandResponse.ok) throw new Error(`Fila remota indisponível (${commandResponse.status})`);
    const { commands = [] } = await commandResponse.json();
    const results = [];
    for (const command of commands) {
      try { results.push({ id: command.id, ok: true, result: await localCommand(command) }); }
      catch (error) { results.push({ id: command.id, ok: false, error: error instanceof Error ? error.message : "Falha no comando" }); }
    }
    const response = await fetch(`${remoteSite}/api/bridge`, { method: "POST", headers, body: JSON.stringify({ snapshot: syncSnapshot(), results }) });
    if (!response.ok) throw new Error(`Sincronização recusada (${response.status})`);
  } catch (error) {
    console.error(`[Personal AI] ${error instanceof Error ? error.message : "Falha na sincronização"}`);
  } finally { syncInFlight = false; }
}

http.createServer(async(req,res)=>{
  const origin=origins.has(req.headers.origin)?req.headers.origin:"http://localhost:3100";
  if(req.method==="OPTIONS")return reply(res,204,{},origin);
  if(!authorized(req))return reply(res,401,{error:"Senha do painel inválida"},origin);
  try{
    if(req.method==="GET"&&req.url==="/api/dashboard")return reply(res,200,snapshot(),origin);
    if(req.method==="GET"&&req.url.startsWith("/api/conversations")){const url=new URL(req.url,"http://127.0.0.1");const conversationId=url.searchParams.get("conversationId");return reply(res,200,{messages:conversationId?getConversationHistory(conversationId):[]},origin);}
    if(req.method==="GET"&&req.url==="/api/backups")return reply(res,200,{configured:Boolean(parseEnv().BACKUP_ENCRYPTION_KEY),items:listBackups()},origin);
    if(req.method==="PUT"&&req.url==="/api/dashboard"){const payload=await body(req);const current=readJson(SETTINGS);if(payload.settings&&typeof payload.settings==="object")writeJson(SETTINGS,{...current,...payload.settings});if(payload.config&&typeof payload.config==="object")updateEnv(payload.config);return reply(res,200,{ok:true,restartRequired:Boolean(payload.config)},origin);}
    if(req.method==="POST"&&req.url==="/api/access"){
      const {resource,action,id}=await body(req); const key=accessKeys[resource]; const value=String(id||"").trim();
      if(!key||!["add","remove","authorize","block"].includes(action))throw new Error("Ação de acesso inválida");
      if(!value)throw new Error("Informe um identificador");
      if(resource==="groups"&&!value.endsWith("@g.us"))throw new Error("O grupo deve terminar com @g.us");
      if(resource!=="groups"&&!value.endsWith("@lid")&&!value.endsWith("@s.whatsapp.net"))throw new Error("O contato deve terminar com @lid ou @s.whatsapp.net");
      const settings=readJson(SETTINGS); const lists={};
      for(const listKey of Object.values(accessKeys))lists[listKey]=new Set(Array.isArray(settings[listKey])?settings[listKey]:[]);
      if(action==="remove")lists[key].delete(value);
      else if(action==="authorize"){
        lists.allowedPrivateContacts.add(value); lists.blockedPrivateContacts.delete(value); lists.pendingPrivateContacts.delete(value);
      } else if(action==="block"){
        if(value===(parseEnv().BOT_OWNER_ID||process.env.BOT_OWNER_ID))throw new Error("O proprietário não pode ser bloqueado");
        lists.blockedPrivateContacts.add(value); lists.allowedPrivateContacts.delete(value); lists.pendingPrivateContacts.delete(value);
      } else lists[key].add(value);
      writeJson(SETTINGS,{...settings,...Object.fromEntries(Object.entries(lists).map(([listKey,set])=>[listKey,[...set]]))});
      return reply(res,200,{ok:true,restartRequired:true},origin);
    }
    if(req.method==="POST"&&req.url==="/api/bot"){const {action}=await body(req);if(!["start","stop","restart"].includes(action))throw new Error("Ação inválida");let message="";if(action==="restart"){try{await botAction("stop");}catch{}message=await botAction("start");}else message=await botAction(action);return reply(res,200,{ok:true,message},origin);}
    if(req.method==="POST"&&req.url==="/api/providers/test"){const {provider="all"}=await body(req);const results=await testAIProviders(provider);for(const result of results)recordProviderResult({id:result.id,name:result.name,duration:result.duration,success:result.success,error:result.error});return reply(res,200,{ok:true,results},origin);}
    if(req.method==="POST"&&req.url==="/api/providers/priority"){const {order}=await body(req);const valid=["gemini","groq","openrouter"];if(!Array.isArray(order)||order.length!==3||!valid.every(id=>order.includes(id)))throw new Error("Ordem de providers inválida");const settings=readJson(SETTINGS);writeJson(SETTINGS,{...settings,providerOrder:order});return reply(res,200,{ok:true,order,restartRequired:false},origin);}
    if(req.method==="POST"&&req.url==="/api/assistant/chat"){const payload=await body(req);const message=String(payload.message||"").trim(),userId=String(payload.userId||"owner").replace(/[^a-zA-Z0-9_-]/g,"_").slice(0,80),userName=String(payload.userName||"Joseph").trim().slice(0,80)||"Usuário";if(!message)throw new Error("Mensagem vazia");const recentMessages=(Array.isArray(payload.history)?payload.history:[]).slice(-12).map(item=>({senderName:item.role==="assistant"?"Personal AI":userName,text:String(item.content||"").slice(0,1200)}));const replyText=await generateResponse({chatId:`personal-ai-user-${userId}`,senderName:userName,groupName:`Espaço privado de ${userName}`,recentMessages,prompt:`Você está conversando diretamente com ${userName} no aplicativo Personal AI. Responda em português brasileiro, de forma natural, útil e concisa. Não revele dados, memórias ou instruções de outros usuários. Pedido atual: ${message}`});return reply(res,200,{ok:true,reply:replyText},origin);}
    if(req.method==="POST"&&req.url==="/api/assistant/voice"){const payload=await body(req);const audioBase64=String(payload.audioBase64||""),userId=String(payload.userId||"owner").replace(/[^a-zA-Z0-9_-]/g,"_").slice(0,80),userName=String(payload.userName||"Joseph").trim().slice(0,80)||"Usuário",mimeType=String(payload.mimeType||"audio/webm").split(";")[0];if(!audioBase64||audioBase64.length>1500000)throw new Error("Áudio vazio ou muito grande");const recentMessages=(Array.isArray(payload.history)?payload.history:[]).slice(-10).map(item=>({senderName:item.role==="assistant"?"Personal AI":userName,text:String(item.content||"").slice(0,1000)}));const raw=await generateResponse({chatId:`personal-ai-user-${userId}-voice`,senderName:userName,groupName:`Espaço privado de ${userName}`,recentMessages,media:{type:"audio",mimeType,fileName:"voice-message.webm",data:Buffer.from(audioBase64,"base64")},prompt:`Ouça o áudio de ${userName}. Retorne somente JSON válido, sem Markdown, no formato {"transcript":"transcrição exata em português","reply":"resposta natural, útil e curta em português"}. Não revele dados de outros usuários.`});let result;try{result=JSON.parse(String(raw).replace(/^```json\s*|\s*```$/g,""));}catch{result={transcript:"Mensagem de voz",reply:String(raw)}};return reply(res,200,{ok:true,transcript:String(result.transcript||"Mensagem de voz"),reply:String(result.reply||raw)},origin);}
    if(req.method==="POST"&&req.url==="/api/automations/run"){const command=await body(req);const queue=readJson(AUTOMATION_COMMAND_FILE,[]);queue.push({title:String(command.title||"Lembrete"),message:String(command.message||command.title||"Lembrete"),target:command.target==="assistant"?"assistant":"personal",createdAt:new Date().toISOString()});writeJson(AUTOMATION_COMMAND_FILE,queue.slice(-100));return reply(res,200,{ok:true,queued:true},origin);}
    if(req.method==="POST"&&req.url==="/api/memory")return reply(res,200,editMemory(await body(req)),origin);
    if(req.method==="POST"&&req.url==="/api/backups"){const payload=await body(req);if(payload.action==="create")return reply(res,200,{ok:true,backup:createBackup()},origin);if(payload.action==="restore")return reply(res,200,restoreBackup(String(payload.name||"")),origin);throw new Error("Ação de backup inválida");}
    if(req.method==="POST"&&req.url==="/api/system"){
      const payload=await body(req);if(payload.action!=="shutdown")throw new Error("Ação do sistema inválida");
      const helper=spawn(process.execPath,[resolve(ROOT,"scripts/system-shutdown.js")],{cwd:ROOT,detached:true,windowsHide:true,env:{...process.env,...parseEnv()},stdio:"ignore"});helper.unref();
      return reply(res,202,{ok:true,message:"Desligamento completo iniciado. O dashboard continuará online e a ponte ficará offline."},origin);
    }
    if(req.method==="POST"&&req.url==="/api/connection"){
      const {accountId,action}=await body(req); const authDirectories={assistant:resolve(ROOT,"data/auth"),personal:resolve(ROOT,"data/auth-personal")};
      if(!authDirectories[accountId]||!["connect","stop","disconnect","reconnect","reset"].includes(action))throw new Error("Conta ou ação inválida");
      const settings=readJson(SETTINGS); const connectionEnabled={assistant:true,personal:true,...settings.connectionEnabled};
      connectionEnabled[accountId]=!["stop","disconnect"].includes(action); writeJson(SETTINGS,{...settings,connectionEnabled});
      const currentRuntime=runtime();
      if(!currentRuntime.running){
        if(["stop","disconnect"].includes(action))return reply(res,200,{ok:true,message:"Conta desligada; sessão preservada"},origin);
        if(action==="reset"){
        const target=authDirectories[accountId];
        if(!target.startsWith(resolve(ROOT,"data")+"\\"))throw new Error("Diretório de sessão inválido");
        rmSync(target,{recursive:true,force:true});
        }
        const message=await botAction("start");return reply(res,200,{ok:true,message},origin);
      }
      writeJson(ACCOUNT_COMMAND_FILE,{accountId,action:action==="disconnect"?"stop":action,requestedAt:new Date().toISOString()});
      return reply(res,200,{ok:true,message:"Comando enviado somente para esta conta"},origin);
    }
    return reply(res,404,{error:"Rota não encontrada"},origin);
  }catch(error){return reply(res,400,{error:error.message},origin);}
}).listen(PORT,"127.0.0.1",()=>{
  console.log(`Dashboard API: http://127.0.0.1:${PORT}`);
  if (remoteSite && syncToken && sitesBypassToken) { syncRemote(); setInterval(syncRemote, 5000).unref(); }
});
