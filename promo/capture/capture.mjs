// Captures everything the film needs from the real Hub UI and the real editor, fed by the mock server:
//   stills   6 pages at 4x + an empty backplate + tile coordinates (layout.json)
//   editor   the editor before and after a widget is added, with coordinates
//   journey  one frame-exact 30 fps take of the Hub being used (swipes, lyrics, a permission request, the mixer)
// Usage: node capture/capture.mjs [stills] [editor] [journey]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { start, PORT, T0 } from './server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '../public/textures');
const BASE = `http://127.0.0.1:${PORT}`;
const FPS = 30;
const BEAT = 0.46156 * FPS; // frames per beat of the soundtrack, see src/timeline.ts
const beat = (n) => Math.round(n * BEAT);
const want = (name) => process.argv.length < 3 || process.argv.includes(name);

// Virtual time needs the headless shell build: the full browser crashes when screenshotting under it.
function shell() {
  if (process.env.CHROME) return process.env.CHROME;
  const win = process.platform === 'win32';
  const cache = path.join(os.homedir(), win ? 'AppData/Local/ms-playwright' : '.cache/ms-playwright');
  const dir = fs.readdirSync(cache).filter((d) => /^chromium_headless_shell-\d+$/.test(d)).sort().reverse()[0];
  if (!dir) throw new Error('Run: npx playwright install chromium-headless-shell');
  return path.join(cache, dir, win ? 'chrome-headless-shell-win64/chrome-headless-shell.exe' : 'chrome-headless-shell-linux64/chrome-headless-shell');
}

const post = (url, body) => fetch(BASE + url, { method: 'POST', body: JSON.stringify(body) });
const deckFile = () => JSON.parse(fs.readFileSync(path.join(HERE, 'deck.json'), 'utf8'));

async function open(browser, url, viewport, scale, ready) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, locale: 'en-US', hasTouch: true });
  // Under virtual time a real network ping always looks timed out, and the Hub would decide the PC is asleep.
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
  // From here the page's clock only moves when step() says so, so timers and Date are reproducible.
  // CSS transitions and animations still run on the compositor's real clock, so each one is paused and
  // placed by hand at the virtual time: that is what makes a take identical from one run to the next.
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
        if (!seen.has(a)) seen.set(a, t - step); // it started during the step that just ran
        const timing = a.effect?.getComputedTiming?.() ?? {};
        const at = t - seen.get(a);
        if (Number.isFinite(timing.endTime) && at >= timing.endTime) { a.finish(); seen.delete(a); }
        else { a.pause(); a.currentTime = at; }
      }
    }, [now, Math.min(ms, 1000 / FPS)]);
  };
  const shot = async (file, format = 'png', clip) => {
    await page.waitForTimeout(30); // let the compositor present the frame just laid out
    // Raw CDP screenshots ignore the context's device scale, so ask for it through the clip.
    const { data } = await cdp.send('Page.captureScreenshot', { format, quality: 93, clip: { x: 0, y: 0, width: viewport.width, height: viewport.height, ...clip, scale } });
    fs.writeFileSync(path.join(OUT, file), Buffer.from(data, 'base64'));
  };
  // A state change travels over the real event stream; give it a moment to land before stepping.
  const set = async (patch) => { await post('/__state', patch); await page.waitForTimeout(40); };
  // Clocks were drawn with the real time and redraw on the minute: run past one so they show the film's time.
  // Twice: the first pass corrects the Hub's clock offset, the second lets every clock tick on the right minute.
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

async function stills(browser) {
  await post('/__reset', {});
  await post('/__deck', deckFile());
  const { ctx, page, step, shot, set, clock } = await open(browser, '/', { width: 1024, height: 600 }, 4, '.ly-inner p');
  await set({ media: { playing: true, pos: 41.4, at: clock() } });
  await step(500);
  const pages = deckFile().pages;
  const layout = { width: 1024, height: 600, rail: await boxes(page, '.rail-btn'), pages: {} };
  for (let i = 0; i < pages.length; i++) {
    await page.evaluate((n) => document.querySelectorAll('.rail-btn')[n].click(), i);
    await step(1500);
    await set({ media: { playing: true, pos: 41.4, at: clock() } }); // same playhead on every page
    await step(200);
    layout.pages[pages[i].icon] = (await boxes(page, `.page:nth-child(${i + 1}) .tile:not(.gone)`));
    await shot(`page-${pages[i].icon}.png`);
  }
  await page.evaluate(() => document.querySelectorAll('.rail-btn')[0].click());
  await step(700);
  await page.addStyleTag({ content: '.tile{visibility:hidden!important}' });
  await step(100);
  await shot('backplate.png');
  fs.writeFileSync(path.join(OUT, 'layout.json'), JSON.stringify(layout, null, 1));
  await ctx.close();
  console.log('stills done');
}

