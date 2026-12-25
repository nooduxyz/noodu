#!/usr/bin/env node
// Still pictures of the card scenes for visitors without JavaScript (src/config/assets.ts), taken from the running site.
//   PLAYWRIGHT_PATH=/path/to/playwright node scripts/make-stills.mjs [http://localhost:7620]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const NAMES = { file: "card-payout-file", deposit: "card-deposit", withdraw: "card-withdraw", receipt: "card-receipt", key: "section-key" };
const dir = fileURLToPath(new URL("../public/images/", import.meta.url));
mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const page = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
await page.goto(process.argv[2] ?? "http://localhost:7620", { waitUntil: "networkidle" });
for (const [scene, name] of Object.entries(NAMES)) {
  await page.locator(`canvas[data-scene=${scene}]`).scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const data = await page.evaluate((s) => document.querySelector(`canvas[data-scene=${s}]`).toDataURL("image/png"), scene);
  const info = await sharp(Buffer.from(data.split(",")[1], "base64")).webp({ quality: 82 }).toFile(`${dir}${name}.webp`);
  console.log(`${name}.webp ${info.width}x${info.height} ${info.size}`);
}
await b.close();
