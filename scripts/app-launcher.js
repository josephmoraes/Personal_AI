import "dotenv/config";
import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root=resolve(import.meta.dirname,"..");
function control(script){return spawnSync(process.execPath,[resolve(root,"scripts",script),"start"],{cwd:root,windowsHide:true,stdio:"ignore"});}
control("bot-control.js");
control("bridge-control.js");

const dashboardUrl=process.env.PERSONAL_AI_SITE_URL || "https://personal-ai-joseph.priminho-kalleb.chatgpt.site";
const browser=spawn("explorer.exe",[dashboardUrl],{detached:true,windowsHide:true,stdio:"ignore"});
browser.unref();
