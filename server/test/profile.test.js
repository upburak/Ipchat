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

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-profile-'));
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
const { uploadRouter } = await import('../src/routes/upload.js');
const { uploadsStatic } = await import('../src/uploads.js');

const app = express();
app.use(express.json());
app.use('/uploads', uploadsStatic);
const server = http.createServer(app);
const io = new Server(server);
attachSockets(io);
app.use('/api', authRouter);
app.use('/api', createAdminRouter(io));
app.use('/api', createProfileRouter(io));
app.use('/api', messagesRouter);
app.use('/api', uploadRouter);
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const clients = [];
after(() => {
  clients.forEach((c) => c.disconnect());
  io.close();
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const avatarsDir = path.join(uploadsDir, 'avatars');
const avatarFiles = () => (fs.existsSync(avatarsDir) ? fs.readdirSync(avatarsDir).sort() : []);

async function call(method, url, token, body) {
  const res = await fetch(base + url, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
async function postAvatar(token, bytes, { name = 'x.png', type = 'image/png', field = 'file' } = {}) {
  const form = new FormData();
  if (bytes) form.append(field, new Blob([bytes], { type }), name);
  const res = await fetch(`${base}/api/profile/avatar`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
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

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const png = (n = 200) => Buffer.concat([PNG_SIG, crypto.randomBytes(n)]);
const jpg = (n = 200) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(n)]);
const webp = (n = 200) => Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBP'), crypto.randomBytes(n)]);

let admin, b, c;
beforeEach(() => {
  db.exec('DELETE FROM messages; DELETE FROM group_members; DELETE FROM groups; DELETE FROM sessions; DELETE FROM devices; DELETE FROM users;');
  fs.rmSync(avatarsDir, { recursive: true, force: true });
  auth.register('yonetici', 'sifre123');
  auth.register('ali', 'sifre123');
  auth.register('veli', 'sifre123');
  db.prepare("UPDATE users SET status = 'active' WHERE username IN ('ali', 'veli')").run();
  admin = auth.login('yonetici', 'sifre123');
  b = auth.login('ali', 'sifre123');
  c = auth.login('veli', 'sifre123');
});

const row = (id) => db.prepare('SELECT display_name, title, avatar_url FROM users WHERE id = ?').get(id);

// ---- PATCH /api/profile ----

test('PATCH /profile sets displayName and title and returns the profile', async () => {
  const r = await call('PATCH', '/api/profile', b.token, { displayName: 'Ali Hoca', title: 'Matematik Öğretmeni' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { id: b.userId, username: 'ali', displayName: 'Ali Hoca', title: 'Matematik Öğretmeni', avatarUrl: null });
  assert.deepEqual({ ...row(b.userId) }, { display_name: 'Ali Hoca', title: 'Matematik Öğretmeni', avatar_url: null });
});

test('PATCH /profile requires a session', async () => {
  assert.equal((await call('PATCH', '/api/profile', null, { displayName: 'x' })).status, 401);
});

test('PATCH /profile cleans text: trims, drops control/format characters', async () => {
  const r = await call('PATCH', '/api/profile', b.token, { displayName: '  Ali​‮\n Yılmaz\t ', title: ' \u0007Müdür  ' });
  assert.equal(r.status, 200);
  assert.equal(r.body.displayName, 'Ali Yılmaz');
  assert.equal(r.body.title, 'Müdür');
});

test('PATCH /profile limits: displayName 40 code points ok, 41 refused; title 40 ok, 41 refused', async () => {
  const ok = await call('PATCH', '/api/profile', b.token, { displayName: 'a'.repeat(40), title: '😀'.repeat(40) });
  assert.equal(ok.status, 200);
  assert.equal([...ok.body.title].length, 40);
  const longName = await call('PATCH', '/api/profile', b.token, { displayName: 'a'.repeat(41) });
  assert.equal(longName.status, 400);
  assert.match(longName.body.error, /40/);
  const longTitle = await call('PATCH', '/api/profile', b.token, { title: 'b'.repeat(41) });
  assert.equal(longTitle.status, 400);
  assert.equal(row(b.userId).display_name, 'a'.repeat(40)); // başarısız istek hiçbir şeyi değiştirmedi
});

test('PATCH /profile: empty displayName or title goes back to NULL; absent field is untouched', async () => {
  await call('PATCH', '/api/profile', b.token, { displayName: 'Ali Hoca', title: 'Öğretmen' });
  const onlyTitle = await call('PATCH', '/api/profile', b.token, { title: '' });
  assert.equal(onlyTitle.body.displayName, 'Ali Hoca');
  assert.equal(onlyTitle.body.title, null);
  const blank = await call('PATCH', '/api/profile', b.token, { displayName: ' ​ ' });
  assert.equal(blank.status, 200);
  assert.equal(blank.body.displayName, null);
  assert.equal(row(b.userId).display_name, null);
  assert.equal((await call('PATCH', '/api/profile', b.token, { displayName: null })).status, 200);
});

test('PATCH /profile rejects non-string values and an empty body', async () => {
  for (const body of [{ displayName: 5 }, { displayName: {} }, { title: ['x'] }, { displayName: true }, {}, null]) {
    const r = await call('PATCH', '/api/profile', b.token, body ?? undefined);
    assert.equal(r.status, 400, JSON.stringify(body));
  }
});

test('PATCH /profile edits only the caller (a forged id/username in the body is ignored)', async () => {
  const r = await call('PATCH', '/api/profile', b.token, { id: c.userId, userId: c.userId, username: 'hacker', displayName: 'Ben' });
  assert.equal(r.status, 200);
  assert.equal(row(c.userId).display_name, null);
  assert.equal(db.prepare('SELECT username FROM users WHERE id = ?').get(b.userId).username, 'ali');
});

test('displayName is not unique (two users can share one)', async () => {
  assert.equal((await call('PATCH', '/api/profile', b.token, { displayName: 'Ayşe' })).status, 200);
  assert.equal((await call('PATCH', '/api/profile', c.token, { displayName: 'Ayşe' })).status, 200);
});

// ---- avatar ----

test('POST /profile/avatar stores JPEG, PNG and WebP by magic bytes under uploads/avatars with a random name', async () => {
  for (const [bytes, ext] of [[jpg(), 'jpg'], [png(), 'png'], [webp(), 'webp']]) {
    const r = await postAvatar(b.token, bytes, { name: 'x.bin', type: 'application/octet-stream' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.match(r.body.avatarUrl, new RegExp(`^/uploads/avatars/[0-9a-f]{32}\\.${ext}$`));
    assert.equal(row(b.userId).avatar_url, r.body.avatarUrl);
    assert.deepEqual(fs.readFileSync(path.join(avatarsDir, path.basename(r.body.avatarUrl))), bytes);
    assert.equal(r.body.id, b.userId);
  }
});

test('avatar: fake image (text file named .jpg with image/jpeg) is refused and nothing is written', async () => {
  const r = await postAvatar(b.token, Buffer.from('bu bir resim degil, duz metin'), { name: 'sahte.jpg', type: 'image/jpeg' });
  assert.equal(r.status, 400);
  assert.deepEqual(avatarFiles(), []);
  assert.equal(row(b.userId).avatar_url, null);
});

test('avatar: GIF, SVG, HTML and truncated signatures are refused', async () => {
  const cases = [
    Buffer.from('GIF89a' + 'x'.repeat(50)),
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
    Buffer.from('<html><script>1</script></html>'),
    PNG_SIG.subarray(0, 5),
    Buffer.from([0xff, 0xd8]),
    Buffer.from('RIFF....WAVE' + 'x'.repeat(20)), // RIFF ama WEBP değil
    Buffer.alloc(0),
  ];
  for (const bytes of cases) {
    const r = await postAvatar(b.token, bytes, { name: 'x.png', type: 'image/png' });
    assert.equal(r.status, 400, bytes.subarray(0, 12).toString('latin1'));
  }
  assert.deepEqual(avatarFiles(), []);
});

test('avatar: 512 KB is accepted, one byte more gets 413 and leaves no file', async () => {
  const exact = Buffer.concat([PNG_SIG, crypto.randomBytes(512 * 1024 - PNG_SIG.length)]);
  assert.equal(exact.length, 512 * 1024);
  assert.equal((await postAvatar(b.token, exact)).status, 200);
  const before = avatarFiles();
  const over = Buffer.concat([PNG_SIG, crypto.randomBytes(512 * 1024 + 1 - PNG_SIG.length)]);
  const r = await postAvatar(b.token, over);
  assert.equal(r.status, 413);
  assert.deepEqual(avatarFiles(), before);
});

test('avatar: wrong field name, no file and no session are refused', async () => {
  assert.equal((await postAvatar(b.token, png(), { field: 'resim' })).status, 400);
  assert.equal((await postAvatar(b.token, null)).status, 400);
  const form = new FormData();
  form.append('file', new Blob([png()]), 'x.png');
  assert.equal((await fetch(`${base}/api/profile/avatar`, { method: 'POST', body: form })).status, 401);
  assert.deepEqual(avatarFiles(), []);
});

test('avatar: no path traversal; the client file name never reaches the disk', async () => {
  const r = await postAvatar(b.token, png(), { name: '../../../evil.png' });
  assert.equal(r.status, 200);
  assert.match(r.body.avatarUrl, /^\/uploads\/avatars\/[0-9a-f]{32}\.png$/);
  assert.deepEqual(fs.readdirSync(tmp).sort(), ['uploads']);
  assert.ok(!fs.readdirSync(uploadsDir).some((f) => f.includes('evil')));
  assert.equal(avatarFiles().length, 1);
});

test('avatar: a new picture deletes the old file; DELETE removes the file and goes back to the letter avatar', async () => {
  const first = await postAvatar(b.token, png());
  const second = await postAvatar(b.token, jpg());
  assert.notEqual(first.body.avatarUrl, second.body.avatarUrl);
  assert.deepEqual(avatarFiles(), [path.basename(second.body.avatarUrl)]);
  const del = await call('DELETE', '/api/profile/avatar', b.token);
  assert.equal(del.status, 200);
  assert.equal(del.body.avatarUrl, null);
  assert.deepEqual(avatarFiles(), []);
  assert.equal(row(b.userId).avatar_url, null);
  assert.equal((await call('DELETE', '/api/profile/avatar', b.token)).status, 200); // yoksa da sorunsuz
  assert.equal((await call('DELETE', '/api/profile/avatar', null)).status, 401);
});

test('avatar: removal never touches a stored value outside uploads/avatars', async () => {
  const outside = path.join(tmp, 'dokunma.txt');
  fs.writeFileSync(outside, 'x');
  db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run('/uploads/avatars/../../dokunma.txt', b.userId);
  await call('DELETE', '/api/profile/avatar', b.token);
  assert.ok(fs.existsSync(outside));
  assert.equal(row(b.userId).avatar_url, null);
});

test('avatar file is served from /uploads/avatars with an image type and nosniff', async () => {
  const bytes = png(321);
  const r = await postAvatar(b.token, bytes);
  const res = await fetch(base + r.body.avatarUrl);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes);
});

test('an avatar address is NOT accepted as a message fileUrl (own-upload rule does not cover avatars)', async () => {
  const r = await postAvatar(b.token, png());
  const s = await open(c.token);
  const empty = await emit(s, 'message:send', { recipientType: 'user', recipientId: b.userId, fileUrl: r.body.avatarUrl, fileName: 'a.png', fileType: 'image/png' });
  assert.equal(empty.error, 'Boş mesaj gönderilemez');
  const withBody = await emit(s, 'message:send', { recipientType: 'user', recipientId: b.userId, body: 'selam', fileUrl: r.body.avatarUrl, fileName: 'a.png', fileType: 'image/png' });
  assert.ok(withBody.message);
  assert.equal(withBody.message.file_url, null);
  assert.equal(withBody.message.file_name, null);
  assert.equal(withBody.message.file_size, null);
  const { isUploadUrl, uploadFileSize } = await import('../src/uploads.js');
  assert.equal(isUploadUrl(r.body.avatarUrl), false);
  assert.equal(uploadFileSize(r.body.avatarUrl), null);
});

// ---- yönetici ----

test('admin edits another user: displayName/title; ordinary user gets 403; unknown id 404', async () => {
  const ok = await call('PATCH', `/api/admin/users/${b.userId}/profile`, admin.token, { displayName: 'Ali Bey', title: 'Müdür Yardımcısı' });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, { id: b.userId, username: 'ali', displayName: 'Ali Bey', title: 'Müdür Yardımcısı', avatarUrl: null });
  assert.equal(row(b.userId).display_name, 'Ali Bey');
  assert.equal((await call('PATCH', `/api/admin/users/${b.userId}/profile`, c.token, { displayName: 'x' })).status, 403);
  assert.equal(row(b.userId).display_name, 'Ali Bey');
  assert.equal((await call('PATCH', '/api/admin/users/99999/profile', admin.token, { displayName: 'x' })).status, 404);
  assert.equal((await call('PATCH', '/api/admin/users/abc/profile', admin.token, { displayName: 'x' })).status, 400);
  assert.equal((await call('PATCH', `/api/admin/users/${b.userId}/profile`, admin.token, { displayName: 'x'.repeat(41) })).status, 400);
});

test('admin DELETE avatar removes someone else’s picture and file; ordinary user gets 403', async () => {
  const up = await postAvatar(b.token, png());
  assert.equal((await call('DELETE', `/api/admin/users/${b.userId}/avatar`, c.token)).status, 403);
  assert.equal(avatarFiles().length, 1);
  const r = await call('DELETE', `/api/admin/users/${b.userId}/avatar`, admin.token);
  assert.equal(r.status, 200);
  assert.equal(r.body.avatarUrl, null);
  assert.equal(r.body.id, b.userId);
  assert.deepEqual(avatarFiles(), []);
  assert.equal(row(b.userId).avatar_url, null);
  assert.equal((await call('DELETE', '/api/admin/users/99999/avatar', admin.token)).status, 404);
  assert.ok(up.body.avatarUrl);
});

test('admin has no endpoint to upload an avatar on behalf of someone', async () => {
  const form = new FormData();
  form.append('file', new Blob([png()], { type: 'image/png' }), 'x.png');
  const r = await fetch(`${base}/api/admin/users/${b.userId}/avatar`, { method: 'POST', headers: { Authorization: `Bearer ${admin.token}` }, body: form });
  assert.ok(r.status === 400 || r.status === 404, String(r.status)); // genel :action ucu "Geçersiz işlem" der
  assert.deepEqual(avatarFiles(), []);
});

// ---- listeler ----

test('GET /users, /groups members and /admin/users carry displayName, title, avatarUrl', async () => {
  await call('PATCH', '/api/profile', b.token, { displayName: 'Ali Hoca', title: 'Öğretmen' });
  const up = await postAvatar(b.token, png());

  const users = (await call('GET', '/api/users', c.token)).body;
  const ali = users.find((u) => u.id === b.userId);
  assert.equal(ali.username, 'ali');
  assert.equal(ali.displayName, 'Ali Hoca');
  assert.equal(ali.title, 'Öğretmen');
  assert.equal(ali.avatarUrl, up.body.avatarUrl);
  assert.equal(typeof ali.online, 'boolean');
  const yon = users.find((u) => u.id === admin.userId);
  assert.equal(yon.displayName, null);
  assert.equal(yon.title, null);
  assert.equal(yon.avatarUrl, null);

  const s = await open(c.token);
  const g = await emit(s, 'group:create', { name: 'Grup', memberUserIds: [b.userId] });
  assert.ok(g.group, JSON.stringify(g));
  const m = g.group.members.find((x) => x.id === b.userId);
  assert.equal(m.displayName, 'Ali Hoca');
  assert.equal(m.avatarUrl, up.body.avatarUrl);
  const groups = (await call('GET', '/api/groups', c.token)).body;
  const gm = groups[0].members.find((x) => x.id === b.userId);
  assert.deepEqual([gm.username, gm.displayName, gm.title, gm.avatarUrl], ['ali', 'Ali Hoca', 'Öğretmen', up.body.avatarUrl]);

  const adm = (await call('GET', '/api/admin/users', admin.token)).body.find((u) => u.id === b.userId);
  assert.deepEqual([adm.username, adm.displayName, adm.title, adm.avatarUrl], ['ali', 'Ali Hoca', 'Öğretmen', up.body.avatarUrl]);
});

test('login and /me return the caller’s own displayName, title, avatarUrl', async () => {
  await call('PATCH', '/api/profile', b.token, { displayName: 'Ali Hoca', title: 'Öğretmen' });
  const me = (await call('GET', '/api/me', b.token)).body;
  assert.deepEqual([me.userId, me.username, me.displayName, me.title, me.avatarUrl], [b.userId, 'ali', 'Ali Hoca', 'Öğretmen', null]);
  const lg = auth.login('ali', 'sifre123');
  assert.equal(lg.displayName, 'Ali Hoca');
  assert.equal(lg.title, 'Öğretmen');
  assert.equal(lg.avatarUrl, null);
});

test('GET /people lists active and disabled users (for old messages); needs a session; hides pending/rejected', async () => {
  auth.register('bekleyen', 'sifre123'); // pending
  auth.register('reddedilen', 'sifre123');
  db.prepare("UPDATE users SET status = 'rejected' WHERE username = 'reddedilen'").run();
  db.prepare("UPDATE users SET status = 'disabled' WHERE username = 'veli'").run();
  await call('PATCH', '/api/profile', b.token, { displayName: 'Ali Hoca' });

  assert.equal((await call('GET', '/api/people', null)).status, 401);
  const people = (await call('GET', '/api/people', b.token)).body;
  assert.deepEqual(people.map((p) => p.username).sort(), ['ali', 'veli', 'yonetici']);
  const ali = people.find((p) => p.id === b.userId);
  assert.deepEqual(ali, { id: b.userId, username: 'ali', displayName: 'Ali Hoca', title: null, avatarUrl: null, deleted: false, statusKey: 'cevrimici', statusText: '' });
});

// ---- profile:updated olayı ----

test('profile:updated reaches every connected session with {id, displayName, title, avatarUrl}', async () => {
  const sa = await open(admin.token);
  const sb = await open(b.token);
  const sc = await open(c.token);
  const got = [sa, sb, sc].map((s) => new Promise((res) => s.once('profile:updated', res)));
  const r = await call('PATCH', '/api/profile', b.token, { displayName: 'Ali Hoca', title: 'Öğretmen' });
  assert.equal(r.status, 200);
  for (const p of await Promise.all(got)) {
    assert.deepEqual(p, { id: b.userId, displayName: 'Ali Hoca', title: 'Öğretmen', avatarUrl: null });
  }
});

test('profile:updated is sent for avatar upload/delete and for admin edits', async () => {
  const sc = await open(c.token);
  const events = [];
  sc.on('profile:updated', (p) => events.push(p));

  const up = await postAvatar(b.token, png());
  await call('PATCH', `/api/admin/users/${b.userId}/profile`, admin.token, { title: 'Müdür' });
  await call('DELETE', `/api/admin/users/${b.userId}/avatar`, admin.token);
  await call('PATCH', '/api/profile', b.token, { displayName: 'Ali' });
  await wait(200);
  assert.deepEqual(events.map((e) => e.avatarUrl), [up.body.avatarUrl, up.body.avatarUrl, null, null]);
  assert.deepEqual(events.map((e) => e.title), [null, 'Müdür', 'Müdür', 'Müdür']);
  assert.deepEqual(events[3], { id: b.userId, displayName: 'Ali', title: 'Müdür', avatarUrl: null });
});

test('no event when nothing was changed by a refused request', async () => {
  const sc = await open(c.token);
  const events = [];
  sc.on('profile:updated', (p) => events.push(p));
  await call('PATCH', '/api/profile', b.token, { displayName: 'x'.repeat(41) });
  await postAvatar(b.token, Buffer.from('metin'), { name: 'a.png', type: 'image/png' });
  await wait(150);
  assert.deepEqual(events, []);
});

test('an admin edit of a not-yet-approved account is not broadcast to everyone', async () => {
  const pending = auth.register('yeni', 'sifre123').userId;
  const sc = await open(c.token);
  const events = [];
  sc.on('profile:updated', (p) => events.push(p));
  const r = await call('PATCH', `/api/admin/users/${pending}/profile`, admin.token, { displayName: 'Yeni Kişi' });
  assert.equal(r.status, 200);
  await wait(150);
  assert.deepEqual(events, []);
  assert.equal(row(pending).display_name, 'Yeni Kişi');
});

// ---- boş görünen karakterler ----

test('PATCH /profile: yalnızca boş görünen karakterlerden oluşan ad alanı boşaltır', async () => {
  await call('PATCH', '/api/profile', b.token, { displayName: 'Ali Hoca' });
  const r = await call('PATCH', '/api/profile', b.token, { displayName: 'ㅤ⠀ᅟᅠﾠ' });
  assert.equal(r.status, 200);
  assert.equal(r.body.displayName, null);
  const t = await call('PATCH', '/api/profile', b.token, { displayName: 'Aㅤli' });
  assert.equal(t.body.displayName, 'Ali');
});

// ---- multer sınırları ----

test('avatar: fazla alan (fields sınırı) düzgün Türkçe 400 döner', async () => {
  const form = new FormData();
  for (let i = 0; i < 8; i++) form.append(`f${i}`, 'x');
  form.append('file', new Blob([png()], { type: 'image/png' }), 'x.png');
  const res = await fetch(`${base}/api/profile/avatar`, { method: 'POST', headers: { Authorization: `Bearer ${b.token}` }, body: form });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /[A-Za-zÇĞİÖŞÜçğıöşü]/);
  assert.deepEqual(avatarFiles(), []);
});

test('avatar: büyük alan değeri (fieldSize sınırı) 400 döner', async () => {
  const form = new FormData();
  form.append('x', 'a'.repeat(2048));
  form.append('file', new Blob([png()], { type: 'image/png' }), 'x.png');
  const res = await fetch(`${base}/api/profile/avatar`, { method: 'POST', headers: { Authorization: `Bearer ${b.token}` }, body: form });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'Resim okunamadı');
});

test('avatar: birden çok dosya (files sınırı) 400 döner ve hiçbir şey yazılmaz', async () => {
  const form = new FormData();
  form.append('file', new Blob([png()], { type: 'image/png' }), 'a.png');
  form.append('file', new Blob([png()], { type: 'image/png' }), 'b.png');
  const res = await fetch(`${base}/api/profile/avatar`, { method: 'POST', headers: { Authorization: `Bearer ${b.token}` }, body: form });
  assert.equal(res.status, 400);
  assert.deepEqual(avatarFiles(), []);
});
