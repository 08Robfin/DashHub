// Captures the second film (the store and installing an extension) from the real Hub and the real marketplace.
//   hub    the Hub before and after "Habit Streaks" (a film-only extension in capture/ext/habits) is installed,
//          and a 30 fps take of its timer started by a tap
//   store  fills a throwaway marketplace database with fictional community extensions, then shoots the store
// Usage: MARKET=http://localhost:5190 MARKET_DB=postgres://... node capture/market.mjs [hub] [store]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { start, PORT, T0 } from './server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '../public/textures/market');
const BASE = `http://127.0.0.1:${PORT}`;
const FPS = 30;
const BEAT = 0.46156 * FPS;
const beat = (n) => Math.round(n * BEAT);
const want = (name) => process.argv.length < 3 || process.argv.includes(name);
fs.mkdirSync(OUT, { recursive: true });

const post = (url, body) => fetch(BASE + url, { method: 'POST', body: JSON.stringify(body) });
const DECK = JSON.parse(fs.readFileSync(path.join(HERE, 'deck.json'), 'utf8'));

// ---- the extension, as the Hub's manifest lists it
const EXT = {
  id: 'habits', name: 'Habit Streaks', icon: 'fire', description: 'Tick off your habits and keep your streaks.', category: 'productivity', builtin: false, enabled: true, status: null,
  actions: [], controls: [], presets: [], credits: [], strings: {},
  widgets: [
    { type: 'habits.calendar', label: 'Streaks', icon: 'fire', w: 11, h: 6, fields: [] },
    { type: 'habits.today', label: 'Today', icon: 'check', w: 5, h: 6, fields: [] },
    { type: 'habits.habit', label: 'Habit', icon: 'check', w: 4, h: 4, fields: [] },
  ],
  script: '/ext/habits/widget.js', style: '/ext/habits/widget.css', adds: { widgets: 3, presets: 0, actions: 0, controls: 0 },
};
const PAGE = {
  id: 'hab17000', name: 'Habits', icon: 'fire', cols: 8, rows: 5,
  widgets: [
    { id: 'h1', type: 'habits.calendar', x: 0, y: 0, w: 11, h: 6 },
    { id: 'h2', type: 'habits.today', x: 11, y: 0, w: 5, h: 6 },
    ...['water', 'walk', 'read', 'sleep'].map((habit, i) => ({ id: `k${i}`, type: 'habits.habit', habit, x: i * 4, y: 6, w: 4, h: 4 })),
  ],
};
// 21 weeks of history, ending today: deterministic, denser lately, as a streak that is going well.
const CAL = Array.from({ length: 147 }, (_, i) => { const r = (Math.sin(i * 12.9898) * 43758.5453) % 1; const v = Math.abs(r); const p = i / 147; return v < 0.18 - p * 0.12 ? 0 : Math.min(4, Math.floor(v * 3 + p * 2.2)); });
const HABITS = (walked = false) => ({ habits: { best: 31, calendar: [...CAL.slice(0, -1), walked ? 4 : 3], list: [
  { id: 'water', label: 'Water', icon: 'drop', streak: 23, done: true },
  { id: 'walk', label: 'Walk', icon: 'walk', streak: walked ? 13 : 12, done: walked },
  { id: 'read', label: 'Read', icon: 'sun', streak: 9, done: true },
  { id: 'sleep', label: 'Sleep by 11', icon: 'moon', streak: 6, done: true },
] } });

