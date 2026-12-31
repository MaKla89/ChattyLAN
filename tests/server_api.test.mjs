import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Runs the real server.js the way the README does (plain `node server.js`)
const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'server.js');
const OLD = 'a'.repeat(64); // a session saved before CSRF tokens existed
let dir, proc, base;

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
  writeFileSync(join(dir, 'sessions.json'), JSON.stringify({ [OLD]: { user: 'alice', exp: Date.now() + 3600e3 } }));
  const port = await freePort();
  base = 'http://127.0.0.1:' + port;
  proc = spawn(process.execPath, [SERVER], {
    env: { ...process.env, PORT: port, HOST: '127.0.0.1', DATA_DIR: dir, DATA_KEY: '', INITIAL_USER: '' },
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
    chats: [{ id: 'c', priority: true }],
    notebooks: [{ id: 'n', summary: 'now', summaryHistory, coveredPriority: ['c'] }],
  });
  assert.equal(saved.status, 200);
  const data = await (await call('/api/data', 'GET')).json();
  assert.deepEqual(data.notebooks[0].summaryHistory, summaryHistory);
  assert.deepEqual(data.notebooks[0].coveredPriority, ['c']);
  assert.equal(data.chats[0].priority, true);

  assert.equal((await call('/api/logout', 'POST', h)).status, 200);
  assert.equal((await call('/api/me', 'GET')).status, 401);
});
