#!/usr/bin/env node
// Makes the mark of the header, the icons and the share image from the original artwork. Nothing is redrawn or recoloured.
//   node scripts/make-assets.mjs <mark.png, transparent> <avatar.jpg, square> <banner.jpg, 3:1>
// Prints OG_V for src/lib/seo.ts.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const [mark, avatar, banner] = process.argv.slice(2);
if (!banner) {
  console.error("usage: node scripts/make-assets.mjs <mark.png> <avatar.jpg> <banner.jpg>");
  process.exit(2);
}
const p = (x) => fileURLToPath(new URL(`../${x}`, import.meta.url));
const NONE = { r: 0, g: 0, b: 0, alpha: 0 };

await sharp(mark).resize(192, 192, { fit: "contain", background: NONE }).webp({ lossless: true }).toFile(p("public/images/noodu-mark.webp"));

// The mark is blue and nearly black, so half of it would vanish on a dark or a blue tab bar. It stands on the white of the avatar.
async function tile(size, share, radius) {
  const inner = Math.round(size * share);
  const art = await sharp(mark).resize(inner, inner, { fit: "contain", background: NONE }).png().toBuffer();
  const back = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size * radius}" fill="#fff"/></svg>`);
  return sharp(back).composite([{ input: art, gravity: "centre" }]).png().toBuffer();
}
writeFileSync(p("src/app/icon.png"), await tile(192, 0.8, 0.2));
await sharp(avatar).resize(180, 180).png().toFile(p("src/app/apple-icon.png"));
await sharp(avatar).resize(512, 512).png().toFile(p("public/icon-512.png"));

const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((s) => tile(s, 0.875, 0.18)));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const o = 6 + 16 * i;
  head.writeUInt8(s, o);
  head.writeUInt8(s, o + 1);
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(pngs[i].length, o + 8);
  head.writeUInt32LE(offset, o + 12);
  offset += pngs[i].length;
});
writeFileSync(p("src/app/favicon.ico"), Buffer.concat([head, ...pngs]));

// Share image: the middle of the banner, with the mark and the name in it.
await sharp(banner).resize(1200, 630, { fit: "cover" }).jpeg({ quality: 92 }).toFile(p("src/app/opengraph-image.jpg"));
console.log(createHash("sha256").update(readFileSync(p("src/app/opengraph-image.jpg"))).digest("hex").slice(0, 8));
