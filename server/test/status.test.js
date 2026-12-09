import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';
import { DatabaseSync } from 'node:sqlite';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-status-'));
process.env.IPCHAT_DB_PATH = ':memory:';
process.env.IPCHAT_DATA_DIR = tmp;
process.env.IPCHAT_UPLOADS_DIR = path.join(tmp, 'uploads');

const { db } = await import('../src/db.js');
const auth = await import('../src/auth.js');
const { migrate } = await import('../src/migrate.js');
const st = await import('../src/status.js');
const { attachSockets } = await import('../src/sockets/index.js');
const { authRouter } = await import('../src/routes/auth.js');
const { createProfileRouter } = await import('../src/routes/profile.js');
const { messagesRouter } = await import('../src/routes/messages.js');

const app = express();
app.use(express.json());
const server = http.createServer(app);
const io = new Server(server);
attachSockets(io);
app.use('/api', authRouter);
app.use('/api', createProfileRouter(io));
app.use('/api', messagesRouter);
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const clients = [];
after(() => {
  clients.forEach((c) => c.disconnect());
  io.close();
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

async function call(method, url, token, body) {
  const res = await fetch(base + url, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
async function open(token) {
  const s = connect(base, { auth: { token }, transports: ['websocket'] });
  clients.push(s);
  await new Promise((res, rej) => { s.on('connect', res); s.on('connect_error', rej); });
  return s;
}

let a, b;
beforeEach(() => {
  db.exec('DELETE FROM messages; DELETE FROM group_members; DELETE FROM groups; DELETE FROM sessions; DELETE FROM devices; DELETE FROM users;');
  auth.register('yonetici', 'sifre123');
  auth.register('ali', 'sifre123');
  auth.register('veli', 'sifre123');
  db.prepare("UPDATE users SET status = 'active' WHERE username IN ('ali', 'veli')").run();
  a = auth.login('ali', 'sifre123');
  b = auth.login('veli', 'sifre123');
});

test('migrate adds status columns, keeps data, is idempotent', () => {
  const old = new DatabaseSync(':memory:');
  old.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, pin_hash TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending','rejected','disabled')), is_admin INTEGER NOT NULL DEFAULT 0);`);
  old.prepare("INSERT INTO users (username, password_hash) VALUES ('ali', 'h')").run();
  migrate(old);
  migrate(old);
  const cols = old.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  for (const c of ['status_key', 'status_text', 'status_day']) assert.ok(cols.includes(c), c);
  assert.equal(old.prepare('SELECT username FROM users').get().username, 'ali');
});

test('effectiveStatus: today keeps, other day falls back to default', () => {
  const row = { status_key: 'derste', status_text: 'x', status_day: '2026-12-09' };
  assert.deepEqual(st.effectiveStatus(row, '2026-12-09'), { statusKey: 'derste', statusText: 'x' });
  assert.deepEqual(st.effectiveStatus(row, '2026-12-10'), { statusKey: 'cevrimici', statusText: '' });
  assert.deepEqual(st.effectiveStatus({}, '2026-12-10'), { statusKey: 'cevrimici', statusText: '' });
  assert.equal(st.localDay(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('PUT /profile/status needs a session', async () => {
  assert.equal((await call('PUT', '/api/profile/status', null, { key: 'derste' })).status, 401);
});

test('PUT /profile/status validates key and text, cleans text', async () => {
  assert.equal((await call('PUT', '/api/profile/status', a.token, { key: 'uyuyor' })).status, 400);
  assert.equal((await call('PUT', '/api/profile/status', a.token, {})).status, 400);
  assert.equal((await call('PUT', '/api/profile/status', a.token, { key: 'derste', text: 5 })).status, 400);
  assert.equal((await call('PUT', '/api/profile/status', a.token, { key: 'derste', text: 'a'.repeat(41) })).status, 400);
  assert.equal((await call('PUT', '/api/profile/status', a.token, { key: 'derste', text: '😀'.repeat(40) })).status, 200);
  const r = await call('PUT', '/api/profile/status', a.token, { key: 'mesgul', text: '  14:00​\n dönerim\u0007 ' });
  assert.deepEqual(r.body, { statusKey: 'mesgul', statusText: '14:00 dönerim' });
});

test('cevrimici clears the status', async () => {
  await call('PUT', '/api/profile/status', a.token, { key: 'okulda', text: 'x' });
  const r = await call('PUT', '/api/profile/status', a.token, { key: 'cevrimici', text: 'yok say' });
  assert.deepEqual(r.body, { statusKey: 'cevrimici', statusText: '' });
  assert.equal(db.prepare('SELECT status_key FROM users WHERE id = ?').get(a.userId).status_key, null);
});

test('/users and /people show effective status; stale day shows default', async () => {
  await call('PUT', '/api/profile/status', a.token, { key: 'toplantida', text: 'zoom' });
  const u = (await call('GET', '/api/users', b.token)).body.find((x) => x.id === a.userId);
  assert.equal(u.statusKey, 'toplantida');
  assert.equal(u.statusText, 'zoom');
  const p = (await call('GET', '/api/people', b.token)).body.find((x) => x.id === a.userId);
  assert.equal(p.statusKey, 'toplantida');
  db.prepare("UPDATE users SET status_day = '2000-01-01' WHERE id = ?").run(a.userId);
  const u2 = (await call('GET', '/api/users', b.token)).body.find((x) => x.id === a.userId);
  assert.deepEqual([u2.statusKey, u2.statusText], ['cevrimici', '']);
});

test('user:status event is emitted on change', async () => {
  const s = await open(b.token);
  const got = new Promise((res) => s.once('user:status', res));
  await call('PUT', '/api/profile/status', a.token, { key: 'disarida', text: 'ögle' });
  assert.deepEqual(await got, { userId: a.userId, statusKey: 'disarida', statusText: 'ögle' });
});

test('deleted user carries and accepts no status', async () => {
  st.setStatus(a.userId, { key: 'derste' });
  db.prepare("UPDATE users SET status = 'deleted', username = 'silinmis-1' WHERE id = ?").run(a.userId);
  assert.equal(st.statusOf(a.userId), null);
  assert.throws(() => st.setStatus(a.userId, { key: 'derste' }), /bulunamadı/);
  const p = (await call('GET', '/api/people', b.token)).body.find((x) => x.id === a.userId);
  assert.equal(p.deleted, true);
  assert.equal('statusKey' in p, false);
  assert.ok(!(await call('GET', '/api/users', b.token)).body.some((x) => x.id === a.userId));
});

test('clearStaleStatuses clears old days and returns changed ids', () => {
  st.setStatus(a.userId, { key: 'derste' }, '2026-12-09');
  st.setStatus(b.userId, { key: 'okulda' }, '2026-12-10');
  assert.deepEqual(st.clearStaleStatuses('2026-12-10'), [a.userId]);
  assert.equal(db.prepare('SELECT status_key FROM users WHERE id = ?').get(a.userId).status_key, null);
  assert.equal(st.statusOf(b.userId, '2026-12-10').statusKey, 'okulda');
});

test('midnight timer broadcasts cleared users and stops cleanly', async () => {
  st.setStatus(a.userId, { key: 'derste' }, '2000-01-01');
  const s = await open(b.token);
  const got = new Promise((res) => s.once('user:status', res));
  const t0 = new Date();
  const stop = st.startMidnightTimer(io, () => new Date(t0.getFullYear(), t0.getMonth(), t0.getDate(), 23, 59, 59, 500));
  assert.deepEqual(await got, { userId: a.userId, statusKey: 'cevrimici', statusText: '' });
  stop();
});

test('/me kendi etkin durumunu da dondurur (yeniden acinca gorunsun)', async () => {
  let r = await call('GET', '/api/me', a.token);
  assert.equal(r.body.statusKey, 'cevrimici');
  await call('PUT', '/api/profile/status', a.token, { key: 'derste', text: 'ders var' });
  r = await call('GET', '/api/me', a.token);
  assert.equal(r.body.statusKey, 'derste');
  assert.equal(r.body.statusText, 'ders var');
});
