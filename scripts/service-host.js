import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureDailyBackup } from "../src/security/backupStore.js";
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");const RUNTIME=path.resolve(ROOT,".runtime"),PID=path.resolve(RUNTIME,"service.pid.json"),HEALTH=path.resolve(RUNTIME,"service-health.json");
function alive(pid){try{process.kill(pid,0);return true;}catch{return false;}}
try{const current=JSON.parse(fs.readFileSync(PID,"utf8"));if(current.pid!==process.pid&&alive(current.pid))process.exit(0);}catch{}
fs.mkdirSync(RUNTIME,{recursive:true});fs.writeFileSync(PID,JSON.stringify({pid:process.pid,startedAt:new Date().toISOString()},null,2));
function start(name){const result=spawnSync(process.execPath,[path.resolve(ROOT,"scripts",`${name}-control.js`),"start"],{cwd:ROOT,windowsHide:true,stdio:"ignore",env:process.env});return result.status===0;}
function supervise(){const bot=start("bot"),bridge=start("bridge");let backup=true;try{ensureDailyBackup();}catch{backup=false;}fs.writeFileSync(HEALTH,JSON.stringify({bot,bridge,backup,checkedAt:new Date().toISOString()},null,2));}
supervise();setInterval(supervise,15000);const close=()=>{try{fs.rmSync(PID,{force:true});}finally{process.exit(0);}};process.once("SIGINT",close);process.once("SIGTERM",close);
