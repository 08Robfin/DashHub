// Photographs each extension's page for the store, from the real Hub on demo data (market/demo/shots/<slug>.json).
// Needs the demo running: pnpm --dir web site:dev --port 5199
// Usage: node capture/shots.mjs [slug ...]   (no slug: every shot file)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(HERE, '../../market/demo/shots');
const OUT = path.join(HERE, '../../market/public/shots');
const BASE = process.env.DEMO ?? 'http://localhost:5199';
fs.mkdirSync(OUT, { recursive: true });

const slugs = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(SHOTS).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'msedge' })); // no Playwright build: the installed Edge
for (const slug of slugs) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, locale: 'en-US', hasTouch: true });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-04T22:54:00')); // the shot files' timestamps were written for this moment
  page.on('pageerror', (e) => console.log(`  ${slug}: page error: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && console.log(`  ${slug}: console: ${m.text()}`));
  await page.goto(`${BASE}/hub.html?shot=${slug}`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(2000);
  const file = path.join(OUT, `${slug}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 86 });
  console.log(`${slug}: ${path.relative(process.cwd(), file)} (${Math.round(fs.statSync(file).size / 1024)} KB)`);
  await ctx.close();
}
await browser.close();
