import { and, asc, desc, eq, lte, or } from "drizzle-orm";
import { getDb } from "../../../db";
import { activities, assistantMessages, automations, personalItems } from "../../../db/schema";
import { requireOwnerAccess } from "../../../lib/owner-auth";
import { nextDaily, scheduleFromInput } from "../../../lib/alarms";
import { validImportance } from "../../../lib/task-priority";
import { recordLearningSignal } from "../../../lib/learning-store";

const OWNER_ID="owner";const validTypes=new Set(["task","note","event","reminder"]);const id=()=>crypto.randomUUID();const now=()=>new Date();
async function authorized(){return Boolean(await requireOwnerAccess());}
async function log(kind:string,title:string,detail=""){await getDb().insert(activities).values({id:id(),kind,title,detail,createdAt:now()});}
function automationSchedule(body:Record<string,unknown>){return scheduleFromInput(String(body.scheduleType||"once"),String(body.dailyTime||"09:00"),String(body.runAt||""));}

export async function GET(request:Request){
  if(!(await authorized()))return Response.json({error:"Acesso não autorizado"},{status:401});const db=getDb();const url=new URL(request.url);
  if(url.searchParams.get("dueAlarms")==="1"){
    const current=now();const alarms=await db.select().from(automations).where(and(eq(automations.userId,OWNER_ID),eq(automations.action,"alarm"),or(eq(automations.lastStatus,"ringing"),and(eq(automations.enabled,true),lte(automations.nextRunAt,current))))).orderBy(asc(automations.nextRunAt)).limit(3);
    for(const alarm of alarms){if(alarm.lastStatus==="ringing")continue;const recurring=alarm.schedule.startsWith("daily:");await db.update(automations).set({enabled:recurring,nextRunAt:recurring?nextDaily(alarm.schedule,current):null,lastRunAt:current,lastStatus:"ringing",runCount:alarm.runCount+1,updatedAt:current}).where(and(eq(automations.id,alarm.id),eq(automations.userId,OWNER_ID)));await log("alarm","Alarme disparado",alarm.title);}
    return Response.json({alarm:alarms[0]||null});
  }
  const[items,messages,flows,activity]=await Promise.all([db.select().from(personalItems).where(eq(personalItems.userId,OWNER_ID)).orderBy(desc(personalItems.updatedAt)),db.select().from(assistantMessages).where(eq(assistantMessages.userId,OWNER_ID)).orderBy(desc(assistantMessages.createdAt)).limit(60),db.select().from(automations).where(eq(automations.userId,OWNER_ID)).orderBy(desc(automations.createdAt)),db.select().from(activities).orderBy(desc(activities.createdAt)).limit(80)]);
  return Response.json({items,messages:messages.reverse(),automations:flows,activities:activity});
}