async function open(browser, url, viewport, scale, ready) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, locale: 'en-US', hasTouch: true });
  await ctx.addInitScript(() => {
    const real = window.fetch;
    window.fetch = (url, options) => (String(url).includes('/api/ping') ? Promise.resolve(new Response('ok')) : real(url, options));
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror:', e.message.slice(0, 160)));
  const cdp = await ctx.newCDPSession(page);
  await page.goto(BASE + url);
  await page.waitForSelector(ready);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  let now = (T0 - 124) * 1000;
  await cdp.send('Emulation.setVirtualTimePolicy', { policy: 'pause', initialVirtualTime: now / 1000 });
  const step = async (ms) => {
    const done = new Promise((r) => cdp.once('Emulation.virtualTimeBudgetExpired', r));
    await cdp.send('Emulation.setVirtualTimePolicy', { policy: 'advance', budget: ms });
    await done;
    now += ms;
    await page.evaluate(([t, step]) => {
      const seen = (window.__seen ??= new Map());
      for (const a of document.getAnimations()) {
        if (!seen.has(a)) seen.set(a, t - step);
        const timing = a.effect?.getComputedTiming?.() ?? {};
        const at = t - seen.get(a);
        if (Number.isFinite(timing.endTime) && at >= timing.endTime) { a.finish(); seen.delete(a); }
        else { a.pause(); a.currentTime = at; }
      }
    }, [now, Math.min(ms, 1000 / FPS)]);
  };
  const shot = async (file, format = 'png') => {
    await page.waitForTimeout(30);
    const { data } = await cdp.send('Page.captureScreenshot', { format, quality: 93, clip: { x: 0, y: 0, width: viewport.width, height: viewport.height, scale } });
    fs.writeFileSync(path.join(OUT, file), Buffer.from(data, 'base64'));
  };
  const set = async (patch) => { await post('/__state', patch); await page.waitForTimeout(40); };
  for (const ms of [62000, 63000]) {
    await step(ms);
    await post('/__time', { t: now / 1000 });
    await page.waitForTimeout(40);
  }
  return { ctx, page, step, shot, set, clock: () => now / 1000 };
}

const boxes = (page, selector) => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((el) => {
  const r = el.getBoundingClientRect();
  return { id: el.dataset.id ?? '', type: el.dataset.type ?? el.className, x: r.x, y: r.y, w: r.width, h: r.height };
}), selector);

async function hub(browser) {
  const after = structuredClone(DECK);
  after.pages.push(PAGE);
  const last = after.pages.length - 1;
  const layout = { width: 1024, height: 600 };

  // Before: Home, the rail without the new page.
  await post('/__reset', {});
  await post('/__deck', DECK);
  let s = await open(browser, '/', { width: 1024, height: 600 }, 4, '.ly-inner p');
  await s.set({ media: { playing: true, pos: 41.4, at: s.clock() }, ...HABITS() });
  await s.step(500);
  await s.shot('hub-home.png');
  layout.railBefore = await boxes(s.page, '.rail-btn');
  await s.ctx.close();

  // After: the Focus page, its tiles, and the same page with the tiles hidden.
  await post('/__deck', after);
  s = await open(browser, '/', { width: 1024, height: 600 }, 4, '.ly-inner p');
  await s.set({ media: { playing: true, pos: 41.4, at: s.clock() }, ...HABITS() });
  await s.page.evaluate((n) => document.querySelectorAll('.rail-btn')[n].click(), last);
  for (let i = 0; i < 15; i++) await s.step(100); // small slices, so the page's slide is stepped to its end
  layout.rail = await boxes(s.page, '.rail-btn');
  layout.tiles = await boxes(s.page, `.page:nth-child(${last + 1}) .tile:not(.gone)`);
  await s.shot('hub-habits.png');
  await s.page.addStyleTag({ content: '.tile{visibility:hidden!important}' });
  await s.step(100);
  await s.shot('hub-habits-back.png');
  await s.ctx.close();
  fs.writeFileSync(path.join(OUT, 'hub.json'), JSON.stringify(layout, null, 1));

  // The take: three habits done, a tap on Walk, the day is complete.
  fs.mkdirSync(path.join(OUT, 'take'), { recursive: true });
  s = await open(browser, '/', { width: 1024, height: 600 }, 3, '.ly-inner p');
  await s.set(HABITS());
  await s.page.evaluate((n) => document.querySelectorAll('.rail-btn')[n].click(), last);
  for (let i = 0; i < 15; i++) await s.step(100); // small slices, so the page's slide is stepped to its end
  const TOTAL = beat(8) + 12, TAP = beat(2);
  const start = layout.tiles.find((t) => t.id === 'k1');
  const take = { frames: TOTAL, tap: { frame: TAP, x: Math.round(start.x + start.w / 2), y: Math.round(start.y + start.h / 2) } };
  for (let f = 0; f < TOTAL; f++) {
    if (f === TAP) {
      // Ten real minutes pass in the take's eight beats, so the ring visibly moves: the film says so nowhere, it only shows a running timer.
      await s.set(HABITS(true));
    }
    await s.step(1000 / FPS);
    await s.shot(`take/${String(f).padStart(4, '0')}.jpg`, 'jpeg');
  }
  fs.writeFileSync(path.join(OUT, 'take.json'), JSON.stringify(take, null, 1));
  await s.ctx.close();
  console.log('hub done', JSON.stringify(take.tap));
}

