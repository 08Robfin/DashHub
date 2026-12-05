// Photographs the real editor while an automation is built, step by step, for the automations film.
// Each step is the film's deck with the automation in that state, opened in the real editor from the mock server.
// Writes public/textures/auto/<step>.png and auto.json (where the pointer clicks, in the editor's own pixels).
// Usage: node capture/automations.mjs [step ...]   (no step: all of them, and auto.json)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { start, PORT } from './server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '../public/textures/auto');
const BASE = `http://127.0.0.1:${PORT}`;
const VIEW = { width: 1280, height: 1300 };

const OTHERS = [
  { id: 'night', name: 'Good night', enabled: true, trigger: { kind: 'time', at: '23:30', days: [] }, actions: [{ do: 'windows.mute' }, { do: 'windows.screen_off' }] },
  { id: 'cpu', name: 'CPU running hot', enabled: true, trigger: { kind: 'when', conds: [{ path: 'system.cpu', op: '>', value: '90' }], join: 'and', hold: 30 }, actions: [] },
  { id: 'song', name: 'New song', enabled: true, trigger: { kind: 'change', path: 'media.title' }, actions: [] },
  { id: 'live', name: 'Going live', enabled: true, trigger: { kind: 'when', conds: [{ path: 'obs.streaming', op: 'true' }], join: 'and', hold: 0 }, actions: [] },
];
const STEAM = { path: 'windows.running.steam.exe', op: 'true' };
const ACTIONS = [
  { do: 'windows.app', mode: 'open', path: 'Discord.exe', process: 'Discord.exe' },
  { do: 'discord.join', channel: '' },
  { do: 'hue.scene', scene: '' },
];
const game = (trigger, actions = [], name = 'Game time') => ({ id: 'game', name, enabled: true, trigger, actions });
const STEPS = {
  list: { autos: OTHERS, open: 'Good night' },
  new: { autos: [...OTHERS, game({ kind: 'time', at: '18:00', days: [] }, [], 'New automation')], open: 'New automation' },
  kind: { autos: [...OTHERS, game({ kind: 'when', conds: [], join: 'and', hold: 0 })], open: 'Game time' },
  cond: { autos: [...OTHERS, game({ kind: 'when', conds: [STEAM], join: 'and', hold: 0 })], open: 'Game time' },
  act1: { autos: [...OTHERS, game({ kind: 'when', conds: [STEAM], join: 'and', hold: 0 }, ACTIONS.slice(0, 1))], open: 'Game time' },
  act2: { autos: [...OTHERS, game({ kind: 'when', conds: [STEAM], join: 'and', hold: 0 }, ACTIONS.slice(0, 2))], open: 'Game time' },
  act3: { autos: [...OTHERS, game({ kind: 'when', conds: [STEAM], join: 'and', hold: 0 }, ACTIONS)], open: 'Game time' },
};
const now = Date.now() / 1000;
const ACTIVITY = { running: [], runs: [{ id: 'song', name: 'New song', at: now - 40, ms: 12, source: 'trigger', errors: [] }] };

fs.mkdirSync(OUT, { recursive: true });
const server = await start();
const base = JSON.parse(fs.readFileSync(path.join(HERE, 'deck.json'), 'utf8'));
await fetch(`${BASE}/__state`, { method: 'POST', body: JSON.stringify({ windows: { running: { 'steam.exe': true } } }) });
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'msedge' }));
const meta = { width: VIEW.width, height: VIEW.height, steps: {} };
try {
  for (const [step, { autos, open }] of Object.entries(STEPS).filter(([k]) => process.argv.length < 3 || process.argv.includes(k))) for (let attempt = 1; ; attempt++) try {
    await fetch(`${BASE}/__deck`, { method: 'POST', body: JSON.stringify({ ...base, automations: autos }) });
    const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2, locale: 'en-US' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log(`${step} pageerror:`, e.message.slice(0, 160)));
    await page.route('**/api/admin/automations/activity', (r) => r.fulfill({ json: ACTIVITY }));
    await page.goto(`${BASE}/edit.html#automations`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1500);
    await page.locator('.auto-row', { hasText: open }).first().click().catch(() => page.getByText(open, { exact: true }).first().click());
    await page.waitForTimeout(900);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(300);
    const box = async (loc) => { const b = await loc.first().boundingBox().catch(() => null); return b && { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; };
    meta.steps[step] = {
      newBtn: await box(page.getByText('New automation', { exact: true }).last()),
      condKind: await box(page.getByText('A condition is met', { exact: true })),
      variable: await box(page.getByText('Choose a variable', { exact: true })),
      addAction: await box(page.getByText('Add an action', { exact: true })),
      rows: await Promise.all(['Open or close an app', 'Join a voice channel', 'Hue scene'].map((t) => box(page.getByText(t, { exact: false })))),
    };
    await page.screenshot({ path: path.join(OUT, `${step}.png`) });
    console.log(step, JSON.stringify(meta.steps[step]));
    await ctx.close();
    break;
  } catch (e) {
    // The renderer sometimes crashes on a 2x screenshot of this page: a fresh context gets it next time.
    if (attempt >= 3) throw e;
    console.log(step, 'retrying:', e.message.split('\n')[0]);
  }
  if (process.argv.length < 3) fs.writeFileSync(path.join(OUT, 'auto.json'), JSON.stringify(meta, null, 1));
} finally {
  await browser.close();
  server.close();
}
