import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-delete-'));
const uploadsDir = path.join(tmp, 'uploads');
process.env.IPCHAT_DB_PATH = ':memory:';
process.env.IPCHAT_DATA_DIR = tmp;
process.env.IPCHAT_UPLOADS_DIR = uploadsDir;

const { db } = await import('../src/db.js');
const auth = await import('../src/auth.js');
const { attachSockets } = await import('../src/sockets/index.js');
const { authRouter } = await import('../src/routes/auth.js');
const { createAdminRouter } = await import('../src/routes/admin.js');
const { createProfileRouter } = await import('../src/routes/profile.js');
const { messagesRouter } = await import('../src/routes/messages.js');
const { unreadRouter } = await import('../src/routes/unread.js');
const { resetAdmin } = await import('../src/resetAdmin.js');

const app = express();
app.use(express.json());
const server = http.createServer(app);
const io = new Server(server);
attachSockets(io);
app.use('/api', authRouter);
app.use('/api', createAdminRouter(io));
app.use('/api', createProfileRouter(io));
app.use('/api', messagesRouter);
app.use('/api', unreadRouter);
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
  await new Promise((res, rej) => {
    s.on('connect', res);
    s.on('connect_error', rej);
  });
  return s;
}
const emit = (s, ev, payload) => new Promise((res) => s.emit(ev, payload, res));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const del = (token, id) => call('POST', `/api/admin/users/${id}/delete`, token);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), crypto.randomBytes(64)]);
async function postAvatar(token) {
  const form = new FormData();
  form.append('file', new Blob([PNG], { type: 'image/png' }), 'x.png');
  const res = await fetch(`${base}/api/profile/avatar`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  return res.json();
}
const urow = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
const count = (sql, ...p) => db.prepare(sql).get(...p).n;

let admin, b, c;
beforeEach(() => {
  db.exec('DELETE FROM read_state; DELETE FROM messages; DELETE FROM group_members; DELETE FROM groups; DELETE FROM sessions; DELETE FROM devices; DELETE FROM users;');
  fs.rmSync(path.join(uploadsDir, 'avatars'), { recursive: true, force: true });
  auth.register('yonetici', 'sifre123');
  auth.register('ali', 'sifre123');
  auth.register('veli', 'sifre123');
  db.prepare("UPDATE users SET status = 'active' WHERE username IN ('ali', 'veli')").run();
  admin = auth.login('yonetici', 'sifre123');
  b = auth.login('ali', 'sifre123');
  c = auth.login('veli', 'sifre123');
});

test('delete turns the account into a tombstone and wipes credentials, profile, sessions, devices, memberships', async () => {
  await call('PATCH', '/api/profile', b.token, { displayName: 'Ali Hoca', title: 'Öğretmen' });
  const up = await postAvatar(b.token);
  auth.setPin(b.userId, '1234');
  const sc = await open(c.token);
  const g = await emit(sc, 'group:create', { name: 'Grup', memberUserIds: [b.userId] });
  db.prepare("INSERT INTO read_state (user_id, kind, peer_id, last_read_id) VALUES (?, 'user', ?, 1)").run(b.userId, c.userId);
  const file = path.join(uploadsDir, 'avatars', path.basename(up.avatarUrl));
  assert.ok(fs.existsSync(file));

  const r = await del(admin.token, b.userId);
  assert.equal(r.status, 200);
  const u = urow(b.userId);
  assert.equal(u.status, 'deleted');
  assert.equal(u.password_hash, '');
  assert.equal(u.pin_hash, null);
  assert.equal(u.display_name, null);
  assert.equal(u.title, null);
  assert.equal(u.avatar_url, null);
  assert.equal(u.username, `silinmis-${b.userId}`);
  assert.equal(u.is_admin, 0);
  assert.equal(fs.existsSync(file), false, 'avatar dosyası silinmeli');
  assert.equal(count('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?', b.userId), 0);
  assert.equal(count('SELECT COUNT(*) AS n FROM devices WHERE user_id = ?', b.userId), 0);
  assert.equal(count('SELECT COUNT(*) AS n FROM group_members WHERE user_id = ?', b.userId), 0);
  assert.equal(count('SELECT COUNT(*) AS n FROM read_state WHERE user_id = ?', b.userId), 0);
  assert.equal(auth.verifySession(b.token), null);
  assert.ok(g.group); // kurucu (veli) grubu ve üyeliği durur
  assert.equal(count('SELECT COUNT(*) AS n FROM groups'), 1);
  assert.equal(count('SELECT COUNT(*) AS n FROM group_members WHERE user_id = ?', c.userId), 1);
});

test('every account state can be deleted: pending, rejected, disabled, active', async () => {
  const pending = auth.register('p1', 'sifre123').userId;
  const rejected = auth.register('p2', 'sifre123').userId;
  db.prepare("UPDATE users SET status = 'rejected' WHERE id = ?").run(rejected);
  const disabled = auth.register('p3', 'sifre123').userId;
  db.prepare("UPDATE users SET status = 'disabled' WHERE id = ?").run(disabled);
  for (const id of [pending, rejected, disabled, c.userId]) {
    assert.equal((await del(admin.token, id)).status, 200, `id ${id}`);
    assert.equal(urow(id).status, 'deleted');
  }
});

test('guards: not yourself, not the last admin, not an account that is still an admin; ordinary users get 403', async () => {
  const self = await del(admin.token, admin.userId);
  assert.equal(self.status, 400);
  assert.match(self.body.error, /Kendi hesabını/);
  assert.equal(urow(admin.userId).status, 'active');

  // Tek yönetici: başka yönetici yok, kendisi de silinemez.
  db.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').run(b.userId);
  // İki yönetici var: diğeri yönetici olduğu için önce yöneticilikten alınmalı.
  const other = await del(admin.token, b.userId);
  assert.equal(other.status, 400);
  assert.match(other.body.error, /yönetici/i);
  assert.equal(urow(b.userId).status, 'active');
  assert.equal((await call('POST', `/api/admin/users/${b.userId}/demote`, admin.token)).status, 200);
  assert.equal((await del(admin.token, b.userId)).status, 200);

  assert.equal((await del(c.token, admin.userId)).status, 403);
  assert.equal(urow(admin.userId).status, 'active');
});

test('the last active admin cannot be deleted even by a disabled-admin trick', async () => {
  // Yalnızca bir etkin yönetici var; "ikinci yönetici" kapalı (disabled) ve sayılmaz.
  db.prepare("UPDATE users SET is_admin = 1, status = 'disabled' WHERE id = ?").run(b.userId);
  const r = await del(admin.token, admin.userId);
  assert.equal(r.status, 400);
  assert.equal(urow(admin.userId).status, 'active');
});

test('unknown id is 404; deleting twice and acting on a tombstone is refused', async () => {
  assert.equal((await del(admin.token, 99999)).status, 404);
  assert.equal((await del(admin.token, b.userId)).status, 200);
  assert.equal((await del(admin.token, b.userId)).status, 400);
  for (const action of ['approve', 'enable', 'disable', 'reject', 'promote', 'demote']) {
    const r = await call('POST', `/api/admin/users/${b.userId}/${action}`, admin.token);
    assert.equal(r.status, 400, action);
  }
  assert.equal(urow(b.userId).status, 'deleted');
});

test('connected sockets of the deleted user are dropped', async () => {
  const sb = await open(b.token);
  const dropped = new Promise((res) => sb.once('disconnect', res));
  await del(admin.token, b.userId);
  await Promise.race([dropped, wait(2000).then(() => assert.fail('soket düşmedi'))]);
  assert.equal(sb.connected, false);
});

test('the login name can be registered again (new account, new id) and the tombstone cannot log in', async () => {
  await del(admin.token, b.userId);
  const again = auth.register('ali', 'baska-sifre');
  assert.equal(again.status, 'pending');
  assert.notEqual(again.userId, b.userId);
  assert.throws(() => auth.login('ali', 'sifre123'), /Giriş yapılamadı/);
  for (const pw of ['sifre123', '', 'silinmis', 'x']) {
    assert.throws(() => auth.login(`silinmis-${b.userId}`, pw), /Giriş yapılamadı/);
  }
  assert.throws(() => auth.register(`silinmis-${b.userId}`, 'sifre123'), /zaten alınmış/);
});

test('tombstone name collision: an existing "silinmis-<id>" account does not break delete', async () => {
  db.prepare("UPDATE users SET username = ? WHERE id = ?").run(`silinmis-${b.userId}`, c.userId);
  const r = await del(admin.token, b.userId);
  assert.equal(r.status, 200);
  const name = urow(b.userId).username;
  assert.match(name, new RegExp(`^silinmis-${b.userId}-[0-9a-f]+$`));
  assert.equal(urow(c.userId).username, `silinmis-${b.userId}`);
});

test('messages stay; nobody can message the deleted account (user recipient is checked as active)', async () => {
  const sb = await open(b.token);
  const sc = await open(c.token);
  const sent = await emit(sb, 'message:send', { recipientType: 'user', recipientId: c.userId, body: 'merhaba' });
  assert.ok(sent.message);
  await del(admin.token, b.userId);
  assert.equal(count('SELECT COUNT(*) AS n FROM messages WHERE sender_id = ?', b.userId), 1);
  const toGhost = await emit(sc, 'message:send', { recipientType: 'user', recipientId: b.userId, body: 'orada mısın' });
  assert.equal(toGhost.error, 'Alıcı bulunamadı');
  assert.equal(count('SELECT COUNT(*) AS n FROM messages WHERE recipient_id = ? AND recipient_type = ?', b.userId, 'user'), 0);
  // Kalan kişi eski konuşmayı hâlâ okuyabilir (web gönderen adını /api/people'dan çözer).
  const hist = await call('GET', `/api/messages?withUser=${b.userId}`, c.token);
  assert.equal(hist.status, 200);
  assert.deepEqual(hist.body.map((m) => m.body), ['merhaba']);
});

test('deleted user is hidden from /users, /admin/users, pending summary, group members; /people marks it deleted', async () => {
  const sc = await open(c.token);
  const g = await emit(sc, 'group:create', { name: 'Grup', memberUserIds: [b.userId] });
  assert.equal(g.group.members.length, 2);
  const pend = auth.register('bekleyen', 'sifre123').userId;
  await call('PATCH', '/api/profile', b.token, { displayName: 'Ali Hoca' });

  await del(admin.token, b.userId);
  await del(admin.token, pend);

  const users = (await call('GET', '/api/users', c.token)).body;
  assert.deepEqual(users.map((u) => u.username), ['yonetici']);
  const adm = (await call('GET', '/api/admin/users', admin.token)).body;
  assert.deepEqual(adm.map((u) => u.username).sort(), ['veli', 'yonetici']);
  const pc = (await call('GET', '/api/admin/pending-count', admin.token)).body;
  assert.equal(pc.count, 0);
  const groups = (await call('GET', '/api/groups', c.token)).body;
  assert.deepEqual(groups[0].members.map((m) => m.username), ['veli']);

  const people = (await call('GET', '/api/people', c.token)).body;
  const ghost = people.find((p) => p.id === b.userId);
  assert.deepEqual(ghost, { id: b.userId, username: null, displayName: null, title: null, avatarUrl: null, deleted: true });
  assert.ok(!JSON.stringify(people).includes('silinmis-'), 'mezar taşı adı sızmamalı');
});

test('deleted pending/rejected accounts appear in /people only as anonymous tombstones', async () => {
  const pend = auth.register('bekleyen', 'sifre123').userId;
  await del(admin.token, pend);
  const people = (await call('GET', '/api/people', c.token)).body;
  const row = people.find((p) => p.id === pend);
  assert.deepEqual(row, { id: pend, username: null, displayName: null, title: null, avatarUrl: null, deleted: true });
});

test('unread counts ignore the deleted sender and the deleted user cannot be marked as a peer', async () => {
  const sb = await open(b.token);
  await emit(sb, 'message:send', { recipientType: 'user', recipientId: c.userId, body: 'selam' });
  assert.equal((await call('GET', '/api/unread', c.token)).body[`user:${b.userId}`], 1);
  await del(admin.token, b.userId);
  assert.deepEqual((await call('GET', '/api/unread', c.token)).body, {});
  assert.equal((await call('POST', '/api/read', c.token, { type: 'user', id: b.userId })).status, 404);
});

test('group:create / addMembers refuse a deleted user', async () => {
  await del(admin.token, b.userId);
  const sc = await open(c.token);
  const created = await emit(sc, 'group:create', { name: 'G', memberUserIds: [b.userId] });
  assert.ok(created.error);
  const ok = await emit(sc, 'group:create', { name: 'G', memberUserIds: [] });
  const add = await emit(sc, 'group:addMembers', { groupId: ok.group.id, userIds: [b.userId] });
  assert.ok(add.error);
  assert.equal(count('SELECT COUNT(*) AS n FROM group_members WHERE user_id = ?', b.userId), 0);
});

test('profile of a deleted account cannot be edited by the admin (404)', async () => {
  await del(admin.token, b.userId);
  assert.equal((await call('PATCH', `/api/admin/users/${b.userId}/profile`, admin.token, { displayName: 'x' })).status, 404);
  assert.equal((await call('DELETE', `/api/admin/users/${b.userId}/avatar`, admin.token)).status, 404);
  assert.equal(urow(b.userId).display_name, null);
});

test('delete broadcasts profile:updated {deleted:true} and group:updated to remaining group members', async () => {
  const sc = await open(c.token);
  const g = await emit(sc, 'group:create', { name: 'Grup', memberUserIds: [b.userId] });
  const profile = new Promise((res) => sc.once('profile:updated', res));
  const updated = new Promise((res) => sc.once('group:updated', res));
  await del(admin.token, b.userId);
  assert.deepEqual(await profile, { id: b.userId, displayName: null, title: null, avatarUrl: null, deleted: true });
  const gu = await updated;
  assert.equal(gu.group.id, g.group.id);
  assert.deepEqual(gu.members.map((m) => m.id), [c.userId]);
});

test('reset-admin script logic refuses a deleted account', async () => {
  await del(admin.token, b.userId);
  assert.throws(() => resetAdmin(db, `silinmis-${b.userId}`, 'yenisifre'), /silinmiş/i);
  assert.equal(urow(b.userId).status, 'deleted');
});