// The real editor: the Home page lacks its player, the pointer opens "Now playing" and adds one with a click.
async function editor(browser) {
  await post('/__reset', {});
  await post('/__state', { media: { playing: true, pos: 41.4, at: T0 } });
  const full = deckFile();
  const deck = structuredClone(full);
  deck.pages[0].widgets = deck.pages[0].widgets.filter((w) => w.type !== 'media.player');
  await post('/__deck', deck);
  fs.mkdirSync(path.join(OUT, 'editor'), { recursive: true });
  const { ctx, page, step, shot } = await open(browser, '/edit.html', { width: 1600, height: 900 }, 2.4, '.ed-tile');
  const box = (pick) => page.evaluate((src) => {
    const el = new Function(`return ${src}`)()();
    const r = el?.getBoundingClientRect();
    return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
  }, pick.toString());
  const tapOn = async (pick) => { const r = await box(pick); await page.mouse.click(r.x + r.width / 2 || r.x + r.w / 2, r.y + r.h / 2); return { x: Math.round(r.x + r.w / 2), y: Math.round(r.y + r.h / 2) }; };
  const category = () => [...document.querySelectorAll('.lib-cat')].find((b) => b.textContent.trim() === 'Now playing');
  const item = () => [...document.querySelectorAll('.lib-tile')].find((b) => b.querySelector('.lib-name')?.textContent.trim() === 'Player');
  const TOTAL = beat(8) + 12, CAT = beat(1), ADD = beat(3);
  const events = [];
  for (let f = 0; f < TOTAL; f++) {
    if (f === CAT) events.push({ frame: f, kind: 'click', ...(await tapOn(category)) });
    if (f === ADD) events.push({ frame: f, kind: 'click', ...(await tapOn(item)) });
    await step(1000 / FPS);
    await shot(`editor/${String(f).padStart(4, '0')}.jpg`, 'jpeg');
  }
  const meta = { width: 1600, height: 900, frames: TOTAL, events, hub: await box(() => document.querySelector('.hub-frame')), added: await box(() => document.querySelector('.ed-tile.sel')) };
  fs.writeFileSync(path.join(OUT, 'editor.json'), JSON.stringify(meta, null, 1));
  await post('/__deck', full);
  await ctx.close();
  console.log('editor done', JSON.stringify(meta.events), JSON.stringify(meta.added));
}

