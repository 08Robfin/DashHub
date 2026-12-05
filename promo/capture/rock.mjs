// Captures the "You Rock My World" film (src/Rock.tsx) from the real Hub, the real web demo and the real store.
//   pages    Home Assistant, OBS and Discord pages from the web demo's shot files (market/demo/shots), at 4x
//   lyrics   one frame-exact take of the Music page, lyrics in Glow style, timed to the song's chorus
//   store    fictional community profiles in a throwaway store database, then the catalog and the profiles page
// Needs: capture/.tmp/lyrics.json and cover.jpg (capture/lyrics.py, ffmpeg), the demo on DEMO, the store on MARKET with MARKET_DB.
// Usage: node capture/rock.mjs [pages] [lyrics] [store]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { start, PORT, T0 } from './server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '../public/textures/rock');
const TMP = path.join(HERE, '.tmp');
const BASE = `http://127.0.0.1:${PORT}`;
const DEMO = process.env.DEMO ?? 'http://localhost:5199';
const MARKET = process.env.MARKET ?? 'http://[::1]:5190';
const FPS = 30;
// The film's soundtrack starts at SONG_OFFSET in the song (analysis/rock_cut.py). The take runs from song bar 24 to bar 33.
const BAR_SEC = 4 * 0.631558;
const SONG_OFFSET = JSON.parse(fs.readFileSync(path.join(HERE, '../analysis/rock_cut.json'), 'utf8')).start;
const filmFrame = (bar) => Math.round((0.316 + bar * BAR_SEC - SONG_OFFSET) * FPS);
const TAKE_FROM = filmFrame(24);
const TAKE_FRAMES = filmFrame(33) - TAKE_FROM + 14;
const want = (name) => process.argv.length < 3 || process.argv.includes(name);
fs.mkdirSync(OUT, { recursive: true });

const post = (url, body) => fetch(BASE + url, { method: 'POST', body: JSON.stringify(body) });
const deckFile = () => JSON.parse(fs.readFileSync(path.join(HERE, 'deck.json'), 'utf8'));
const boxes = (page, selector) => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((el) => {
  const r = el.getBoundingClientRect();
  return { id: el.dataset.id ?? '', type: el.dataset.type ?? el.className, x: r.x, y: r.y, w: r.width, h: r.height };
}), selector);

async function pages(browser) {
  const layout = {};
  for (const slug of ['homeassistant', 'obs', 'discord']) {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 600 }, deviceScaleFactor: 4, locale: 'en-US', hasTouch: true });
    const page = await ctx.newPage();
    await page.clock.setFixedTime(new Date('2026-12-04T22:54:00')); // the shot files' timestamps were written for this moment
    page.on('pageerror', (e) => console.log(`  ${slug}: page error: ${e.message}`));
    await page.goto(`${DEMO}/hub.html?shot=${slug}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(2500);
    layout[slug] = await boxes(page, '.tile:not(.gone)');
    await page.screenshot({ path: path.join(OUT, `page-${slug}.png`) });
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(OUT, `page-${slug}.png`), '-vf', 'scale=1280:750', '-q:v', '3', path.join(OUT, `card-${slug}.jpg`)]);
    await ctx.close();
    console.log('page', slug);
  }
  fs.writeFileSync(path.join(OUT, 'pages.json'), JSON.stringify(layout, null, 1));
}

async function lyrics(browser) {
  await post('/__reset', {});
  const deck = deckFile();
  const music = deck.pages.find((p) => p.icon === 'music');
  music.widgets = music.widgets.filter((w) => w.type !== 'slider').map((w) => (w.type === 'media.lyrics' ? { ...w, h: 8, style: 'glow' } : w));
  await post('/__deck', deck);
  fs.mkdirSync(path.join(OUT, 'lyrics'), { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 600 }, deviceScaleFactor: 3, locale: 'en-US', hasTouch: true });
  await ctx.addInitScript(() => {
    const real = window.fetch;
    window.fetch = (url, options) => (String(url).includes('/api/ping') ? Promise.resolve(new Response('ok')) : real(url, options));
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror:', e.message.slice(0, 160)));
  const cdp = await ctx.newCDPSession(page);
  await page.goto(BASE + '/');
  await page.waitForSelector('.rail-btn');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  // Virtual time, as in capture.mjs: timers, Date and every CSS animation are placed by hand, frame by frame.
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
  const set = async (patch) => { await post('/__state', patch); await page.waitForTimeout(40); };
  for (const ms of [62000, 63000]) {
    await step(ms);
    await post('/__time', { t: now / 1000 });
    await page.waitForTimeout(40);
  }
  const index = deck.pages.indexOf(music);
  await page.evaluate((n) => document.querySelectorAll('.rail-btn')[n].click(), index);
  for (let i = 0; i < 15; i++) await step(100);
  // The words were measured 0.1 s late against the singing (see README), and the encoded sound runs 1.3 frames late: 0.08 s of lead.
  const media = { has: true, title: 'You Rock My World', artist: 'Michael Jackson', playing: true, dur: 266, offset: 0.08 };
  // Two seconds before the take, so the line that is already being sung is on screen at its first frame.
  const songAt = (f) => (TAKE_FROM + f) / FPS + SONG_OFFSET;
  await set({ media: { ...media, pos: songAt(0) - 2, at: now / 1000 } });
  await step(2000 - 1000 / FPS);
  await page.waitForSelector('.ly.s-glow');
  const meta = { frames: TAKE_FRAMES, from: TAKE_FROM, tiles: await boxes(page, `.page:nth-child(${index + 1}) .tile:not(.gone)`) };
  for (let f = 0; f < TAKE_FRAMES; f++) {
    await step(1000 / FPS);
    await page.waitForTimeout(25);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 93, clip: { x: 0, y: 0, width: 1024, height: 600, scale: 3 } });
    fs.writeFileSync(path.join(OUT, `lyrics/${String(f).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'));
    if (f % 60 === 0) console.log('lyrics frame', f, '/', TAKE_FRAMES);
  }
  fs.writeFileSync(path.join(OUT, 'lyrics.json'), JSON.stringify(meta, null, 1));
  await ctx.close();
}

