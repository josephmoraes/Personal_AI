import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "../../../db";
import { appUsers, assistantMessages, automations, bridgeCommands, mobileDevices, mobilePairings, personalItems, systemLogs } from "../../../db/schema";
import { alarmConfirmation, parseAlarmRequest, scheduleFromInput } from "../../../lib/alarms";
import { hasPermission, permissionSet, type MobilePermission } from "../../../lib/mobile-permissions";

async function hashValue(value:string){const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");}
function randomToken(){const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);return Array.from(bytes,byte=>byte.toString(16).padStart(2,"0")).join("");}
function cleanHistory(value:unknown,limit:number){return(Array.isArray(value)?value:[]).slice(-limit).map(item=>({role:["user","assistant"].includes(String(item?.role))?String(item.role):"user",content:String(item?.content||"").slice(0,1200)}));}

async function authContext(request:Request){
  const token=request.headers.get("authorization")?.replace(/^Bearer\s+/i,"");if(!token)return null;
  const db=getDb();const[current]=await db.select().from(mobileDevices).where(and(eq(mobileDevices.tokenHash,await hashValue(token)),isNull(mobileDevices.revokedAt))).limit(1);if(!current)return null;
  const[user]=await db.select().from(appUsers).where(eq(appUsers.id,current.userId)).limit(1);if(!user||user.status!=="active")return null;
  await db.update(mobileDevices).set({lastSeenAt:new Date(),updatedAt:new Date()}).where(eq(mobileDevices.id,current.id));
  return{device:current,user,permissions:permissionSet(user.permissions,user.role)};
}
function can(context:NonNullable<Awaited<ReturnType<typeof authContext>>>,permission:MobilePermission){return hasPermission(context.permissions,permission);}
function forbidden(){return Response.json({error:"Você não tem permissão para esta ação"},{status:403});}
async function queue(context:NonNullable<Awaited<ReturnType<typeof authContext>>>,action:string,payload:unknown){const now=new Date(),id=crypto.randomUUID();await getDb().insert(bridgeCommands).values({id,requesterUserId:context.user.id,requesterDeviceId:context.device.id,action,payload:JSON.stringify(payload),status:"pending",createdAt:now,updatedAt:now});return id;}