// One continuous take. Frame numbers are relative to the first frame of the "pages" shot.
async function journey(browser) {
  await post('/__reset', {});
  await post('/__deck', deckFile());
  fs.mkdirSync(path.join(OUT, 'journey'), { recursive: true });
  const { ctx, page, step, shot, set, clock } = await open(browser, '/', { width: 1024, height: 600 }, 3, '.ly-inner p');
  await set({ media: { playing: true, pos: 41.4 - 0.3, at: clock() } });
  await step(300);
  const BAR = 4 * BEAT;
  const bar = (n, beats = 0) => Math.round(n * BAR + beats * BEAT);
  const TOTAL = Number(process.env.FRAMES) || bar(8) + 12;
  const go = (n) => page.evaluate((i) => document.querySelectorAll('.rail-btn')[i].click(), n);
  const centre = (sel) => page.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; }, sel);
  const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const fader = (name, from, to, a, b) => ({ name, from, to, a, b });
  // The mixer: a finger rides the Game fader down, then the Media fader up.
  const moves = [fader('game', 0.72, 0.34, bar(6, 1.5), bar(6, 3.5)), fader('media', 0.55, 0.92, bar(7, 0.5), bar(7, 2.5))];
  const request = { id: 'a1', app: 'Claude Code', project: 'storefront', cwd: '~/code/storefront', tool: 'Bash', detail: 'pnpm test --filter checkout',
    options: [{ id: 'allow', label: 'Allow' }, { id: 'deny', label: 'Deny' }, { id: 'session', label: 'Allow for this session' }] };
  const base = (await import('./server.mjs')).initialState().agents;
  const withFirst = (patch) => ({ ...base, ...patch.top, sessions: base.sessions.map((s, i) => (i === 0 ? { ...s, ...patch.first } : s)) });
  const events = [];
  const mark = (frame, kind, at) => at && events.push({ frame, kind, x: Math.round(at.x), y: Math.round(at.y) });
  const sent = {};

  for (let f = 0; f < TOTAL; f++) {
    if (f === bar(0, 2)) { await go(1); mark(f, 'swipe', { x: 700, y: 300 }); }
    if (f === bar(1, 2)) { await go(2); mark(f, 'swipe', { x: 700, y: 300 }); }
    if (f === bar(4)) { await go(3); mark(f, 'swipe', { x: 700, y: 300 }); }
    if (f === bar(4, 2)) {
      await set({ agents_approvals: { a1: request }, agents: withFirst({ top: { attention: 1, working: 1 }, first: { status: 'approval', detail: 'Bash', approvals: ['a1'] } }) });
      await post('/__notify', { id: 'b1', app: 'Claude Code', title: 'Permission needed', body: 'storefront · Bash', time: T0, sticky: true, approval_id: 'a1' });
      await page.waitForTimeout(40);
    }
    if (f === bar(5, 2)) {
      mark(f, 'tap', await centre('.banner .approve'));
      await page.evaluate(() => document.querySelector('.banner .approve')?.click());
      await page.waitForTimeout(60);
      await set({ agents_approvals: { a1: null }, agents: withFirst({ top: { attention: 0, working: 2 }, first: { status: 'working', detail: 'Bash, pnpm test --filter checkout', approvals: [] } }) });
    }
    if (f === bar(6)) { await go(4); mark(f, 'swipe', { x: 700, y: 300 }); }
    for (const m of moves) {
      if (f < m.a || f > m.b + 1) continue;
      const vol = Math.round((m.from + (m.to - m.from) * ease((f - m.a) / (m.b - m.a))) * 1000) / 1000;
      if (sent[m.name] !== vol) {
        sent[m.name] = vol;
        const ch = { [m.name]: { vol, muted: false } };
        await set({ sonar: { monitoring: ch, both: ch } });
      }
    }
    await step(1000 / FPS);
    for (const m of moves) {
      if (f < m.a || f > m.b) continue;
      const top = await page.evaluate((ch) => {
        const tiles = [...document.querySelectorAll('.page:nth-child(5) .tile[data-type="slider"]')];
        const tile = tiles[{ master: 0, game: 1, chatRender: 2, chatCapture: 3, media: 4 }[ch]];
        const fill = tile?.querySelector('.slider-fill')?.getBoundingClientRect();
        return fill ? { x: fill.x + fill.width / 2, y: fill.y } : null;
      }, m.name);
      mark(f, 'drag', top);
    }
    await shot(`journey/${String(f).padStart(4, '0')}.jpg`, 'jpeg');
    if (f % 60 === 0) console.log('journey frame', f, '/', TOTAL);
  }
  fs.writeFileSync(path.join(OUT, 'journey.json'), JSON.stringify({ frames: TOTAL, events }, null, 1));
  await ctx.close();
  console.log('journey done');
}