// ---- the store: fictional profiles by the store film's fictional people (capture/market.mjs seeds them)
const PACKS = [
  { slug: 'streamer-deck', title: 'Streamer Deck', by: 'nova', image: 'card-obs.jpg', downloads: 3120, tags: ['streaming', 'obs'], profiles: 2,
    summary: 'Scenes, mic, replay buffer and your chat on one page. Switches itself on when OBS opens.' },
  { slug: 'cozy-smart-home', title: 'Cozy Smart Home', by: 'juno', image: 'card-homeassistant.jpg', downloads: 2475, tags: ['home assistant', 'lights'],
    summary: 'Rooms, thermostats, the front door camera and a goodnight key for Home Assistant.' },
  { slug: 'squad-night', title: 'Squad Night', by: 'rafa', image: 'card-discord.jpg', downloads: 1980, tags: ['discord', 'games'],
    summary: 'Voice channel, chat and game keys for long nights with your friends.' },
  { slug: 'dev-desk', title: 'Dev Desk', by: 'mika', image: '../card-terminal.jpg', downloads: 1544, tags: ['ai', 'agents'], profiles: 3,
    summary: 'Watch your AI agents, answer their questions and run your build scripts.' },
  { slug: 'music-corner', title: 'Music Corner', by: 'lena', image: '../card-music.jpg', downloads: 1210, tags: ['music', 'lyrics'],
    summary: 'Big cover, synced lyrics and the mixer, for the hours you spend with headphones on.' },
  { slug: 'sim-pit', title: 'Sim Pit', by: 'theo', image: '../card-gamepad.jpg', downloads: 860, tags: ['games'],
    summary: 'Keys for your flight and racing sims, with the batteries of every controller.' },
];

async function store(browser) {
  const require = createRequire(path.join(HERE, '../../market/package.json'));
  const postgres = require('postgres').default ?? require('postgres');
  const db = postgres(process.env.MARKET_DB, { max: 1, onnotice: () => {} });
  const day = 86400_000;
  await db`delete from packs`;
  for (const [n, p] of PACKS.entries()) {
    const [user] = await db`select id from users where username = ${p.by}`;
    if (!user) throw new Error(`no user ${p.by}: run node capture/market.mjs store first`);
    const image = `data:image/jpeg;base64,${fs.readFileSync(path.join(OUT, p.image)).toString('base64')}`;
    const files = Array.from({ length: p.profiles ?? 1 }, (_, i) => ({ path: `profile-${i + 1}.json`, name: p.title, icon: 'home', pages: 3, widgets: 18, requires: [], data: {} }));
    await db`insert into packs (slug, title, summary, tags, images, repo_url, author_id, version, files, downloads, created_at)
      values (${p.slug}, ${p.title}, ${p.summary}, ${p.tags}, ${[image]}, ${`https://codeberg.org/${p.by}/dashhub-${p.slug}`}, ${user.id}, '1.0.0', ${db.json(files)}, ${p.downloads}, ${new Date(T0 * 1000 - (n + 2) * day)})`;
  }
  await db.end();
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2, locale: 'en-US', reducedMotion: 'reduce' });
  await ctx.addInitScript(() => localStorage.setItem('dashhub-version', '0.2.9'));
  const page = await ctx.newPage();
  const meta = {};
  for (const [url, file] of [['/extensions', 'store-catalog.png'], ['/profiles', 'store-profiles.png']]) {
    await page.goto(MARKET + url, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    // Sections come in as they are scrolled to: go down the whole page once, then back up.
    for (let y = 0; y < (await page.evaluate(() => document.documentElement.scrollHeight)); y += 500) { await page.evaluate((v) => scrollTo(0, v), y); await page.waitForTimeout(120); }
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, file), fullPage: true });
    meta[file] = { height: await page.evaluate(() => document.documentElement.scrollHeight), cards: await page.evaluate(() => [...document.querySelectorAll('.card')].map((c) => {
      const r = c.getBoundingClientRect(); return { title: c.querySelector('h2,h3')?.textContent.trim(), x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height };
    })) };
  }
  fs.writeFileSync(path.join(OUT, 'store.json'), JSON.stringify(meta, null, 1));
  await ctx.close();
  console.log('store done', JSON.stringify(Object.fromEntries(Object.entries(meta).map(([k, v]) => [k, v.height]))));
}

const lyricsFile = path.join(TMP, 'lyrics.json');
const song = fs.existsSync(lyricsFile) ? { lyrics: { ...JSON.parse(fs.readFileSync(lyricsFile, 'utf8')), key: 'You Rock My World|Michael Jackson' }, art: fs.readFileSync(path.join(TMP, 'cover.jpg')) } : undefined;
const server = await start({ song });
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'msedge' }));
try {
  if (want('pages')) await pages(browser);
  if (want('lyrics')) await lyrics(browser);
  if (want('store')) await store(browser);
} finally {
  await browser.close();
  server.close();
}