export async function POST(request:Request){
  const body=await request.json() as Record<string,unknown>;const action=String(body.action||"");const db=getDb();
  if(action==="pair"){
    const code=String(body.code||"").trim().toUpperCase();const[pairing]=await db.select().from(mobilePairings).where(and(eq(mobilePairings.codeHash,await hashValue(code)),isNull(mobilePairings.usedAt))).limit(1);
    if(!pairing||pairing.expiresAt.getTime()<Date.now())return Response.json({error:"Código inválido ou expirado"},{status:401});
    const[user]=await db.select().from(appUsers).where(eq(appUsers.id,pairing.userId)).limit(1);if(!user||user.status!=="active")return Response.json({error:"Este usuário foi desativado"},{status:403});
    const claimed=await db.update(mobilePairings).set({usedAt:new Date()}).where(and(eq(mobilePairings.id,pairing.id),isNull(mobilePairings.usedAt))).returning({id:mobilePairings.id});
    if(!claimed.length)return Response.json({error:"Código já utilizado"},{status:401});
    const token=randomToken(),createdAt=new Date(),id=crypto.randomUUID();await db.insert(mobileDevices).values({id,userId:user.id,name:String(body.name||pairing.name).slice(0,80),tokenHash:await hashValue(token),scopes:"read",pushToken:null,lastSeenAt:createdAt,revokedAt:null,createdAt,updatedAt:createdAt});
    await db.insert(systemLogs).values({id:crypto.randomUUID(),source:"security",level:"info",message:`Novo aparelho pareado para ${user.name}`,createdAt});
    return Response.json({token,deviceId:id,user:{id:user.id,name:user.name,role:user.role},permissions:user.permissions==="*"?["*"]:user.permissions.split(",").filter(Boolean)});
  }
  const context=await authContext(request);if(!context)return Response.json({error:"Dispositivo não autorizado"},{status:401});
  if(action==="toggleTask"){
    if(!can(context,"tasks.manage"))return forbidden();
    const id=String(body.id||"");const[current]=await db.select().from(personalItems).where(and(eq(personalItems.id,id),eq(personalItems.userId,context.user.id),eq(personalItems.type,"task"))).limit(1);
    if(!current)return Response.json({error:"Tarefa não encontrada"},{status:404});
    const status=current.status==="done"?"open":"done",now=new Date();
    await db.update(personalItems).set({status,completedAt:status==="done"?now.toISOString():null,updatedAt:now}).where(and(eq(personalItems.id,id),eq(personalItems.userId,context.user.id)));
    return Response.json({ok:true,status});
  }
  if(action==="createTask"){
    if(!can(context,"tasks.manage"))return forbidden();const title=String(body.title||"").trim().slice(0,200);if(!title)return Response.json({error:"Informe a tarefa"},{status:400});const now=new Date(),item={id:crypto.randomUUID(),userId:context.user.id,type:"task" as const,title,content:String(body.content||"").slice(0,2000),status:"open" as const,category:"Mobile",dueAt:body.dueAt?String(body.dueAt):null,createdAt:now,updatedAt:now};await db.insert(personalItems).values(item);return Response.json({item},{status:201});
  }
  if(action==="assistantChat"){
    if(!can(context,"assistant.chat"))return forbidden();const message=String(body.message||"").trim().slice(0,4000);if(!message)return Response.json({error:"Informe a mensagem"},{status:400});const now=new Date(),history=cleanHistory(body.history,12);await db.insert(assistantMessages).values({id:crypto.randomUUID(),userId:context.user.id,role:"user",content:message,createdAt:now});
    const alarm=parseAlarmRequest(message);if(alarm&&can(context,"automations.manage")){const target="dashboard";await db.insert(automations).values({id:crypto.randomUUID(),userId:context.user.id,title:alarm.title,description:alarm.description,schedule:alarm.schedule,action:"alarm",target,nextRunAt:alarm.nextRunAt,lastRunAt:null,lastStatus:"never",runCount:0,enabled:true,createdAt:now,updatedAt:now});const reply=alarmConfirmation({...alarm,target});await db.insert(assistantMessages).values({id:crypto.randomUUID(),userId:context.user.id,role:"assistant",content:reply,createdAt:now});return Response.json({queued:false,reply,created:"alarm"});}
    const id=await queue(context,"assistantChat",{action:"assistantChat",payload:{message,history,userId:context.user.id,userName:context.user.name}});return Response.json({queued:true,commandId:id},{status:202});
  }
  if(action==="assistantVoice"){
    if(!can(context,"assistant.chat"))return forbidden();const audioBase64=String(body.audioBase64||"");if(!audioBase64||audioBase64.length>1500000)return Response.json({error:"Áudio vazio ou muito grande"},{status:413});const id=await queue(context,"assistantVoice",{action:"assistantVoice",payload:{audioBase64,mimeType:String(body.mimeType||"audio/webm"),history:cleanHistory(body.history,10),userId:context.user.id,userName:context.user.name}});return Response.json({queued:true,commandId:id},{status:202});
  }
  if(action==="createAlarm"){
    if(!can(context,"automations.manage"))return forbidden();const title=String(body.title||"Despertador").trim().slice(0,160),description=String(body.description||"Está na hora.").trim().slice(0,500);let timing;try{timing=scheduleFromInput(String(body.scheduleType||"daily"),String(body.dailyTime||"06:30"),String(body.runAt||""));}catch{return Response.json({error:"Horário inválido"},{status:400});}const now=new Date(),alarm={id:crypto.randomUUID(),userId:context.user.id,title,description,schedule:timing.schedule,action:"alarm",target:"dashboard",nextRunAt:timing.nextRunAt,lastRunAt:null,lastStatus:"never",runCount:0,enabled:true,createdAt:now,updatedAt:now};await db.insert(automations).values(alarm);return Response.json({alarm},{status:201});
  }
  if(["toggleAutomation","deleteAutomation"].includes(action)){
    if(!can(context,"automations.manage"))return forbidden();const id=String(body.id||"");const[current]=await db.select().from(automations).where(and(eq(automations.id,id),eq(automations.userId,context.user.id))).limit(1);if(!current)return Response.json({error:"Automação não encontrada"},{status:404});
    if(action==="toggleAutomation")await db.update(automations).set({enabled:!current.enabled,updatedAt:new Date()}).where(and(eq(automations.id,id),eq(automations.userId,context.user.id)));
    if(action==="deleteAutomation")await db.delete(automations).where(and(eq(automations.id,id),eq(automations.userId,context.user.id)));
    return Response.json({ok:true});
  }
  if(action==="settings"){
    if(!can(context,"settings.control"))return forbidden();const supplied=(body.config&&typeof body.config==="object"?body.config:{}) as Record<string,unknown>;const allowedKeys=new Set(["AI_TIMEOUT_MS","RATE_LIMIT_MS","PRIVATE_MODE","PRIVATE_OWNER_WAIT_MS","MEMORY_ENABLED","PRIVATE_MEMORY_ENABLED","PRIVATE_MEMORY_AUTHORIZED_ONLY","REMEMBER_AI_BY_CONVERSATION","MAX_AUDIO_SECONDS","MAX_MEDIA_MB","ASSISTANT_NAME","RESPONSE_PREFIX","AI_FAILURE_MESSAGE","AI_SWITCH_MESSAGE","BOT_MENTION_ID","BOT_OWNER_ID"]);const config=Object.fromEntries(Object.entries(supplied).filter(([key])=>allowedKeys.has(key)));const id=await queue(context,"settings",{action:"settings",payload:{config}});return Response.json({queued:true,commandId:id},{status:202});
  }
  if(action==="providerTest"||action==="providerPriority"){
    if(!can(context,"ai.control"))return forbidden();if(action==="providerTest"){const provider=String(body.provider||"");if(!["gemini","groq","openrouter"].includes(provider))return Response.json({error:"Provider inválido"},{status:400});const id=await queue(context,"providerTest",{action:"providerTest",payload:{provider}});return Response.json({queued:true,commandId:id},{status:202});}const order=Array.isArray(body.order)?body.order.map(String):[];if(order.length!==3||new Set(order).size!==3||order.some(value=>!["gemini","groq","openrouter"].includes(value)))return Response.json({error:"Ordem de providers inválida"},{status:400});const id=await queue(context,"providerPriority",{action:"providerPriority",payload:{order}});return Response.json({queued:true,commandId:id},{status:202});
  }
  if(action==="mobilePair"){
    if(!can(context,"users.manage"))return forbidden();const userId=String(body.userId||"owner");const[target]=await db.select().from(appUsers).where(eq(appUsers.id,userId)).limit(1);if(!target||target.status!=="active")return Response.json({error:"Usuário inexistente ou desativado"},{status:404});const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789",bytes=new Uint8Array(8);crypto.getRandomValues(bytes);const code=Array.from(bytes,byte=>alphabet[byte%alphabet.length]).join(""),createdAt=new Date(),expiresAt=new Date(createdAt.getTime()+10*60*1000);await db.insert(mobilePairings).values({id:crypto.randomUUID(),userId,codeHash:await hashValue(code),name:String(body.name||`Android de ${target.name}`).slice(0,80),scopes:"read",expiresAt,usedAt:null,createdAt});return Response.json({code,expiresAt,userId,userName:target.name});
  }
  if(action==="mobileRevoke"){
    if(!can(context,"users.manage"))return forbidden();const id=String(body.id||"");if(!id||id===context.device.id)return Response.json({error:"O aparelho atual deve ser removido em Configurações"},{status:400});const now=new Date();await db.update(mobileDevices).set({revokedAt:now,updatedAt:now}).where(eq(mobileDevices.id,id));return Response.json({ok:true});
  }
  return Response.json({error:"Ação não permitida"},{status:403});
}

