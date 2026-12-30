import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(ROOT, 'data'));
const IMAGES = path.join(DATA, 'images');
const STATE_FILE = path.join(DATA, 'state.json');
const PASSCODE = process.env.ADMIN_PASSCODE || '';
const ON_RAILWAY = Boolean(process.env.RAILWAY_ENVIRONMENT_ID || process.env.RAILWAY_PROJECT_ID);
const MAX_JSON = 64 * 1024;
const MAX_IMAGE = 12 * 1024 * 1024;
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

// ---------- storage ----------

fs.mkdirSync(IMAGES, { recursive: true });

const defaults = () => ({
  secret: crypto.randomBytes(32).toString('hex'),
  look: { text: 'Rocco Privitera', size: 32, color: '#ffffff', background: '#000000', image: null },
  link: { title: 'RoccoPrivitera.com', description: '', image: null },
  schedules: [],
  visits: { count: 0, last: null },
});

// A damaged state file should stop the server, not be silently replaced.
const state = fs.existsSync(STATE_FILE)
  ? { ...defaults(), ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) }
  : defaults();
// Bring sites still on the original default title up to the current one.
if (state.link.title === 'Rocco Privitera') state.link.title = defaults().link.title;

function save() {
  const tmp = STATE_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, STATE_FILE);
}
save();

let visitTimer = null;
function saveSoon() {
  visitTimer ??= setTimeout(() => { visitTimer = null; save(); }, 2000);
}

const imagePath = (id) => path.join(IMAGES, id + '.jpg');

// Remove images nothing points at. The hour of grace covers uploads whose save is still on its way.
function sweepImages() {
  const used = new Set();
  for (const { image } of [state.look, state.link, ...state.schedules.map((s) => s.look)]) {
    if (image) for (const key of ['source', 'mobile', 'desktop', 'card']) if (image[key]) used.add(image[key] + '.jpg');
  }
  for (const file of fs.readdirSync(IMAGES)) {
    const full = path.join(IMAGES, file);
    if (!used.has(file) && Date.now() - fs.statSync(full).mtimeMs > 3600_000) fs.rmSync(full, { force: true });
  }
}

// ---------- validation ----------

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (message) => { throw new HttpError(400, message); };

function cleanText(value, max, name) {
  if (typeof value !== 'string') bad(`${name} is missing.`);
  if (value.length > max) bad(`${name} is too long (${max} characters at most).`);
  return value;
}

function cleanImage(image, frames) {
  if (image == null) return null;
  const out = { crops: {} };
  for (const key of ['source', ...frames]) {
    if (!/^[a-f0-9]{32}$/.test(image[key] ?? '') || !fs.existsSync(imagePath(image[key]))) bad('That image is no longer available. Upload it again.');
    out[key] = image[key];
  }
  for (const frame of frames) {
    const crop = image.crops?.[frame] ?? {};
    out.crops[frame] = { x: clamp(crop.x, 0, 1, 0.5), y: clamp(crop.y, 0, 1, 0.5), zoom: clamp(crop.zoom, 1, 4, 1) };
  }
  return out;
}

const clamp = (v, lo, hi, fallback) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);

// Where the text sits on each screen. Anything missing, such as in older saves, is centered.
function cleanPositions(positions) {
  return Object.fromEntries(['mobile', 'desktop'].map((name) => {
    const { x, y } = positions?.[name] ?? {};
    return [name, { x: clamp(x, 0, 1, 0.5), y: clamp(y, 0, 1, 0.5) }];
  }));
}

