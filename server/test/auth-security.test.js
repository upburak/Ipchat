import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';

process.env.IPCHAT_DB_PATH = ':memory:';
const { db } = await import('../src/db.js');
const auth = await import('../src/auth.js');
const { authRouter } = await import('../src/routes/auth.js');
const { resetLimits } = await import('../src/rate-limit.js');
const { errorHandler } = await import('../src/errors.js');

const app = express();
app.use(express.json());
app.use('/api', authRouter);
app.get('/boom', () => {
  throw new Error('gizli ayrinti C:\\Users\\okul\\server\\x.js');
});
app.use(errorHandler);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => server.close());

beforeEach(() => {
  db.exec('DELETE FROM sessions; DELETE FROM devices; DELETE FROM users;');
  resetLimits();
});

const post = (url, body, token) =>
  fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });

test('art arda yanlış şifre denemesi geçici olarak engellenir (429), doğru şifre bile geçmez', async () => {
  auth.register('ilk', 'sifre123');
  for (let i = 0; i < 10; i++) assert.equal((await post('/api/login', { username: 'ilk', password: 'yanlis' })).status, 400);
  const blocked = await post('/api/login', { username: 'ilk', password: 'sifre123' });
  assert.equal(blocked.status, 429);
  assert.match((await blocked.json()).error, /Çok fazla deneme/);
});

test('başarılı giriş yanlış deneme sayacını sıfırlar', async () => {
  auth.register('ilk', 'sifre123');
  for (let i = 0; i < 9; i++) await post('/api/login', { username: 'ilk', password: 'yanlis' });
  assert.equal((await post('/api/login', { username: 'ilk', password: 'sifre123' })).status, 200);
  for (let i = 0; i < 9; i++) assert.equal((await post('/api/login', { username: 'ilk', password: 'yanlis' })).status, 400);
});

test('PIN girişi de aynı sınıra tabidir', async () => {
  for (let i = 0; i < 10; i++) await post('/api/login-pin', { deviceToken: 'yok', pin: '1234' });
  assert.equal((await post('/api/login-pin', { deviceToken: 'yok', pin: '1234' })).status, 429);
});

test('kayıt denemeleri bir IP için sınırlanır', async () => {
  for (let i = 0; i < 10; i++) assert.equal((await post('/api/register', { username: `k${i}`, password: 'sifre123' })).status, 200);
  assert.equal((await post('/api/register', { username: 'k99', password: 'sifre123' })).status, 429);
});

test('30 günden eski oturum geçersizdir ve silinir', () => {
  const { token, userId } = auth.register('ilk', 'sifre123');
  assert.ok(auth.verifySession(token));
  db.prepare("UPDATE sessions SET created_at = datetime('now', '-31 days') WHERE token = ?").run(token);
  assert.equal(auth.verifySession(token), null);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?').get(userId).n, 0);
});

test('POST /api/logout oturumu sunucuda bitirir', async () => {
  const { token } = auth.register('ilk', 'sifre123');
  assert.equal((await post('/api/logout', {}, token)).status, 200);
  assert.equal(auth.verifySession(token), null);
  assert.equal((await post('/api/logout', {})).status, 401);
});

test('beklenmeyen hata yığın izi ve dosya yolu sızdırmaz', async () => {
  const res = await fetch(base + '/boom');
  const text = await res.text();
  assert.equal(res.status, 500);
  assert.doesNotMatch(text, /okul|x\.js|at /);
});

test('istemci hataları (bozuk JSON) 400 ile genel mesaj verir', async () => {
  const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bozuk' });
  assert.equal(res.status, 400);
  assert.doesNotMatch(await res.text(), /Unexpected|JSON at/);
});