export async function GET(request:Request){
  const context=await authContext(request);if(!context)return Response.json({error:"Dispositivo não autorizado"},{status:401});const db=getDb(),params=new URL(request.url).searchParams,commandId=params.get("commandId"),conversationId=params.get("conversationId");
  if(params.get("deviceAuth")==="1")return Response.json({user:{id:context.user.id,role:context.user.role}},{headers:{"Cache-Control":"no-store"}});
  if(commandId){const[command]=await db.select().from(bridgeCommands).where(eq(bridgeCommands.id,commandId)).limit(1);if(!command||command.requesterDeviceId!==context.device.id&&!can(context,"users.manage"))return Response.json({error:"Solicitação não encontrada"},{status:404});const result=command.result?JSON.parse(command.result):null;return Response.json({status:command.status,transcript:result?.transcript||null,reply:result?.reply||null,error:result?.error||null});}
  if(conversationId)return Response.json({error:"Conversas integradas descontinuadas."},{status:410});
  const userId=context.user.id;const itemQuery=db.select().from(personalItems).where(eq(personalItems.userId,userId)).orderBy(desc(personalItems.updatedAt)).limit(100),flowQuery=db.select().from(automations).where(eq(automations.userId,userId)).orderBy(desc(automations.createdAt)).limit(50),messageQuery=db.select().from(assistantMessages).where(eq(assistantMessages.userId,userId)).orderBy(desc(assistantMessages.createdAt)).limit(60);
  const[items,flows,messages]=await Promise.all([itemQuery,flowQuery,messageQuery]);
  const chats: never[]=[];
  const logs=can(context,"logs.view")?await db.select().from(systemLogs).orderBy(desc(systemLogs.createdAt)).limit(80):[];
  const devices=can(context,"users.manage")?await db.select().from(mobileDevices).orderBy(desc(mobileDevices.createdAt)):await db.select().from(mobileDevices).where(eq(mobileDevices.id,context.device.id)).limit(1);
  return Response.json({device:{id:context.device.id,userId,name:context.device.name,scopes:context.device.scopes},user:{id:userId,name:context.user.name,role:context.user.role},permissions:context.permissions.has("*")?["*"]:[...context.permissions],devices:devices.map(value=>({id:value.id,userId:value.userId,name:value.name,scopes:value.scopes,lastSeenAt:value.lastSeenAt,revokedAt:value.revokedAt})),items,automations:flows,messages:messages.reverse(),conversations:chats,logs,status:null});
}

export async function PATCH(request:Request){const context=await authContext(request);if(!context)return Response.json({error:"Dispositivo não autorizado"},{status:401});const body=await request.json() as {pushToken?:string};await getDb().update(mobileDevices).set({pushToken:String(body.pushToken||"").slice(0,500)||null,updatedAt:new Date()}).where(eq(mobileDevices.id,context.device.id));return Response.json({ok:true});}
export async function DELETE(request:Request){const context=await authContext(request);if(!context)return Response.json({error:"Dispositivo não autorizado"},{status:401});const now=new Date();await getDb().update(mobileDevices).set({revokedAt:now,updatedAt:now}).where(eq(mobileDevices.id,context.device.id));return Response.json({ok:true});}
