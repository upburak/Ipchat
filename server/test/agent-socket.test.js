import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';

process.env.IPCHAT_DB_PATH = ':memory:';
const { db } = await import('../src/db.js');
const auth = await import('../src/auth.js');
const reg = await import('../src/host-registry.js');
const { attachSockets } = await import('../src/sockets/index.js');
const { isOnline } = await import('../src/sockets/presence.js');

const server = http.createServer(express());
const io = new Server(server);
attachSockets(io);
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const clients = [];
after(() => {
  clients.forEach((c) => c.disconnect());
  io.close();
  server.close();
});
const emit = (s, ev, payload) => new Promise((res) => s.emit(ev, payload, res));
async function open(auth_) {
  const s = connect(base, { auth: auth_, transports: ['websocket'], reconnection: false });
  clients.push(s);
  await new Promise((res, rej) => {
    s.on('connect', res);
    s.on('connect_error', rej);
  });
  return s;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const KEY = 'b'.repeat(32);

let token, userId;
beforeEach(() => {
  db.exec('DELETE FROM folder_files; DELETE FROM folder_access; DELETE FROM shared_folders; DELETE FROM sessions; DELETE FROM devices; DELETE FROM users;');
  token = auth.register('ayse', 'sifre123').token;
  userId = db.prepare("SELECT id FROM users WHERE username = 'ayse'").get().id;
});

test('ajan bağlanınca PC çevrimiçi olur, kopunca çevrimdışı; kullanıcı "çevrimiçi" sayılmaz', async () => {
  const s = await open({ token, agent: true });
  assert.equal(reg.isHostOnline(userId), true);
  assert.equal(isOnline(userId), false);
  s.disconnect();
  await wait(100);
  assert.equal(reg.isHostOnline(userId), false);
});

test('geçersiz belirteçle ajan bağlanamaz', async () => {
  await assert.rejects(open({ token: 'x', agent: true }));
});

test('agent:hello klasörleri kaydeder (yinelenmez), agent:unshare kaldırır', async () => {
  const s = await open({ token, agent: true });
  const r = await emit(s, 'agent:hello', { folders: [{ key: KEY, name: 'Taramalar' }] });
  assert.equal(r.ok, true);
  assert.equal(r.folders[0].key, KEY);
  await emit(s, 'agent:hello', { folders: [{ key: KEY, name: 'Taramalar' }] });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM shared_folders').get().n, 1);
  assert.equal((await emit(s, 'agent:hello', { folders: 'x' })).ok, false);
  assert.equal((await emit(s, 'agent:share', { key: 'kisa', name: 'a' })).ok, false);
  await emit(s, 'agent:unshare', { key: KEY });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM shared_folders').get().n, 0);
});

test('hostRequest soket üzerinden ajana gider ve yanıt döner; ajan hata dönerse 502', async () => {
  const s = await open({ token, agent: true });
  s.on('host:list', (p, ack) => ack({ files: [{ name: 'a.txt', size: 3 }], key: p.key }));
  s.on('host:delete', (p, ack) => ack({ error: 'yok' }));
  assert.deepEqual((await reg.hostRequest(userId, 'host:list', { key: KEY })).files, [{ name: 'a.txt', size: 3 }]);
  await assert.rejects(reg.hostRequest(userId, 'host:delete', { key: KEY, name: 'a' }), (e) => e.status === 502);
});

test('bir kullanıcının ajanı başkasının klasörünü kaydedemez/silemez', async () => {
  auth.register('veli', 'sifre123');
  db.prepare("UPDATE users SET status = 'active' WHERE username = 'veli'").run();
  const other = auth.login('veli', 'sifre123').token;
  const a = await open({ token, agent: true });
  const v = await open({ token: other, agent: true });
  await emit(a, 'agent:share', { key: KEY, name: 'Taramalar' });
  await emit(v, 'agent:unshare', { key: KEY });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM shared_folders').get().n, 1);
});

// Güvenlik incelemesi O1: hesap kapatılınca/silinince ajan soketi kopmalı, PC klasörü çevrimdışı olmalı.
async function activeUser(name) {
  auth.register(name, 'sifre123');
  db.prepare("UPDATE users SET status = 'active' WHERE username = ?").run(name);
  return { token: auth.login(name, 'sifre123').token, id: db.prepare('SELECT id FROM users WHERE username = ?').get(name).id };
}
for (const action of ['disable', 'delete']) {
  test(`güvenlik: hesap ${action} edilince ajan soketi kopar, PC çevrimdışı olur`, async () => {
    const { applyAction } = await import('../src/admin.js');
    const v = await activeUser('veli');
    const s = await open({ token: v.token, agent: true });
    assert.equal(reg.isHostOnline(v.id), true);
    applyAction(userId, v.id, action, io);
    await wait(150);
    assert.equal(s.connected, false);
    assert.equal(reg.isHostOnline(v.id), false);
  });
}

test('güvenlik: kapalı hesabın açık kalmış ajanı klasör paylaşamaz', async () => {
  const v = await activeUser('veli');
  const s = await open({ token: v.token, agent: true });
  db.prepare("UPDATE users SET status = 'disabled' WHERE id = ?").run(v.id);
  assert.equal((await emit(s, 'agent:share', { key: KEY, name: 'Yeni' })).ok, false);
  assert.equal((await emit(s, 'agent:hello', { folders: [{ key: KEY, name: 'Yeni' }] })).ok, false);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM shared_folders').get().n, 0);
});

// O2: kullanıcı başına en çok 20 PC klasörü.
test('güvenlik: bir kullanıcı en çok 20 PC klasörü paylaşabilir; 21. anlamlı hatayla reddedilir', async () => {
  const s = await open({ token, agent: true });
  const key = (i) => i.toString(16).padStart(32, '0');
  for (let i = 0; i < 20; i++) assert.equal((await emit(s, 'agent:share', { key: key(i), name: 'Ödevler' })).ok, true);
  const r = await emit(s, 'agent:share', { key: key(20), name: 'Ödevler' });
  assert.equal(r.ok, false);
  assert.match(r.error, /en çok 20/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM shared_folders').get().n, 20);
  // Zaten paylaşılmış klasörü yeniden bildirmek sınıra takılmaz.
  assert.equal((await emit(s, 'agent:share', { key: key(3), name: 'Ödevler' })).ok, true);
});