// ---- the store
const require = createRequire(path.join(HERE, '../../market/package.json'));
const svg = (body) => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${body}</svg>`).toString('base64')}`;
const ICON = (name) => fs.readFileSync(path.join(HERE, '../../web/src/core/remix.ts'), 'utf8').match(new RegExp(`\\n  "?${name}"?: "([^"]+)"`))[1];
const logo = (from, to, icon) => svg(`<defs><linearGradient id="g" x1="0" y1="0" x2=".2" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>`
  + `<rect width="128" height="128" rx="28" fill="url(#g)"/><path transform="translate(28 28) scale(3)" fill="#fff" fill-opacity=".94" d="${ICON(icon)}"/>`);
const avatar = (hue, letter) => svg(`<rect width="128" height="128" fill="hsl(${hue} 32% 34%)"/><text x="64" y="84" font-family="sans-serif" font-size="60" font-weight="600" fill="#f1e7e4" text-anchor="middle">${letter}</text>`);
const jpeg = (file) => `data:image/jpeg;base64,${fs.readFileSync(path.join(OUT, file)).toString('base64')}`;

const PEOPLE = ['mika', 'nova', 'juno', 'rafa', 'theo', 'lena', 'sami', 'ivy', 'odin', 'kai', 'zoe', 'ash'];
const COMMUNITY = [
  { slug: 'habit-streaks', title: 'Habit Streaks', by: 'mika', category: 'productivity', tags: ['habits', 'streaks', 'routine'], downloads: 2814, likes: 12,
    logo: logo('#e57175', '#9b2a35', 'fire'), images: ['hub-habits.jpg'],
    summary: 'Tick off your habits with a tap and keep your streaks going, with a calendar of the last five months.',
    description: '## What you get\n\n- **Habit keys**: tap to tick a habit off for today. The key shows your streak.\n- **Streaks**: a calendar of the last 21 weeks, brighter on the days you did more.\n- **Today**: a ring that fills as you go.\n\nAdd your habits in the editor, under Extensions.' },
  { slug: 'soundboard', title: 'Soundboard', by: 'nova', category: 'streaming', tags: ['sounds', 'stream'], downloads: 2140, likes: 9, logo: logo('#8a6cf0', '#4b2fa8', 'speaker'),
    summary: 'Play clips into your mic or your stream from a grid of keys. Drag sounds in from the editor.' },
  { slug: 'moon-phase', title: 'Moon Phase', by: 'juno', category: 'other', tags: ['moon', 'sky'], downloads: 1385, likes: 7, logo: logo('#a9a3c9', '#4f4a78', 'moon'),
    summary: "Tonight's moon, sunrise and sunset for your city, and the next full moon." },
  { slug: 'air-quality', title: 'Air Quality', by: 'rafa', category: 'smart-home', tags: ['air', 'sensors'], downloads: 962, likes: 5, logo: logo('#4fc39a', '#1f7a5c', 'windy'),
    summary: 'CO2, humidity and particles from your room sensors, with a nudge when it is time to open a window.' },
  { slug: 'fan-curves', title: 'Fan Curves', by: 'theo', category: 'system', tags: ['fans', 'temperature'], downloads: 731, likes: 4, logo: logo('#5aa9f0', '#2464a8', 'cpu'),
    summary: 'CPU and GPU temperatures with your fan profiles as keys: silent, balanced, full speed.' },
  { slug: 'plant-care', title: 'Plant Care', by: 'lena', category: 'other', tags: ['plants'], downloads: 455, likes: 3, logo: logo('#9cc95a', '#4f7d22', 'leaf'),
    summary: 'Which plant needs water today, from soil sensors or a simple schedule.' },
];

