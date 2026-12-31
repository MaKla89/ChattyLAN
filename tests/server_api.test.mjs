import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Runs the real server.js the way the README does (plain `node server.js`)
const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'server.js');
const OLD = 'a'.repeat(64); // a session saved before CSRF tokens existed
const GONE = 'b'.repeat(64); // a session of an account that no longer exists
let dir, proc, base, port;

const freePort = () => new Promise((resolve, reject) => {
  const s = createServer().on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
const call = (path, method, headers = {}, body) => fetch(base + path, {
  method,
  headers: { cookie: 'chatty_session=' + OLD, 'Content-Type': 'application/json', ...headers },
  body: body && JSON.stringify(body),
});

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'chattylan-'));
  writeFileSync(join(dir, 'users.json'), JSON.stringify({ alice: { name: 'alice', salt: '00', hash: '00' } }));
  writeFileSync(join(dir, 'sessions.json'), JSON.stringify({ [OLD]: { user: 'alice', exp: Date.now() + 3600e3 }, [GONE]: { user: 'bob', exp: Date.now() + 3600e3 } }));
  port = await freePort();
  base = 'http://127.0.0.1:' + port;
  proc = spawn(process.execPath, [SERVER], {
    env: { ...process.env, PORT: port, HOST: '127.0.0.1', DATA_DIR: dir, DATA_KEY: '', INITIAL_USER: '', ALLOW_REGISTER: '1', MAX_USERS: '10', TRUST_PROXY: '1' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  for (let i = 0; i < 100; i++) {
    if (proc.exitCode !== null) throw new Error('server.js exited on start');
    try { await fetch(base + '/api/status'); return; } catch { await new Promise(r => setTimeout(r, 50)); }
  }
  throw new Error('server.js did not start');
});
after(async () => {
  if (proc && proc.exitCode === null) { const gone = new Promise(r => proc.once('exit', r)); proc.kill(); await gone; }
  if (dir) rmSync(dir, { recursive: true, force: true });
});

test('a session without a CSRF token gets one, and can save and log out', async () => {
  assert.equal((await call('/api/data', 'PUT', {}, {})).status, 403); // still protected
  const { csrf } = await (await call('/api/me', 'GET')).json();
  assert.match(csrf, /^[0-9a-f]{64}$/);
  assert.equal((await (await call('/api/me', 'GET')).json()).csrf, csrf); // stable across reloads

  const h = { 'X-CSRF-Token': csrf };
  const summaryHistory = [{ summary: 'older version', summaryAt: 5, summaryDetail: 'Standard', covered: { c: 3 }, coveredPriority: ['c'] }];
  const saved = await call('/api/data', 'PUT', h, {
    baseRev: 0,
    chats: [{ id: 'c', priority: true, effort: 'xhigh', docs: [{ name: 'a.pdf', text: 'text', range: '2-5' }] }],
    notebooks: [{ id: 'n', summary: 'now', summaryHistory, coveredPriority: ['c'] }],
  });
  assert.equal(saved.status, 200);
  const data = await (await call('/api/data', 'GET')).json();
  assert.deepEqual(data.notebooks[0].summaryHistory, summaryHistory);
  assert.deepEqual(data.notebooks[0].coveredPriority, ['c']);
  assert.equal(data.chats[0].priority, true);
  assert.equal(data.chats[0].effort, 'xhigh');
  assert.equal(data.chats[0].docs[0].range, '2-5');

  assert.equal((await call('/api/logout', 'POST', h)).status, 200);
  assert.equal((await call('/api/me', 'GET')).status, 401);
});

// Each test gets its own client address (TRUST_PROXY is on), so the limits don't mix
const post = (path, ip, body, headers = {}) => fetch(base + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
const login = (ip, username, password) => post('/api/login', ip, { username, password });

test('a malformed request path is refused and the server keeps running', async () => {
  const reply = await new Promise((resolve, reject) => {
    let out = '';
    const s = connect(port, '127.0.0.1', () => s.write('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n'));
    s.on('data', d => { out += d; }).on('end', () => resolve(out)).on('error', reject);
  });
  assert.match(reply, /^HTTP\/1\.1 400 /);
  assert.equal((await fetch(base + '/api/status')).status, 200);
});

test('names of built-in object properties are neither sessions nor users', async () => {
  for (const t of ['__proto__', 'constructor', GONE]) {
    const res = await call('/api/me', 'GET', { cookie: 'chatty_session=' + t });
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('set-cookie'), null);
    assert.equal((await login('10.0.0.1', t, 'whatever1')).status, 401);
  }
});

test('login and registration accept only small JSON objects', async () => {
  const user = { username: 'mallory', password: 'password1' };
  assert.equal((await post('/api/register', '10.0.0.2', user, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await post('/api/login', '10.0.0.2', 'null')).status, 400);
  assert.equal((await post('/api/login', '10.0.0.2', '{')).status, 400);
  assert.equal((await post('/api/login', '10.0.0.2', { username: 5 })).status, 401);
  assert.equal((await post('/api/login', '10.0.0.2', { username: 'x'.repeat(20000) })).status, 413);
});

test('CSRF tokens of any length are refused with 403', async () => {
  const res = await post('/api/register', '10.0.0.3', { username: 'carol', password: 'password1' });
  const cookie = res.headers.get('set-cookie').split(';')[0];
  for (const t of ['short', 'f'.repeat(64)]) assert.equal((await call('/api/data', 'PUT', { cookie, 'X-CSRF-Token': t }, {})).status, 403);
});

test('five failures lock one account for that address, not the others', async () => {
  await post('/api/register', '10.0.0.4', { username: 'dave', password: 'password1' });
  await post('/api/register', '10.0.0.4', { username: 'erin', password: 'password1' });
  for (let i = 0; i < 5; i++) assert.equal((await login('10.0.0.5', 'dave', 'wrong')).status, 401);
  assert.equal((await login('10.0.0.5', 'erin', 'password1')).status, 200);
  assert.equal((await login('10.0.0.5', 'dave', 'password1')).status, 429); // erin's login didn't clear it
  assert.equal((await login('10.0.0.6', 'dave', 'password1')).status, 200);
});

test('signed-in users have their own request limit; the log gets one line per exceeded limit', async () => {
  const cookies = [];
  for (const u of ['dave', 'erin']) cookies.push((await login('10.0.0.7', u, 'password1')).headers.get('set-cookie').split(';')[0]);
  const poll = cookie => call('/api/data', 'GET', { cookie, 'X-Forwarded-For': '10.0.0.7' }).then(r => r.status);
  let last; for (let i = 0; i < 303; i++) last = await poll(cookies[0]);
  assert.equal(last, 429);
  assert.equal(await poll(cookies[1]), 200);
  assert.equal(readFileSync(join(dir, 'audit.log'), 'utf8').split('rate_limit_exceeded').length - 1, 1);
});

test('the CSP allows the inline script by hash only', async () => {
  const res = await fetch(base + '/');
  const script = (await res.text()).match(/<script>([\s\S]*?)<\/script>/)[1];
  const src = res.headers.get('content-security-policy').match(/script-src ([^;]*)/)[1];
  assert.equal(src, `'self' 'sha256-${createHash('sha256').update(script).digest('base64')}'`);
});

test('changing a password needs the current one and ends the other sessions', async () => {
  const signIn = async (path, ip, password) => {
    const res = await post(path, ip, { username: 'grace', password });
    const cookie = res.headers.get('set-cookie').split(';')[0];
    return { cookie, 'X-Forwarded-For': ip, 'X-CSRF-Token': (await (await call('/api/me', 'GET', { cookie })).json()).csrf };
  };
  const a = await signIn('/api/register', '10.0.0.9', 'password1'), b = await signIn('/api/login', '10.0.0.10', 'password1');
  const change = (h, current, password) => call('/api/password', 'POST', h, { current, password }).then(r => r.status);
  assert.equal(await change({ ...a, 'X-CSRF-Token': '' }, 'password1', 'password2'), 403);
  assert.equal(await change(a, 'wrong', 'password2'), 400);
  assert.equal(await change(a, 'password1', 'short'), 400);
  assert.equal(await change(a, 'password1', 'password2'), 200);
  assert.equal((await call('/api/me', 'GET', a)).status, 200);
  assert.equal((await call('/api/me', 'GET', b)).status, 401);
  assert.equal((await login('10.0.0.9', 'grace', 'password1')).status, 401);
  assert.equal((await login('10.0.0.9', 'grace', 'password2')).status, 200);
  assert.equal((await call('/api/users/reset', 'POST', a, { user: 'alice' })).status, 403); // admins only
});

test('a save must be based on the newest state, and every item says when it changed', async () => {
  const res = await post('/api/register', '10.0.0.8', { username: 'frank', password: 'password1' });
  const cookie = res.headers.get('set-cookie').split(';')[0];
  const { csrf } = await (await call('/api/me', 'GET', { cookie })).json();
  const h = { cookie, 'X-CSRF-Token': csrf };
  const put = body => call('/api/data', 'PUT', h, { notebooks: [], ...body });
  const chat = (id, n) => ({ id, title: id, messages: Array.from({ length: n }, (_, i) => ({ role: 'user', content: 'm' + i, ts: i + 1 })) });
  const get = async () => (await call('/api/data', 'GET', h)).json();

  assert.equal((await put({ baseRev: 0, chats: [chat('a', 1), chat('b', 1)] })).status, 200);
  assert.equal((await put({ baseRev: 0, chats: [] })).status, 409); // another device was faster
  assert.equal((await put({ chats: [] })).status, 409); // a page from before v1.8.0
  assert.equal((await put({ baseRev: 1 })).status, 400);
  assert.equal((await get()).chats.length, 2);

  assert.equal((await put({ baseRev: 1, chats: [chat('a', 1), chat('b', 2500)] })).status, 200);
  const data = await get();
  assert.deepEqual(data.chats.map(c => [c.id, c.rev, c.messages.length]), [['a', 1, 1], ['b', 2, 2500]]);

  // more than the limit is refused, not cut off
  assert.equal((await put({ baseRev: 2, chats: Array.from({ length: 5001 }, (_, i) => chat('c' + i, 0)) })).status, 413);
  assert.equal((await get()).chats.length, 2);
  // a tab whose browser meanwhile signed in again (perhaps as someone else)
  assert.equal((await call('/api/data', 'GET', { cookie, 'X-CSRF-Token': 'f'.repeat(64) })).status, 403);
});
