import { build } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";

const here = dirname(fileURLToPath(import.meta.url));
const result = await build({ configFile: false, root: resolve(here, ".."), base: "./", plugins: [react()],
  define: { "process.env.NODE_ENV": '"production"' },
  build: { write: false, minify: true, cssCodeSplit: false, rollupOptions: {
    input: resolve(here, "entry.tsx"), output: { inlineDynamicImports: true }
  } } });
const output = Array.isArray(result) ? result.flatMap(x => x.output) : result.output;
const js = output.filter(x => x.type === "chunk").map(x => x.code).join("\n");
const css = output.filter(x => x.type === "asset" && x.fileName.endsWith(".css")).map(x => String(x.source)).join("\n");
if (!js || !css) throw new Error("Bundle móvel incompleto.");
const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src blob: data:; connect-src 'none'; base-uri 'none'"><style>${css.replace(/<\/style/gi, "<\\/style")}</style></head><body><div id="root"></div><script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
const target = resolve(here, "../../apps/android/src/generated");
await mkdir(target, { recursive: true });
await writeFile(resolve(target, "desktop.json"), JSON.stringify(html));
console.log(`Astra Android: interface completa gerada (${Math.round(html.length / 1024)} KB).`);
