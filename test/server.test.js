import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const dir = mkdtempSync(path.join(tmpdir(), 'rocco-'));
let child, base, cookie;

async function boot() {
  child = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: '0', DATA_DIR: dir, ADMIN_PASSCODE: '123456' }, stdio: ['ignore', 'pipe', 'inherit'] });
  const line = await new Promise((resolve) => child.stdout.once('data', (d) => resolve(String(d))));
  base = `http://127.0.0.1:${/on (\d+)/.exec(line)[1]}`;
}
async function stop() {
  const done = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGTERM');
  await done;
}
before(boot);
after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });

const call = (method, url, body, auth = true) => fetch(base + url, {
  method,
  headers: { ...(auth && cookie ? { cookie } : {}), 'Content-Type': 'application/json' },
  body: body && JSON.stringify(body),
});
const look = (extra = {}) => ({ text: 'hi', size: 40, color: '#ff0000', background: '#000000', image: null, ...extra });
const shown = async () => JSON.parse(/id="look">(.*?)<\/script>/s.exec(await (await fetch(base + '/')).text())[1]);

test('admin routes need a login', async () => {
  assert.equal((await call('GET', '/api/admin/state')).status, 401);
  assert.equal((await call('PUT', '/api/admin/look', look())).status, 401);
  cookie = 'admin=99999999999999.abcdef';
  assert.equal((await call('GET', '/api/admin/state')).status, 401);
  const res = await call('POST', '/api/login', { passcode: '123456' });
  assert.equal(res.status, 200);
  cookie = res.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('GET', '/api/admin/state')).status, 200);
});

test('saved text reaches open pages and cannot break out of the HTML', async () => {
  const stream = (await fetch(base + '/api/events')).body.getReader();
  const read = async () => new TextDecoder().decode((await stream.read()).value);
  assert.match(await read(), /Rocco Privitera/);
  const text = '</script><b>$& hi';
  assert.equal((await call('PUT', '/api/admin/look', look({ text }))).status, 200);
  assert.match(await read(), /hi/);
  await stream.cancel();
  assert.equal((await shown()).text, text);
});

test('text position is saved per screen, kept on screen, and centered by default', async () => {
  await call('PUT', '/api/admin/look', look());
  assert.deepEqual((await shown()).positions, { mobile: { x: 0.5, y: 0.5 }, desktop: { x: 0.5, y: 0.5 } });
  await call('PUT', '/api/admin/look', look({ positions: { mobile: { x: 0, y: 7 } } }));
  assert.deepEqual((await shown()).positions, { mobile: { x: 0, y: 1 }, desktop: { x: 0.5, y: 0.5 } });
});

test('bad settings are refused', async () => {
  for (const extra of [{ size: 9999 }, { color: 'red' }, { text: 5 }, { image: { source: '../../x' } }]) {
    assert.equal((await call('PUT', '/api/admin/look', look(extra))).status, 400);
  }
  const now = Date.now();
  assert.equal((await call('POST', '/api/admin/schedules', { start: now, end: now - 1, look: look() })).status, 400);
});

test('scheduled messages take over, latest start wins, then hand back', async () => {
  const now = Date.now();
  const add = (start, end, text) => call('POST', '/api/admin/schedules', { start, end, look: look({ text }) });
  await call('PUT', '/api/admin/look', look({ text: 'normal' }));
  await add(now + 3600_000, null, 'future');
  assert.equal((await shown()).text, 'normal');
  await add(now - 5000, null, 'older');
  await add(now - 1000, now + 1500, 'newer');
  assert.equal((await shown()).text, 'newer');
  await new Promise((r) => setTimeout(r, 1700));
  assert.equal((await shown()).text, 'older');
  const { schedules, activeId } = await (await call('GET', '/api/admin/state')).json();
  assert.equal(schedules.length, 3);
  await call('DELETE', `/api/admin/schedules/${activeId}`);
  assert.equal((await shown()).text, 'normal');
});

test('visits count, except for the admin, and survive a restart', async () => {
  await call('POST', '/api/visit', undefined, false);
  await call('POST', '/api/visit');
  await stop();
  await boot();
  const state = await (await call('GET', '/api/admin/state')).json();
  assert.equal(state.visits.count, 1);
  assert.equal(state.look.text, 'normal');
});

test('icons are served intact and the default link title is the domain', async () => {
  for (const name of ['favicon.ico', 'icon.png', 'apple-touch-icon.png']) {
    const res = await fetch(`${base}/${name}`);
    assert.equal(res.status, 200);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), readFileSync(`public/${name}`));
  }
  assert.match(await (await fetch(base + '/')).text(), /og:title" content="RoccoPrivitera\.com"/);
});

test('link preview tags are escaped', async () => {
  await call('PUT', '/api/admin/link', { title: '"><script>x', description: 'd', image: null });
  const html = await (await fetch(base + '/')).text();
  assert.ok(!html.includes('<script>x'));
  assert.match(html, /og:title" content="&#34;&#62;&#60;script/);
});

test('guessing the passcode gets locked out', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await call('POST', '/api/login', { passcode: '000000' })).status, 401);
  assert.equal((await call('POST', '/api/login', { passcode: '123456' })).status, 429);
});
