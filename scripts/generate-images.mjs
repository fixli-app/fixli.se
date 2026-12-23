// Skapar webbilder och ikoner ur assets/. Kör: npm run images
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const categories = {
  "stad-hemvard": "Städ & Hemvård",
  "tradgard-utemiljo": "Trädgård & Utemiljö",
  "djur-husdjur": "Djur & Husdjurspassning",
  "flytt-transport": "Flytt & Transport",
  montering: "Montering & Ihopsättning",
  smafix: "handy",
  "maleri-tapetsering": "Måleri & Tapetsering",
  "snickeri-bygg": "Snickeri & Bygg",
  "it-teknik": "IT-support & Teknikhjälp",
  "laxhjalp-lektioner": "Läxhjälp & Lektioner",
  "fordon-maskin": "Fordon & Maskin",
  fonsterputs: "fonster",
  "fest-event": "party",
  "sociala-medier": "socialmedia",
  "las-sakerhet": "sakerhet",
  skadedjur: "skadedjur",
  "ror-vvs": "Rörmokeri & VVS",
  "el-installation": "El & Installation",
  ovrigt: "Diverse & Övriga tjänster",
};
const illustrations = { grannar: "Neighbours", checklista: "Checklist", hjalp: "Help" };

await mkdir("public/kategorier", { recursive: true });
await mkdir("public/bilder", { recursive: true });

for (const [slug, file] of Object.entries(categories)) {
  await sharp(`assets/kategorier/${file}.png`, { limitInputPixels: false })
    .rotate()
    .resize(800, 600, { fit: "cover" })
    .webp({ quality: 76 })
    .toFile(`public/kategorier/${slug}.webp`);
}
for (const [name, file] of Object.entries(illustrations)) {
  await sharp(`assets/${file}.png`).trim().resize({ width: 1000 }).webp({ quality: 84 }).toFile(`public/bilder/${name}.webp`);
}

// Loggans delar: skiftnyckeln och ordbilden, uppmätta i fixli_logo.png.
const logo = await readFile("assets/fixli_logo.png");
const symbol = await sharp(logo).extract({ left: 318, top: 179, width: 349, height: 348 }).png().toBuffer();
await sharp(symbol).resize({ height: 160 }).webp({ lossless: true }).toFile("public/bilder/symbol.webp");
await sharp(logo).extract({ left: 196, top: 572, width: 634, height: 250 }).resize({ height: 120 }).webp({ lossless: true }).toFile("public/bilder/ordbild.webp");

async function icon(size, padding, background) {
  const inner = Math.round(size * (1 - padding * 2));
  const mark = await sharp(symbol).resize(inner, inner, { fit: "contain", background: "#0000" }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: mark, gravity: "center" }])
    .png()
    .toBuffer();
}
await writeFile("src/app/icon.png", await icon(96, 0.04, "#0000"));
await writeFile("src/app/apple-icon.png", await icon(180, 0.16, "#ffffff"));

// Appikoner. Maskable har extra luft, eftersom telefonen beskär kanterna.
await mkdir("public/ikoner", { recursive: true });
for (const size of [192, 512]) {
  await writeFile(`public/ikoner/${size}.png`, await icon(size, 0.14, "#ffffff"));
  await writeFile(`public/ikoner/maskable-${size}.png`, await icon(size, 0.24, "#ffffff"));
}
// Android använder bara formen i märket, så den görs helt vit.
const mask = await sharp(symbol).resize(84, 84, { fit: "contain", background: "#0000" }).extractChannel("alpha").toBuffer();
await sharp({ create: { width: 84, height: 84, channels: 3, background: "#ffffff" } }).joinChannel(mask).extend({ top: 6, bottom: 6, left: 6, right: 6, background: "#ffffff00" }).png().toFile("public/ikoner/badge.png");

// favicon.ico med tre storlekar.
const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((s) => icon(s, 0, "#0000")));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
pngs.forEach((png, i) => {
  const at = 6 + 16 * i;
  header.writeUInt8(sizes[i], at);
  header.writeUInt8(sizes[i], at + 1);
  header.writeUInt16LE(1, at + 4);
  header.writeUInt16LE(32, at + 6);
  header.writeUInt32LE(png.length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  offset += png.length;
});
await writeFile("src/app/favicon.ico", Buffer.concat([header, ...pngs]));

// Mejl och delning klarar inte webp överallt.
const word = await sharp(logo).extract({ left: 196, top: 572, width: 634, height: 250 }).resize({ height: 84 }).png().toBuffer();
const mark = await sharp(symbol).resize({ height: 100 }).png().toBuffer();
await sharp({ create: { width: 330, height: 110, channels: 4, background: "#ffffff" } }).composite([{ input: mark, left: 4, top: 5 }, { input: word, left: 112, top: 14 }]).png().toFile("public/bilder/mejl-logga.png");
const people = await sharp("assets/Neighbours.png").trim().resize({ height: 600 }).png().toBuffer();
await sharp({ create: { width: 1200, height: 630, channels: 3, background: "#dff1ef" } })
  .composite([{ input: people, left: 560, top: 30 }, { input: await sharp(symbol).resize({ height: 190 }).png().toBuffer(), left: 80, top: 130 }, { input: await sharp(word).resize({ height: 130 }).toBuffer(), left: 80, top: 350 }])
  .jpeg({ quality: 86 }).toFile("public/bilder/delning.jpg");
console.log("Klart");