function cleanLook(look) {
  if (!look || typeof look !== 'object') bad('Nothing to save.');
  if (!Number.isFinite(look.size) || look.size < 10 || look.size > 200) bad('Text size must be between 10 and 200.');
  for (const key of ['color', 'background']) if (!/^#[0-9a-f]{6}$/i.test(look[key] ?? '')) bad('Pick a valid color.');
  return {
    text: cleanText(look.text, 2000, 'Text'),
    size: Math.round(look.size),
    color: look.color,
    background: look.background,
    positions: cleanPositions(look.positions),
    image: cleanImage(look.image, ['mobile', 'desktop']),
  };
}

function cleanSchedule(body) {
  const { start, end = null } = body ?? {};
  const isTime = (t) => Number.isSafeInteger(t) && t > 0;
  if (!isTime(start)) bad('Pick a start time.');
  if (end !== null && !isTime(end)) bad('Pick a valid end time.');
  if (end !== null && end <= start) bad('The end time has to be after the start time.');
  return { start, end, look: cleanLook(body.look) };
}

// ---------- what the page shows ----------

// If scheduled messages overlap, the one that started most recently wins.
function activeSchedule(now = Date.now()) {
  return state.schedules
    .filter((s) => s.start <= now && (s.end === null || now < s.end))
    .reduce((best, s) => (!best || s.start >= best.start ? s : best), null);
}

function publicLook() {
  const { text, size, color, background, positions, image } = activeSchedule()?.look ?? state.look;
  return { text, size, color, background, positions: cleanPositions(positions), image: image && { mobile: `/img/${image.mobile}.jpg`, desktop: `/img/${image.desktop}.jpg` } };
}

const viewers = new Set();
let lastSent = JSON.stringify(publicLook());
function broadcast() {
  const next = JSON.stringify(publicLook());
  if (next === lastSent) return;
  lastSent = next;
  for (const res of viewers) res.write(`data: ${next}\n\n`);
}
setInterval(broadcast, 1000).unref(); // picks up scheduled starts and ends
setInterval(() => { for (const res of viewers) res.write(': ping\n\n'); }, 25_000).unref();

// ---------- login ----------

const sign = (value) => crypto.createHmac('sha256', state.secret + PASSCODE).update(value).digest('hex');
const same = (a, b) => {
  const hash = (v) => crypto.createHash('sha256').update(v).digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
};
const passcodeReady = /^\d{6}$/.test(PASSCODE);

function isAdmin(req) {
  if (!passcodeReady) return false;
  const [, expires, mac] = /(?:^|;\s*)admin=(\d+)\.([a-f0-9]+)/.exec(req.headers.cookie ?? '') ?? [];
  return Boolean(expires) && Number(expires) > Date.now() && same(mac, sign(expires));
}

// Six digits is guessable, so wrong tries are limited per address and overall.
const failures = [];
function checkLimit(ip) {
  const now = Date.now();
  while (failures.length && now - failures[0].at > 3600_000) failures.shift();
  const mine = failures.filter((f) => f.ip === ip && now - f.at < 15 * 60_000).length;
  if (mine >= 5) throw new HttpError(429, 'Too many wrong tries. Wait 15 minutes.');
  if (failures.length >= 100) throw new HttpError(429, 'Too many wrong tries. Wait an hour.');
}

const isHttps = (req) => (req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim() === 'https';
const clientIp = (req) => (ON_RAILWAY && req.headers['x-real-ip']) || req.socket.remoteAddress;
function setSession(req, res, value, maxAge) {
  res.setHeader('Set-Cookie', `admin=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`);
}

// ---------- http ----------

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'That file is too big.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function readJson(req) {
  const raw = await readBody(req, MAX_JSON);
  try { return JSON.parse(raw.toString('utf8')); } catch { return bad('Bad request.'); }
}

function send(res, status, body, type = 'application/json; charset=utf-8', headers = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...headers });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}

const HTML = 'text/html; charset=utf-8';
const raw = (name) => fs.readFileSync(path.join(ROOT, 'public', name));
const file = (name) => raw(name).toString('utf8');
const pageTemplate = file('index.html');
const statics = {
  '/admin': [file('admin.html'), HTML],
  '/fit.js': [file('fit.js'), 'text/javascript; charset=utf-8'],
  '/viewers.js': [file('viewers.js'), 'text/javascript; charset=utf-8'],
  '/report.js': [file('report.js'), 'text/javascript; charset=utf-8'],
  '/report.css': [file('report.css'), 'text/css; charset=utf-8'],
  '/page.js': [file('page.js'), 'text/javascript; charset=utf-8'],
  '/admin.js': [file('admin.js'), 'text/javascript; charset=utf-8'],
  '/admin.css': [file('admin.css'), 'text/css; charset=utf-8'],
  '/favicon.ico': [raw('favicon.ico'), 'image/x-icon'],
  '/icon.png': [raw('icon.png'), 'image/png'],
  '/apple-touch-icon.png': [raw('apple-touch-icon.png'), 'image/png'],
};

const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function renderPage(req) {
  const origin = `${isHttps(req) ? 'https' : 'http'}://${req.headers.host ?? 'localhost'}`;
  const { title, description, image } = state.link;
  const tags = [`<title>${escapeHtml(title)}</title>`];
  const meta = (key, value) => tags.push(`<meta property="${key}" content="${escapeHtml(value)}">`);
  meta('og:title', title);
  meta('og:type', 'website');
  meta('og:url', origin + '/');
  if (description) {
    meta('og:description', description);
    tags.push(`<meta name="description" content="${escapeHtml(description)}">`);
  }
  if (image) {
    meta('og:image', `${origin}/img/${image.card}.jpg`);
    meta('og:image:width', '1200');
    meta('og:image:height', '630');
  }
  tags.push(`<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`);
  const look = JSON.stringify(publicLook()).replace(/</g, '\\u003c');
  return pageTemplate.replace('<!--link-->', () => tags.join('\n')).replace('/*look*/', () => look);
}

const adminState = () => ({
  look: state.look,
  link: state.link,
  schedules: [...state.schedules].sort((a, b) => a.start - b.start),
  visits: state.visits,
  activeId: activeSchedule()?.id ?? null,
});

