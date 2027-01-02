import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),RUNTIME=path.resolve(ROOT,".runtime"),PID=path.resolve(RUNTIME,"service.pid.json"),STARTUP_DIR=path.resolve(process.env.APPDATA||"", "Microsoft/Windows/Start Menu/Programs/Startup"),STARTUP=path.resolve(STARTUP_DIR,"Astra Service.vbs"),STARTUP_LINK=path.resolve(STARTUP_DIR,"Astra Service.lnk");
function state(){try{return JSON.parse(fs.readFileSync(PID,"utf8"));}catch{return null;}}function alive(pid){try{process.kill(pid,0);return true;}catch{return false;}}
function start(){const current=state();if(current&&alive(current.pid))return console.log("Serviço já está ativo.");fs.mkdirSync(RUNTIME,{recursive:true});const child=spawn(process.execPath,[path.resolve(ROOT,"scripts/service-host.js")],{cwd:ROOT,detached:true,windowsHide:true,stdio:"ignore",env:process.env});child.unref();console.log("Serviço iniciado.");}
function install(){if(!process.env.APPDATA)throw new Error("Pasta de inicialização do Windows indisponível");fs.mkdirSync(path.dirname(STARTUP),{recursive:true});const loader=`Set shell = CreateObject("WScript.Shell")\r\nshell.Run "cmd /c cd /d ""${ROOT}"" && ""${process.execPath}"" scripts\\service-host.js", 0, False\r\n`;fs.writeFileSync(STARTUP,loader,"utf8");start();console.log("Inicialização automática instalada para este usuário.");}
function status(){const current=state();console.log(JSON.stringify({installed:fs.existsSync(STARTUP)||fs.existsSync(STARTUP_LINK),running:Boolean(current&&alive(current.pid)),startedAt:current?.startedAt||null}));}
async function stop(){const current=state();if(current&&alive(current.pid))process.kill(current.pid,"SIGTERM");fs.rmSync(PID,{force:true});console.log("Serviço parado.");}
async function uninstall(){await stop();fs.rmSync(STARTUP,{force:true});fs.rmSync(STARTUP_LINK,{force:true});console.log("Inicialização automática removida.");}
const action=process.argv[2];if(action==="install")install();else if(action==="start")start();else if(action==="status")status();else if(action==="stop")await stop();else if(action==="uninstall")await uninstall();else{console.error("Uso: service-control.js <install|start|status|stop|uninstall>");process.exitCode=2;}
