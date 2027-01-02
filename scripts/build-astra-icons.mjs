import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "..");
const mark = await readFile(resolve(root, "assets/astra-mark.svg"), "utf8");
const inner = mark.match(/<svg[^>]*>([\s\S]*)<\/svg>/)?.[1];
if (!inner) throw new Error("Marca da Astra inválida.");

function tile(rounded) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
    <defs>
      <radialGradient id="tile-bg" cx=".36" cy=".24" r=".9">
        <stop stop-color="#183d38"/><stop offset=".58" stop-color="#10231f"/><stop offset="1" stop-color="#0a1419"/>
      </radialGradient>
    </defs>
    <rect width="1024" height="1024" rx="${rounded ? 216 : 0}" fill="url(#tile-bg)"/>
    ${inner.trim()}
  </svg>`;
}
async function png(svg, size) {
  return sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();
}
async function save(path, data) { await writeFile(resolve(root, path), data); }

const rounded = tile(true);
const square = tile(false);
await save("assets/astra-icon.svg", rounded);
await save("dashboard/public/favicon.svg", rounded);
await save("assets/astra-icon.png", await png(rounded, 1024));
await save("apps/android/assets/icon.png", await png(square, 1024));
await save("apps/android/assets/android-icon-foreground.png", await png(mark, 1024));
await save("apps/android/assets/android-icon-background.png", await png(square, 1024));
await save("apps/android/assets/android-icon-monochrome.png", await png(mark.replace(/url\(#astra-(ink|star)\)/g, "#ffffff"), 1024));
await save("apps/android/assets/splash-icon.png", await png(mark, 1024));
await save("apps/android/assets/favicon.png", await png(rounded, 48));

// O formato ICO aceita imagens PNG em cada resolução nas versões atuais do Windows.
const sizes = [16, 24, 32, 48, 64, 128, 256];
const frames = await Promise.all(sizes.map(size => png(rounded, size)));
const header = Buffer.alloc(6 + sizes.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
frames.forEach((frame, index) => {
  const entry = 6 + index * 16;
  header[entry] = sizes[index] === 256 ? 0 : sizes[index];
  header[entry + 1] = header[entry];
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(frame.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += frame.length;
});
await save("assets/astra-icon.ico", Buffer.concat([header, ...frames]));
console.log("Ícones da Astra gerados.");