async function seed(db) {
  const day = 86400_000;
  const released = new Date(T0 * 1000 - 3 * day);
  await db`delete from extensions where builtin = false`;
  await db`delete from users`;
  const ids = {};
  for (const [i, name] of PEOPLE.entries()) {
    const [u] = await db`insert into users (provider, provider_id, username, avatar_url, verified) values ('github', ${'film-' + i}, ${name}, ${avatar(i * 31, name[0].toUpperCase())}, ${i < 2}) returning id`;
    ids[name] = u.id;
  }
  for (const [n, e] of COMMUNITY.entries()) {
    const images = (e.images ?? []).map(jpeg);
    const [row] = await db`insert into extensions (slug, title, summary, description, category, tags, images, logo, repo_url, author_id, status, downloads, published_at, released_at, synced_at, created_at)
      values (${e.slug}, ${e.title}, ${e.summary}, ${e.description ?? ''}, ${e.category}, ${e.tags}, ${images}, ${e.logo}, ${`https://codeberg.org/${e.by}/dashhub-${e.slug}`}, ${ids[e.by]}, 'published', ${e.downloads},
        ${new Date(released - (40 - n) * day)}, ${new Date(released - n * day)}, ${new Date()}, ${new Date(released - (40 - n) * day)}) returning id`;
    await db`insert into releases (extension_id, tag, version, dashhub, notes, published_at) values
      (${row.id}, 'v1.1.0', '1.1.0', '0.2.2', '', ${new Date(released - (12 + n) * day)}),
      (${row.id}, 'v1.2.0', '1.2.0', '0.2.4', ${'Rounds can now be renamed.'}, ${new Date(released - n * day)})`;
    for (const who of PEOPLE.slice(0, e.likes)) await db`insert into likes (user_id, extension_id) values (${ids[who]}, ${row.id})`;
  }
}

async function store(browser) {
  // The extension page shows the real Hub: the Focus page as the film itself captured it.
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(OUT, 'hub-habits.png'), '-vf', 'scale=2048:1200', '-q:v', '3', path.join(OUT, 'hub-habits.jpg')]);
  const postgres = require('postgres').default ?? require('postgres');
  const db = postgres(process.env.MARKET_DB, { max: 1, onnotice: () => {} });
  await seed(db);
  await db.end();

  const MARKET = process.env.MARKET ?? 'http://localhost:5190';
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2, locale: 'en-US', reducedMotion: 'reduce' });
  await ctx.addInitScript(() => localStorage.setItem('dashhub-version', '0.2.4'));
  const page = await ctx.newPage();
  const shoot = async (url, file, full = false) => {
    await page.goto(MARKET + url, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, file), fullPage: full });
  };
  const box = (sel) => page.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height }; }, sel);
  const meta = {};
  await shoot('/extensions', 'store-catalog.png', true);
  meta.catalog = { height: await page.evaluate(() => document.documentElement.scrollHeight), cards: await page.evaluate(() => [...document.querySelectorAll('.card')].map((c) => {
    const r = c.getBoundingClientRect(); return { title: c.querySelector('h2,h3')?.textContent.trim(), x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height };
  })) };
  await shoot('/extensions/habit-streaks', 'store-habits.png', true);
  meta.habits = { height: await page.evaluate(() => document.documentElement.scrollHeight), install: await box('button.button.primary'), logo: await box('.ext-key') };
  await page.hover('button.button.primary');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'store-habits-hover.png'), fullPage: true });
  fs.writeFileSync(path.join(OUT, 'store.json'), JSON.stringify(meta, null, 1));
  // What the film shows, at 2x: the catalog's top and its grid, the page's first screen, the logo the pointer sends to the Hub.
  const crop = (src, file, area) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(OUT, src), '-vf', `crop=${area}`, path.join(OUT, file)]);
  const L = meta.habits.logo;
  crop('store-catalog.png', 'cat-top.png', '3200:2400:0:0');
  crop('store-catalog.png', 'cat-grid.png', '3200:4080:0:3900');
  crop('store-habits.png', 'page.png', '3200:1800:0:0');
  crop('store-habits-hover.png', 'page-hover.png', '3200:1800:0:0');
  crop('store-habits.png', 'logo.png', [L.w, L.h, L.x, L.y].map((n) => Math.round(n * 2)).join(":"));
  for (const f of ['store-catalog.png', 'store-habits.png', 'store-habits-hover.png', 'hub-habits.jpg']) fs.rmSync(path.join(OUT, f));
  await ctx.close();
  console.log('store done', JSON.stringify(meta.habits));
}

const server = await start({ manifest: { ...JSON.parse(fs.readFileSync(path.join(HERE, 'manifest.en.json'), 'utf8')), plugins: [...JSON.parse(fs.readFileSync(path.join(HERE, 'manifest.en.json'), 'utf8')).plugins, EXT] } });
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
try {
  if (want('hub')) await hub(browser);
  if (want('store')) await store(browser);
} finally {
  await browser.close();
  server.close();
}