function commit(res) {
  save();
  broadcast();
  sweepImages();
  send(res, 200, adminState());
}

async function handleAdmin(req, res, route) {
  if (!isAdmin(req)) throw new HttpError(401, 'Enter the passcode.');

  if (route === 'GET /state') return send(res, 200, adminState());

  if (route === 'PUT /look') {
    state.look = cleanLook(await readJson(req));
    return commit(res);
  }

  if (route === 'PUT /link') {
    const body = await readJson(req);
    state.link = {
      title: cleanText(body?.title, 200, 'Title'),
      description: cleanText(body?.description, 400, 'Description'),
      image: cleanImage(body.image, ['card']),
    };
    return commit(res);
  }

  if (route === 'POST /images') {
    const data = await readBody(req, MAX_IMAGE);
    if (data.length < 4 || data.readUIntBE(0, 3) !== 0xffd8ff) bad('That file is not a usable image.');
    const id = crypto.randomBytes(16).toString('hex');
    fs.writeFileSync(imagePath(id), data);
    return send(res, 200, { id });
  }

  if (route === 'POST /schedules') {
    const entry = cleanSchedule(await readJson(req));
    if (state.schedules.length >= 100) bad('That is 100 scheduled messages. Delete some first.');
    state.schedules.push({ id: crypto.randomBytes(8).toString('hex'), ...entry });
    return commit(res);
  }

  const [, method, id] = /^(PUT|DELETE) \/schedules\/([a-f0-9]{16})$/.exec(route) ?? [];
  if (method) {
    const entry = method === 'PUT' ? cleanSchedule(await readJson(req)) : null;
    const index = state.schedules.findIndex((s) => s.id === id);
    if (index < 0) throw new HttpError(404, 'That scheduled message was already deleted.');
    if (entry) state.schedules[index] = { id, ...entry };
    else state.schedules.splice(index, 1);
    return commit(res);
  }

  throw new HttpError(404, 'Not found.');
}

async function handle(req, res) {
  const { pathname } = new URL(req.url, 'http://x');
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  const route = `${method} ${pathname}`;

  if (pathname.startsWith('/api/admin/')) return handleAdmin(req, res, `${method} ${pathname.slice('/api/admin'.length)}`);

  if (route === 'GET /') return send(res, 200, renderPage(req), HTML);
  if (route === 'GET /healthz') return send(res, 200, 'ok', 'text/plain');
  if (method === 'GET' && Object.hasOwn(statics, pathname)) return send(res, 200, ...statics[pathname], { 'Cache-Control': 'no-cache' });

  const [, imageId] = /^GET \/img\/([a-f0-9]{32})\.jpg$/.exec(route) ?? [];
  if (imageId && fs.existsSync(imagePath(imageId))) {
    return send(res, 200, fs.readFileSync(imagePath(imageId)), 'image/jpeg', { 'Cache-Control': 'public, max-age=31536000, immutable' });
  }

  if (req.method === 'GET' && pathname === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
    res.write(`retry: 2000\ndata: ${JSON.stringify(publicLook())}\n\n`);
    viewers.add(res);
    res.on('close', () => viewers.delete(res));
    return;
  }

  if (route === 'POST /api/visit') {
    if (!isAdmin(req)) {
      state.visits = { count: state.visits.count + 1, last: Date.now() };
      saveSoon();
    }
    return res.writeHead(204).end();
  }

  if (route === 'POST /api/login') {
    if (!passcodeReady) throw new HttpError(503, 'No passcode set. Add ADMIN_PASSCODE (6 digits) on the server.');
    const body = await readJson(req);
    const ip = clientIp(req);
    checkLimit(ip);
    if (!same(String(body?.passcode ?? ''), PASSCODE)) {
      failures.push({ ip, at: Date.now() });
      throw new HttpError(401, 'Wrong passcode.');
    }
    const expires = String(Date.now() + SESSION_MS);
    setSession(req, res, `${expires}.${sign(expires)}`, SESSION_MS / 1000);
    return send(res, 200, {});
  }

  if (route === 'POST /api/logout') {
    setSession(req, res, '', 0);
    return send(res, 200, {});
  }

  if (method === 'GET' && !pathname.startsWith('/api/')) return send(res, 404, 'Not found', 'text/plain');
  throw new HttpError(404, 'Not found.');
}

const server = http.createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  handle(req, res).catch((error) => {
    if (!error.status) console.error(error);
    if (res.headersSent) return res.destroy();
    send(res, error.status ?? 500, { error: error.status ? error.message : 'Something broke on the server.' });
  });
});

const port = process.env.PORT ?? 3000;
server.listen(port, () => {
  console.log(`Listening on ${server.address().port}, data in ${DATA}`);
  if (!passcodeReady) console.warn('ADMIN_PASSCODE is not set to 6 digits, so admin login is off.');
});

for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { save(); process.exit(0); });
