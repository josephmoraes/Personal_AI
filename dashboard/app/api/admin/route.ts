/* eslint-disable @typescript-eslint/no-explicit-any */
import { desc, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { activities, adminSettings, aiProviders, appUsers, assistantMessages, automations, bridgeCommands, bridgeState, conversationMessages, mobileDevices, mobilePairings, personalItems, systemLogs } from "../../../db/schema";
import { featureVisibility } from "../../../lib/feature-visibility";
import { personalPreferences } from "../../../lib/personal-preferences";
import { loadPersonalPreferences, savePersonalPreferences } from "../../../lib/preferences-store";
import { effectiveCategory } from "../../../lib/learning-core";
import { loadLearning } from "../../../lib/learning-store";
import { requireOwnerAccess } from "../../../lib/owner-auth";
import { MEMBER_DEFAULT_PERMISSIONS, MOBILE_PERMISSION_CATALOG, normalizePermissions } from "../../../lib/mobile-permissions";
import { bridgeConfigured, bridgeRequest, readBridge } from "../../../lib/retired-integration";

const providerDefaults = [
  { id: "gemini", name: "Gemini", model: "gemini-3.6-flash", priority: 1 },
  { id: "groq", name: "Groq", model: "qwen/qwen3.8-27b", priority: 2 },
  { id: "openrouter", name: "OpenRouter", model: "openrouter/free", priority: 3 },
];

async function authorized() {
  return Boolean(await requireOwnerAccess());
}
async function hashValue(value:string){const bytes=new TextEncoder().encode(value);const digest=await crypto.subtle.digest("SHA-256",bytes);return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");}
function pairingCode(){const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";const bytes=new Uint8Array(8);crypto.getRandomValues(bytes);return Array.from(bytes,byte=>alphabet[byte%alphabet.length]).join("");}

export async function GET(request: Request) {
  const user = await requireOwnerAccess();
  if (!user) return Response.json({ error: "Acesso reservado ao proprietário" }, { status: 403 });
  const url = new URL(request.url);
  const conversationId = url.searchParams.get("conversationId");
  const db = getDb();
  if (conversationId) return Response.json({error:"Conversas integradas descontinuadas."},{status:410});
  if (conversationId) {
    const [localMessages, remote, storedBridgeRows] = await Promise.all([
      db.select().from(conversationMessages).where(eq(conversationMessages.conversationId, conversationId)).orderBy(conversationMessages.createdAt).limit(200),
      readBridge<{ messages: unknown[] }>(`/api/conversations?conversationId=${encodeURIComponent(conversationId)}`),
      db.select().from(bridgeState).where(eq(bridgeState.id, "whatsapp")).limit(1),
    ]);
    let syncedMessages: unknown[] = [];
    const stored = storedBridgeRows[0];
    if (stored && Date.now() - stored.lastSeenAt.getTime() < 45_000) {
      try { syncedMessages = JSON.parse(stored.snapshot)?.telemetry?.histories?.[conversationId] || []; } catch { syncedMessages = []; }
    }
    return Response.json({ messages: remote.connected ? remote.data.messages : syncedMessages.length ? syncedMessages : localMessages, bridge: remote });
  }

  const [items, flows, activity, storedProviders, logs, devices, users, messages, storedBridgeRows, directBridge] = await Promise.all([
    db.select().from(personalItems).where(eq(personalItems.userId,"owner")).orderBy(desc(personalItems.updatedAt)),
    db.select().from(automations).where(eq(automations.userId,"owner")).orderBy(desc(automations.createdAt)),
    db.select().from(activities).orderBy(desc(activities.createdAt)).limit(80),
    db.select().from(aiProviders).orderBy(aiProviders.priority),
    db.select().from(systemLogs).orderBy(desc(systemLogs.createdAt)).limit(100),
    db.select().from(mobileDevices).orderBy(desc(mobileDevices.createdAt)),
    db.select().from(appUsers).orderBy(desc(appUsers.createdAt)),
    db.select().from(assistantMessages).where(eq(assistantMessages.userId,"owner")).orderBy(desc(assistantMessages.createdAt)).limit(60),
    db.select().from(bridgeState).where(eq(bridgeState.id, "whatsapp")).limit(1),
    readBridge<Record<string, any>>("/api/dashboard"),
  ]);

  const storedBridge = storedBridgeRows[0];
  const storedFresh = false;
  let storedSnapshot: Record<string, any> | null = null;
  try { storedSnapshot = storedBridge ? JSON.parse(storedBridge.snapshot) : null; } catch { storedSnapshot = null; }
  const remote = directBridge.connected ? directBridge.data : storedFresh ? storedSnapshot : null;
  const remoteProviders = remote?.providerDetails || providerDefaults.map(provider => ({
    ...provider,
    enabled: true,
    available: Boolean(remote?.providers?.[provider.id]),
    latencyMs: null,
    requestCount: 0,
    failureCount: 0,
    lastUsedAt: null,
    lastError: null,
  }));
  const providers = remoteProviders.map((provider: any) => ({
    ...provider,
    ...(storedProviders.find(value => value.id === provider.id) || {}),
    available: Boolean(provider.available ?? remote?.providers?.[provider.id]),
  })).sort((a: any, b: any) => a.priority - b.priority);
  const mergedConversations: unknown[] = [];
  const remoteLogs = [...(remote?.logs || []), ...(remote?.telemetry?.logs || [])];
  const tasks = items.filter(item => item.type === "task");
  const metrics = {
    messages: remote?.telemetry?.messageCount || 0,
    conversations: mergedConversations.length,
    aiRequests: remote?.telemetry?.aiRequestCount || providers.reduce((sum: number, provider: any) => sum + Number(provider.requestCount || 0), 0),
    aiFailures: remote?.telemetry?.aiFailureCount || providers.reduce((sum: number, provider: any) => sum + Number(provider.failureCount || 0), 0),
    uptimeStartedAt: remote?.runtime?.startedAt || null,
    memoryFacts: remote?.memory?.factCount || 0,
    memoryConversations: remote?.memory?.conversations || 0,
    activeAutomations: flows.filter(flow => flow.enabled).length,
    openTasks: tasks.filter(task => task.status !== "done").length,
  };
  const [visibilitySetting] = await db.select().from(adminSettings).where(eq(adminSettings.key, "feature-visibility")).limit(1);
  let savedVisibility: unknown = {};
  try { savedVisibility = JSON.parse(visibilitySetting?.value || "{}"); } catch { /* Use defaults for invalid settings. */ }
  const preferences = await loadPersonalPreferences();
  const learnedTaskCategory = effectiveCategory(preferences, await loadLearning());
  return Response.json({
    featureVisibility: featureVisibility(savedVisibility),
    personalPreferences: preferences, learnedTaskCategory,
    items, automations: flows, activities: activity, assistantMessages: messages.reverse(), providers, conversations: mergedConversations,
    logs: remoteLogs.length ? remoteLogs : logs,
    bridge: { connected: Boolean(remote), configured: bridgeConfigured() || Boolean(storedBridge), error: remote || directBridge.connected ? null : directBridge.error },
    whatsapp: null,
    appUsers: users.map(value=>({id:value.id,name:value.name,email:value.email,role:value.role,permissions:value.permissions==="*"?MOBILE_PERMISSION_CATALOG.map(item=>item.id):value.permissions.split(",").filter(Boolean),status:value.status,createdAt:value.createdAt,updatedAt:value.updatedAt})),
    permissionCatalog: MOBILE_PERMISSION_CATALOG,
    mobileDevices: devices.map(device=>({id:device.id,userId:device.userId,name:device.name,scopes:device.scopes,lastSeenAt:device.lastSeenAt,revokedAt:device.revokedAt,createdAt:device.createdAt,updatedAt:device.updatedAt})), metrics, user,
  });
}

export async function POST(request: Request) {
  if (!(await authorized())) return Response.json({ error: "Acesso não autorizado" }, { status: 401 });
  const body = await request.json() as Record<string, any>;
  const action = String(body.action || "");
  if (action === "personalPreferences") {
    if (!body.preferences || typeof body.preferences !== "object" || !Array.isArray(body.preferences.memories) ||
      body.preferences.memories.length > 30 || body.preferences.memories.some((v: unknown) => typeof v !== "string" || v.length > 300)) {
      return Response.json({ error: "Confira as preferências e as memórias informadas." }, { status: 400 });
    }
    const preferences = personalPreferences(body.preferences);
    await savePersonalPreferences(preferences);
    return Response.json({ ok: true, preferences });
  }
  if (action === "featureVisibility") {
    const value = JSON.stringify(featureVisibility(body.features));
    const updatedAt = new Date();
    await getDb().insert(adminSettings).values({ key: "feature-visibility", value, scope: "personal-ai", updatedAt })
      .onConflictDoUpdate({ target: adminSettings.key, set: { value, updatedAt } });
    return Response.json({ ok: true });
  }
  if(action==="userCreate"){
    const name=String(body.name||"").trim().slice(0,80);if(!name)return Response.json({error:"Informe o nome do usuário"},{status:400});
    const now=new Date(),id=crypto.randomUUID(),permissions=normalizePermissions(body.permissions)||MEMBER_DEFAULT_PERMISSIONS.join(",");
    await getDb().insert(appUsers).values({id,name,email:null,externalAuthId:null,role:"member",permissions,status:"active",createdAt:now,updatedAt:now});
    await getDb().insert(systemLogs).values({id:crypto.randomUUID(),source:"security",level:"info",message:`Usuário criado: ${name}`,createdAt:now});
    return Response.json({id,name,permissions:permissions.split(",")},{status:201});
  }
  if(action==="userUpdate"){
    const id=String(body.id||"");if(!id||id==="owner")return Response.json({error:"O proprietário não pode ser alterado aqui"},{status:400});
    const permissions=normalizePermissions(body.permissions),status=body.status==="disabled"?"disabled":"active",now=new Date();
    await getDb().update(appUsers).set({name:String(body.name||"").trim().slice(0,80)||"Usuário",permissions,status,updatedAt:now}).where(eq(appUsers.id,id));
    if(status==="disabled")await getDb().update(mobileDevices).set({revokedAt:now,updatedAt:now}).where(eq(mobileDevices.userId,id));
    await getDb().insert(systemLogs).values({id:crypto.randomUUID(),source:"security",level:"warning",message:`Permissões de usuário atualizadas: ${id}`,createdAt:now});
    return Response.json({ok:true});
  }
  if(action==="mobilePair"){
    const userId=String(body.userId||"owner");const[targetUser]=await getDb().select().from(appUsers).where(eq(appUsers.id,userId)).limit(1);
    if(!targetUser||targetUser.status!=="active")return Response.json({error:"Usuário inexistente ou desativado"},{status:404});
    const code=pairingCode(),createdAt=new Date(),expiresAt=new Date(createdAt.getTime()+10*60*1000);
    await getDb().insert(mobilePairings).values({id:crypto.randomUUID(),userId,codeHash:await hashValue(code),name:String(body.name||`Android de ${targetUser.name}`).slice(0,80),scopes:"read",expiresAt,usedAt:null,createdAt});
    await getDb().insert(systemLogs).values({id:crypto.randomUUID(),source:"security",level:"info",message:`Convite Android criado para ${targetUser.name}`,createdAt});
    return Response.json({code,expiresAt,userId,userName:targetUser.name});
  }
  if(action==="mobileRevoke"){
    const now=new Date();await getDb().update(mobileDevices).set({revokedAt:now,updatedAt:now}).where(eq(mobileDevices.id,String(body.id||"")));
    await getDb().insert(systemLogs).values({id:crypto.randomUUID(),source:"security",level:"warning",message:"Dispositivo Android revogado",createdAt:now});return Response.json({ok:true});
  }
  if (["whatsapp","bot","access"].includes(action)) return Response.json({error:"Integração descontinuada."},{status:410});
  const routes: Record<string, { path: string; method?: string; payload: Record<string, unknown> }> = {
    providerTest: { path: "/api/providers/test", payload: { provider: body.provider } },
    providerPriority: { path: "/api/providers/priority", payload: { order: body.order } },
    settings: { path: "/api/dashboard", method: "PUT", payload: { config: body.config, settings: body.settings } },
    memory: { path: "/api/memory", payload: { action: body.command, groupId: body.groupId, personId: body.personId, source: body.source, index: body.index, text: body.text } },
    backup: { path: "/api/backups", payload: { action: body.command, name: body.name } },
    systemShutdown: { path: "/api/system", payload: { action: "shutdown" } },
  };
  const route = routes[action];
  if (!route) return Response.json({ error: "Ação administrativa inválida" }, { status: 400 });
  try {
    const result = await bridgeRequest<Record<string, unknown>>(route.path, { method: route.method || "POST", body: JSON.stringify(route.payload) });
    await getDb().insert(systemLogs).values({id:crypto.randomUUID(),source:"admin",level:"info",message:`${action}: concluído`,createdAt:new Date()});
    return Response.json(result);
  } catch (error) {
    const now = new Date();
    await getDb().insert(bridgeCommands).values({
      id: crypto.randomUUID(), action, payload: JSON.stringify({ action, payload: route.payload }), status: "pending", createdAt: now, updatedAt: now,
    });
    await getDb().insert(systemLogs).values({id:crypto.randomUUID(),source:"admin",level:"info",message:`${action}: enviado para a fila`,createdAt:now});
    return Response.json({ queued: true, message: "Comando enviado ao serviço local", bridgeError: error instanceof Error ? error.message : "Ponte indisponível" }, { status: 202 });
  }
}
