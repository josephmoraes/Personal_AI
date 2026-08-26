import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const runtime = resolve(root, ".runtime");
const pidFile = resolve(runtime, "dashboard.pid.json");
const logFile = resolve(runtime, "dashboard.log");
const command = process.argv[2];
function readState(){try{return JSON.parse(readFileSync(pidFile,"utf8"));}catch{return null;}}
function isRunning(pid){try{process.kill(pid,0);return true;}catch{return false;}}
function clear(){rmSync(pidFile,{force:true});}
function start(){const current=readState();if(current&&isRunning(current.pid)){console.log("Dashboard já está rodando.");return;}mkdirSync(runtime,{recursive:true});clear();const output=openSync(logFile,"a");const child=spawn(process.execPath,[resolve(root,"scripts/dashboard.js")],{cwd:root,detached:true,windowsHide:true,env:process.env,stdio:["ignore",output,output]});child.unref();closeSync(output);writeFileSync(pidFile,JSON.stringify({pid:child.pid,startedAt:new Date().toISOString(),logFile},null,2));console.log("Dashboard iniciado.");}
async function stop(){const current=readState();if(!current||!isRunning(current.pid)){clear();console.log("Dashboard parado.");return;}process.kill(current.pid,"SIGTERM");const deadline=Date.now()+10000;while(Date.now()<deadline&&isRunning(current.pid))await new Promise(r=>setTimeout(r,200));clear();console.log("Dashboard encerrado.");}
function status(){const current=readState();if(!current||!isRunning(current.pid)){clear();process.exitCode=1;console.log("Dashboard parado.");return;}console.log("Dashboard rodando.");}
if(command==="start")start();else if(command==="stop")await stop();else if(command==="status")status();else{console.error("Uso: dashboard-control.js <start|stop|status>");process.exitCode=2;}
