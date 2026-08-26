import { spawn, spawnSync } from "node:child_process";
import http from "node:http";
import { resolve } from "node:path";

const root=resolve(import.meta.dirname,"..");
function control(script){return spawnSync(process.execPath,[resolve(root,"scripts",script),"start"],{cwd:root,windowsHide:true,stdio:"ignore"});}
control("bot-control.js");
control("dashboard-control.js");

function dashboardReady(){return new Promise(resolveReady=>{const request=http.get("http://localhost:3100",response=>{response.resume();resolveReady(response.statusCode<500);});request.setTimeout(1500,()=>{request.destroy();resolveReady(false);});request.on("error",()=>resolveReady(false));});}
let ready=false;
for(let attempt=0;attempt<30;attempt+=1){if(await dashboardReady()){ready=true;break;}await new Promise(resolveDelay=>setTimeout(resolveDelay,2000));}
if(ready){
  const browser=spawn("explorer.exe",["http://localhost:3100"],{detached:true,windowsHide:true,stdio:"ignore"});
  browser.unref();
}