// The approvals film (src/Approve.tsx): on the Work page, Claude Code asks three times and each one is answered by touch.
// Frame 0 of the take is film frame bar(2) - 6, so the events below line up with the film's bars.
async function approvals(browser) {
  await post('/__reset', {});
  await post('/__deck', deckFile());
  fs.mkdirSync(path.join(OUT, 'approvals'), { recursive: true });
  const { ctx, page, step, shot, set, clock } = await open(browser, '/', { width: 1024, height: 600 }, 2, '.ly-inner p');
  await page.evaluate(() => document.querySelectorAll('.rail-btn')[3].click());
  await step(1500);
  const BAR = 4 * BEAT;
  const at = (n, beats = 0) => Math.round(n * BAR + beats * BEAT) - (Math.round(2 * BAR) - 6);
  const E = { req1: at(2, 1), tap1: at(3, 1), req2: at(4), tap2: at(4, 3), req3: at(5), answer: at(5, 2), pick: at(6), send: at(6, 2), close: at(6, 3) };
  const TOTAL = at(7) + 8;
  const cwd = '~/code/storefront';
  const json = (o) => JSON.stringify(o, null, 2);
  const permission = (id, tool, input, rule) => ({ id, kind: 'permission', app: 'Claude Code', project: 'storefront', cwd, tool, detail: json(input),
    options: [{ id: 'allow', label: 'Allow' }, { id: 'deny', label: 'Deny' }, { id: 'remember-2', label: 'Allow for this session', scope: rule }, { id: 'defer', label: 'Answer in the agent' }] });
  const asks = {
    a1: permission('a1', 'Bash', { command: 'git push origin main', description: 'Push the checkout retry fix' }, 'Bash(git push:*)'),
    a2: permission('a2', 'Edit', { file_path: 'src/checkout/retry.ts', old_string: 'maxRetries: 3', new_string: 'maxRetries: 5' }, 'Edit whole tool'),
    a3: { id: 'a3', kind: 'question', app: 'Claude Code', project: 'storefront', cwd, tool: 'Question', detail: 'Which provider should the retry tests mock?', other: true,
      questions: [{ question: 'Which provider should the retry tests mock?', header: 'Tests', multiSelect: false, options: [
        { label: 'Stripe', description: 'What production uses' }, { label: 'PayPal', description: 'The fallback provider' }, { label: 'Both', description: 'Slower, covers every path' }] }],
      options: [{ id: 'dismiss', label: "Don't answer" }, { id: 'defer', label: 'Answer in the agent' }] },
  };
  const base = (await import('./server.mjs')).initialState().agents;
  const agentsFor = (id) => ({ ...base, attention: id ? 1 : 0, working: id ? 1 : 2,
    sessions: base.sessions.map((s, i) => (i ? s : { ...s, status: id ? (id === 'a3' ? 'waiting' : 'approval') : 'working', detail: id ? asks[id].tool : s.detail, approvals: id ? [id] : [] })) });
  const ask = async (id) => {
    const since = Math.round(clock());
    await set({ agents_approvals: { [id]: { ...asks[id], since, expires: since + (id === 'a3' ? 600 : 45) } }, agents: agentsFor(id) });
    await post('/__notify', { id: `b-${id}`, app: 'Claude Code', title: 'Permission needed', body: 'storefront', time: since, sticky: true, approval_id: id });
    await page.waitForTimeout(60);
  };
  const done = (id) => set({ agents_approvals: { [id]: null }, agents_resolved: { [id]: { state: 'answered', app: 'Claude Code' } }, agents: agentsFor(null) });
  const centre = (sel, n = 0) => page.evaluate(([s, i]) => { const r = document.querySelectorAll(s)[i]?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; }, [sel, n]);
  const box = (sel) => page.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; }, sel);
  const events = [], boxes = {};
  const tap = async (f, sel, n = 0) => {
    const c = await centre(sel, n);
    if (!c) throw new Error(`nothing to tap at ${sel}`);
    events.push({ frame: f, kind: 'tap', x: Math.round(c.x), y: Math.round(c.y) });
    await page.evaluate(([s, i]) => document.querySelectorAll(s)[i].click(), [sel, n]);
    await page.waitForTimeout(60);
  };

  for (let f = 0; f < TOTAL; f++) {
    if (f === E.req1) await ask('a1');
    if (f === E.tap1) { await tap(f, '.banner .approve'); await done('a1'); }
    if (f === E.req2) await ask('a2');
    if (f === E.tap2) { await tap(f, '.banner .approve'); await done('a2'); }
    if (f === E.req3) await ask('a3');
    if (f === E.answer) await tap(f, '.banner .approve');
    if (f === E.pick) await tap(f, '.sheet .ask-option', 0);
    if (f === E.send) await tap(f, '.sheet .ask-form button[type=submit]');
    if (f === E.close) { await tap(f, '.sheet-close'); await done('a3'); }
    await step(1000 / FPS);
    if (f === E.req1 + 12) boxes.banner = await box('.banner');
    if (f === E.answer + 14) boxes.sheet = await box('.sheet-body');
    await shot(`approvals/${String(f).padStart(4, '0')}.jpg`, 'jpeg');
    if (f % 60 === 0) console.log('approvals frame', f, '/', TOTAL);
  }
  fs.writeFileSync(path.join(OUT, 'approvals.json'), JSON.stringify({ frames: TOTAL, events, cuts: [E.tap1, E.tap2, E.close], boxes }, null, 1));
  await ctx.close();
  console.log('approvals done', JSON.stringify(events), JSON.stringify(boxes));
}

fs.mkdirSync(OUT, { recursive: true });
const server = await start();
const browser = await chromium.launch({ executablePath: shell(), args: [] });
try {
  if (want('stills')) await stills(browser);
  if (want('editor')) await editor(browser);
  if (want('journey')) await journey(browser);
  if (want('approvals')) await approvals(browser);
} finally {
  await browser.close();
  server.close();
}
