// Mock DashHub server for the film: serves the real built Hub UI and real extension widgets,
// but with a fictional English data set. Nothing here talks to Discord, Sonar or the real server.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { T0, cover, avatar, LYRICS, initialState } from './data.mjs';
export { T0, initialState };

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const DIST = path.join(ROOT, 'web/dist');
const PLUGINS = path.join(ROOT, 'plugins');
export const PORT = 42777;

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };

function merge(into, patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && into[k] && typeof into[k] === 'object' && !Array.isArray(into[k])) merge(into[k], v);
    else into[k] = v;
  }
}

export function start({ manifest: extra, song } = {}) {
  let state = initialState();
  let deck = JSON.parse(fs.readFileSync(path.join(HERE, 'deck.json'), 'utf8'));
  const manifest = extra ? JSON.stringify(extra) : fs.readFileSync(path.join(HERE, 'manifest.en.json'));
  const clients = new Set();
  const publish = (event, data) => { for (const res of clients) res.write(`event: ${event}\ndata: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`); };
  const file = (res, target, base) => {
    if (!target.startsWith(base) || !fs.existsSync(target) || !fs.statSync(target).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(target)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(target).pipe(res);
  };
  const json = (res, data) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
  const body = (req) => new Promise((done) => { let raw = ''; req.on('data', (c) => (raw += c)); req.on('end', () => done(raw ? JSON.parse(raw) : {})); });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    if (p === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      clients.add(res);
      req.on('close', () => clients.delete(res));
      res.write(`event: time\ndata: ${T0}\n\nevent: build\ndata: film\n\nevent: deck\ndata: ${JSON.stringify(deck)}\n\nevent: state\ndata: ${JSON.stringify(state)}\n\n`);
      return;
    }
    if (p === '/api/ping') return res.end('ok');
    if (p === '/api/manifest') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(manifest); }
    if (p === '/p/media/art') { res.writeHead(200, { 'Content-Type': song ? 'image/jpeg' : 'image/svg+xml' }); return res.end(song ? song.art : cover); }
    if (p === '/p/media/lyrics') return json(res, song ? song.lyrics : { lines: LYRICS, synced: true, key: 'Neon Harbor|Glass Coast' });
    if (p.startsWith('/__avatar/')) { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); return res.end(avatar(Number(p.match(/\d/)[0]))); }
    if (p === '/__state') { const patch = await body(req); merge(state, patch); publish('state', Object.fromEntries(Object.keys(patch).map((k) => [k, state[k]]))); return json(res, {}); }
    if (p === '/__notify') { publish('notify', await body(req)); return json(res, {}); }
    if (p === '/__time') { publish('time', String((await body(req)).t)); return json(res, {}); }
    if (p === '/__deck') { deck = await body(req); return json(res, {}); }
    if (p === '/__font.woff2') return file(res, path.join(HERE, '../public/fonts/GoogleSansFlex.woff2'), HERE.replace(/capture$/, ''));
    if (p === '/__reset') { state = initialState(); publish('state', state); return json(res, {}); }
    if (p.startsWith('/ext/')) {
      const own = path.join(HERE, 'ext', p.slice(5)); // film-only extensions (capture/ext) before the real ones
      return fs.existsSync(own) ? file(res, own, path.join(HERE, 'ext')) : file(res, path.join(PLUGINS, p.slice(5)), PLUGINS);
    }
    if (p.startsWith('/api/') || p.startsWith('/p/')) return json(res, {});
    const target = path.join(DIST, p === '/' ? 'index.html' : p);
    if (target.endsWith('.html') && fs.existsSync(target)) {
      // The Hub's font stack starts with Google Sans (what a Nest Hub has). Google Sans Flex is its open sibling.
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end(fs.readFileSync(target, 'utf8').replace('</head>', '<style>@font-face{font-family:"Google Sans";src:url(/__font.woff2) format("woff2");font-weight:400 700}</style></head>'));
    }
    return file(res, target, DIST);
  });
  return new Promise((done) => server.listen(PORT, '127.0.0.1', () => done(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) start().then(() => console.log(`mock hub on http://127.0.0.1:${PORT}/`));