export async function POST(request:Request){
  if(!(await authorized()))return Response.json({error:"Acesso não autorizado"},{status:401});const body=await request.json() as Record<string,unknown>;const action=String(body.action||"create"),db=getDb();
  if(action==="create"){
    if((body.type||"task")==="task" && ((body.importance!=null&&!validImportance(body.importance)) || (body.dueAt!=null&&(typeof body.dueAt!=="string"||!Number.isFinite(Date.parse(body.dueAt))))))return Response.json({error:"Importância ou prazo inválido"},{status:400});
    const type=String(body.type||"task"),title=String(body.title||"").trim();if(!validTypes.has(type)||!title)return Response.json({error:"Tipo ou título inválido"},{status:400});const item={id:id(),userId:OWNER_ID,type:type as "task"|"note"|"event"|"reminder",title,content:String(body.content||""),status:"open" as const,category:String(body.category||"Pessoal"),importance:type==="task"&&validImportance(body.importance)?body.importance:null,dueAt:body.dueAt?String(body.dueAt):null,createdAt:now(),updatedAt:now()};await db.insert(personalItems).values(item);await log(type,`${title} foi criado`,item.category);return Response.json({item},{status:201});
  }
  if(action==="taskUpdate"){
    const itemId=typeof body.id==="string"?body.id:"",title=typeof body.title==="string"?body.title.trim():"",category=typeof body.category==="string"?body.category.trim():"";
    const dueAt=body.dueAt==null||body.dueAt===""?null:body.dueAt;
    if(!itemId||!title||title.length>200||!category||category.length>60||!validImportance(body.importance)||(dueAt!==null&&(typeof dueAt!=="string"||!Number.isFinite(Date.parse(dueAt)))))return Response.json({error:"Confira o título, a categoria, a importância e o prazo."},{status:400});
    const updated=await db.update(personalItems).set({title,category,importance:body.importance,dueAt:dueAt?new Date(dueAt as string).toISOString():null,updatedAt:now()}).where(and(eq(personalItems.id,itemId),eq(personalItems.userId,OWNER_ID),eq(personalItems.type,"task"))).returning({id:personalItems.id});
    if(!updated.length)return Response.json({error:"Tarefa não encontrada"},{status:404});
    await log("task","Tarefa atualizada",title);return Response.json({ok:true});
  }
  if(action==="toggle"){
    const itemId=String(body.id||"");const[current]=await db.select().from(personalItems).where(and(eq(personalItems.id,itemId),eq(personalItems.userId,OWNER_ID),eq(personalItems.type,"task"))).limit(1);if(!current)return Response.json({error:"Tarefa não encontrada"},{status:404});const status=current.status==="done"?"open":"done";await db.update(personalItems).set({status,completedAt:status==="done"?new Date().toISOString():null,updatedAt:now()}).where(and(eq(personalItems.id,itemId),eq(personalItems.userId,OWNER_ID)));if(status==="done"){try{await recordLearningSignal({kind:"taskCategory",value:current.category});}catch{/* Learning must not interrupt task completion. */}}await log("task",status==="done"?"Tarefa concluída":"Tarefa reaberta",current.title);return Response.json({ok:true,status});
  }
  if(action==="delete"){
    const itemId=String(body.id||"");const[current]=await db.select().from(personalItems).where(and(eq(personalItems.id,itemId),eq(personalItems.userId,OWNER_ID))).limit(1);if(!current)return Response.json({error:"Item não encontrado"},{status:404});await db.delete(personalItems).where(and(eq(personalItems.id,itemId),eq(personalItems.userId,OWNER_ID)));await log("delete","Item removido",current.title);return Response.json({ok:true});
  }
  if(action==="automation"){
    const title=String(body.title||"").trim(),description=String(body.description||"").trim();if(!title||!description)return Response.json({error:"Informe nome e mensagem"},{status:400});let timing;try{timing=automationSchedule(body);}catch{return Response.json({error:"Informe um horário válido"},{status:400});}const created=now(),isAlarm=String(body.kind||"automation")==="alarm",automation={id:id(),userId:OWNER_ID,title,description,schedule:timing.schedule,action:isAlarm?"alarm":"notify_owner",target:"dashboard",nextRunAt:timing.nextRunAt,lastRunAt:null,lastStatus:"never",runCount:0,enabled:true,createdAt:created,updatedAt:created};await db.insert(automations).values(automation);await log(isAlarm?"alarm":"automation",isAlarm?"Alarme criado":"Automação criada",`${title} · ${timing.schedule}`);return Response.json({automation},{status:201});
  }
  if(["toggleAutomation","deleteAutomation"].includes(action)){
    const automationId=String(body.id||"");const[current]=await db.select().from(automations).where(and(eq(automations.id,automationId),eq(automations.userId,OWNER_ID))).limit(1);if(!current)return Response.json({error:"Automação não encontrada"},{status:404});
    if(action==="toggleAutomation")await db.update(automations).set({enabled:!current.enabled,updatedAt:now()}).where(and(eq(automations.id,automationId),eq(automations.userId,OWNER_ID)));
    if(action==="deleteAutomation")await db.delete(automations).where(and(eq(automations.id,automationId),eq(automations.userId,OWNER_ID)));
    return Response.json({ok:true});
  }
  if(action==="dismissAlarm"||action==="snoozeAlarm"){
    const alarmId=String(body.id||"");if(action==="dismissAlarm")await db.update(automations).set({lastStatus:"dismissed",updatedAt:now()}).where(and(eq(automations.id,alarmId),eq(automations.userId,OWNER_ID),eq(automations.action,"alarm")));else{const minutes=Math.min(60,Math.max(1,Number(body.minutes||5))),nextRunAt=new Date(Date.now()+minutes*60000);await db.update(automations).set({enabled:true,nextRunAt,lastStatus:"snoozed",updatedAt:now()}).where(and(eq(automations.id,alarmId),eq(automations.userId,OWNER_ID),eq(automations.action,"alarm")));}return Response.json({ok:true});
  }
  return Response.json({error:"Ação inválida"},{status:400});
}
