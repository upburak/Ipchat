// Grup yönetimi (tasarım: docs/superpowers/specs/2026-12-02-grup-yonetimi-design.md):
// group:rename, group:addMembers, sonradan eklenen üyeden eski mesajların gizlenmesi, bilgi satırları.
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';

process.env.IPCHAT_DB_PATH = ':memory:';
const { db } = await import('../src/db.js');
const auth = await import('../src/auth.js');
const { attachSockets } = await import('../src/sockets/index.js');
const { messagesRouter } = await import('../src/routes/messages.js');
const { unreadRouter } = await import('../src/routes/unread.js');
const { ensureUnreadBaseline } = await import('../src/unread.js');

const app = express();
app.use(express.json());
app.use('/api', messagesRouter);
app.use('/api', unreadRouter);
const server = http.createServer(app);
const io = new Server(server);
attachSockets(io);
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
let clients = [];
after(() => {
  clients.forEach((c) => c.disconnect());
  io.close();
  server.close();
});

const emit = (s, ev, payload) => new Promise((res) => s.emit(ev, payload, res));
async function open(token) {
  const s = connect(base, { auth: { token }, transports: ['websocket'] });
  clients.push(s);
  await new Promise((res, rej) => {
    s.on('connect', res);
    s.on('connect_error', rej);
  });
  return s;
}
const get = async (path, token) => {
  const r = await fetch(base + path, { headers: { Authorization: `Bearer ${token}` } });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
// Belirli bir olayı topla; kısa bir süre sonra listeyi döndür.
function collect(s, ev) {
  const got = [];
  s.on(ev, (x) => got.push(x));
  return got;
}
const settle = (ms = 150) => new Promise((r) => setTimeout(r, ms));

// admin: ilk kayıt (yönetici). burki: grubu oluşturan (yönetici değil). ali, veli, ayse: sıradan.
let admin, burki, ali, veli, ayse, pending, disabled;
beforeEach(() => {
  clients.forEach((c) => c.disconnect());
  clients = [];
  db.exec(
    'DELETE FROM read_state; DELETE FROM messages; DELETE FROM group_members; DELETE FROM groups; DELETE FROM sessions; DELETE FROM devices; DELETE FROM users; DELETE FROM meta;'
  );
  auth.register('admin', 'sifre123');
  for (const n of ['Burki', 'Ali', 'Veli', 'Ayşe', 'p', 'kapali']) auth.register(n, 'sifre123');
  db.prepare("UPDATE users SET status = 'active' WHERE username IN ('Burki','Ali','Veli','Ayşe','kapali')").run();
  admin = auth.login('admin', 'sifre123');
  burki = auth.login('Burki', 'sifre123');
  ali = auth.login('Ali', 'sifre123');
  veli = auth.login('Veli', 'sifre123');
  ayse = auth.login('Ayşe', 'sifre123');
  pending = db.prepare("SELECT id FROM users WHERE username = 'p'").get().id;
  disabled = db.prepare("SELECT id FROM users WHERE username = 'kapali'").get().id;
  db.prepare("UPDATE users SET status = 'disabled' WHERE id = ?").run(disabled);
  ensureUnreadBaseline(db);
});

async function makeGroup(name = 'Grup', members = [ali.userId]) {
  const s = await open(burki.token);
  const { group } = await emit(s, 'group:create', { name, memberUserIds: members });
  return { s, group };
}
const memberIds = (gid) =>
  db.prepare('SELECT user_id FROM group_members WHERE group_id = ? ORDER BY user_id').all(gid).map((r) => r.user_id);
const groupName = (gid) => db.prepare('SELECT name FROM groups WHERE id = ?').get(gid).name;

// ---- Yetki ----

test('rename: oluşturan ve yönetici değiştirebilir; sıradan üye, üye olmayan, olmayan grup hata alır', async () => {
  const { s, group } = await makeGroup();
  const r1 = await emit(s, 'group:rename', { groupId: group.id, name: '  Matematik 9A  ' });
  assert.equal(r1.ok, true);
  assert.equal(r1.group.name, 'Matematik 9A');
  assert.equal(groupName(group.id), 'Matematik 9A');

  const sa = await open(admin.token); // yönetici, grubun üyesi değil
  const r2 = await emit(sa, 'group:rename', { groupId: group.id, name: 'Yönetici adı' });
  assert.equal(r2.ok, true);
  assert.equal(groupName(group.id), 'Yönetici adı');

  const sAli = await open(ali.token); // sıradan üye
  const r3 = await emit(sAli, 'group:rename', { groupId: group.id, name: 'Ali adı' });
  assert.equal(r3.error, 'Bunun için yetkin yok');

  const sVeli = await open(veli.token); // üye değil
  const r4 = await emit(sVeli, 'group:rename', { groupId: group.id, name: 'Veli adı' });
  assert.equal(r4.error, 'Bu grubun üyesi değilsin');

  const r5 = await emit(s, 'group:rename', { groupId: 987654, name: 'yok' });
  assert.equal(r5.error, 'Grup bulunamadı');
  assert.equal(groupName(group.id), 'Yönetici adı');
});

test('addMembers: oluşturan ve yönetici ekleyebilir; sıradan üye, üye olmayan, olmayan grup hata alır', async () => {
  const { s, group } = await makeGroup();
  assert.equal((await emit(s, 'group:addMembers', { groupId: group.id, userIds: [veli.userId] })).ok, true);
  const sa = await open(admin.token);
  assert.equal((await emit(sa, 'group:addMembers', { groupId: group.id, userIds: [ayse.userId] })).ok, true);
  assert.deepEqual(memberIds(group.id), [burki.userId, ali.userId, veli.userId, ayse.userId].sort((x, y) => x - y));

  const sAli = await open(ali.token);
  assert.equal((await emit(sAli, 'group:addMembers', { groupId: group.id, userIds: [admin.userId] })).error, 'Bunun için yetkin yok');
  const { group: g2 } = await emit(s, 'group:create', { name: 'g2', memberUserIds: [] });
  assert.equal((await emit(sAli, 'group:addMembers', { groupId: g2.id, userIds: [veli.userId] })).error, 'Bu grubun üyesi değilsin');
  assert.equal((await emit(s, 'group:addMembers', { groupId: 987654, userIds: [veli.userId] })).error, 'Grup bulunamadı');
  assert.deepEqual(memberIds(g2.id), [burki.userId]);
});

// ---- Ad doğrulama ----

test('rename: boş, yalnız boşluk, 61 karakter, metin olmayan ad reddedilir; 60 karakter kabul edilir', async () => {
  const { s, group } = await makeGroup('Eski');
  for (const name of ['', '    ', 'x'.repeat(61), 42, null, undefined, ['a'], { toString: 1 }, true]) {
    const r = await emit(s, 'group:rename', { groupId: group.id, name });
    assert.ok(r.error, `kabul edilmemeli: ${JSON.stringify(name)}`);
  }
  assert.equal(groupName(group.id), 'Eski');
  const ok = await emit(s, 'group:rename', { groupId: group.id, name: 'ş'.repeat(60) });
  assert.equal(ok.ok, true);
  assert.equal(groupName(group.id), 'ş'.repeat(60));
});

test('rename: aynı ad değişiklik sayılmaz, bilgi satırı yazılmaz', async () => {
  const { s, group } = await makeGroup('Aynı');
  const r = await emit(s, 'group:rename', { groupId: group.id, name: ' Aynı ' });
  assert.equal(r.ok, true);
  assert.equal(r.message, null);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM messages WHERE kind = 'system'").get().n, 0);
});

test('rename: bilgi satırı yazılır, group:updated ve message:new odaya gider', async () => {
  const { s, group } = await makeGroup('Eski');
  const sAli = await open(ali.token);
  const updates = collect(sAli, 'group:updated');
  const msgs = collect(sAli, 'message:new');
  const r = await emit(s, 'group:rename', { groupId: group.id, name: 'Matematik 9A' });
  await settle();
  assert.equal(r.message.kind, 'system');
  assert.equal(r.message.body, 'Burki grubun adını "Matematik 9A" yaptı');
  assert.equal(r.message.sender_id, burki.userId);
  assert.equal(r.message.recipient_type, 'group');
  assert.equal(r.message.file_url, null);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].group.name, 'Matematik 9A');
  assert.equal(updates[0].group.created_by, burki.userId);
  assert.deepEqual(updates[0].members.map((m) => m.username).sort(), ['Ali', 'Burki']);
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].kind, 'system');
});

test('create/rename: görünmez ve yön değiştiren karakterler temizlenir; kalan boşsa reddedilir', async () => {
  const s = await open(burki.token);
  for (const name of ['\u200b', ' \u200b\u200f ', '\u202e', '\n\t', '\u0000', '\u2066\u2069', '   ']) {
    const r = await emit(s, 'group:create', { name, memberUserIds: [ali.userId] });
    assert.ok(r.error, `create kabul edilmemeli: ${JSON.stringify(name)}`);
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM groups').get().n, 0);
  const c = await emit(s, 'group:create', { name: '\u202eevil', memberUserIds: [ali.userId] });
  assert.equal(c.group.name, 'evil');
  const c2 = await emit(s, 'group:create', { name: '  Mat\u200bematik\u0000 9A \n', memberUserIds: [] });
  assert.equal(c2.group.name, 'Matematik 9A');
  assert.equal(groupName(c.group.id), 'evil');

  for (const name of ['\u200b', ' \u200f\u200e ', '\u202e', '\n\t', '\u0000']) {
    const r = await emit(s, 'group:rename', { groupId: c.group.id, name });
    assert.ok(r.error, `rename kabul edilmemeli: ${JSON.stringify(name)}`);
  }
  assert.equal(groupName(c.group.id), 'evil');
  const r = await emit(s, 'group:rename', { groupId: c.group.id, name: '\u202egood\u200b' });
  assert.equal(r.ok, true);
  assert.equal(groupName(c.group.id), 'good');
  assert.equal(r.message.body, 'Burki grubun adını "good" yaptı');
  assert.ok(!/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(r.message.body));
});

test('create: 60 karakter kabul, 61 karakter ve metin olmayan ad reddedilir; normal adlar korunur', async () => {
  const s = await open(burki.token);
  const long = await emit(s, 'group:create', { name: 'x'.repeat(61), memberUserIds: [ali.userId] });
  assert.ok(long.error);
  const ok = await emit(s, 'group:create', { name: 'ş'.repeat(60), memberUserIds: [] });
  assert.equal(ok.group.name, 'ş'.repeat(60));
  for (const name of [42, null, undefined, ['a'], { toString: 1 }, true, '']) {
    assert.ok((await emit(s, 'group:create', { name, memberUserIds: [] })).error, JSON.stringify(name));
  }
  const n = await emit(s, 'group:create', { name: '5/A Matematik – Ödev ✓', memberUserIds: [] });
  assert.equal(n.group.name, '5/A Matematik – Ödev ✓');
});

test('rename: eski (60 karakterden uzun) ad aynen verilirse zararsız "aynı ad" sonucu döner', async () => {
  const { s, group } = await makeGroup('Kısa');
  const legacy = 'u'.repeat(75);
  db.prepare('UPDATE groups SET name = ? WHERE id = ?').run(legacy, group.id);
  const r = await emit(s, 'group:rename', { groupId: group.id, name: legacy });
  assert.equal(r.ok, true);
  assert.equal(r.message, null);
  assert.equal(groupName(group.id), legacy);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM messages WHERE kind = 'system'").get().n, 0);
  // başka uzun ad hâlâ reddedilir
  assert.ok((await emit(s, 'group:rename', { groupId: group.id, name: 'v'.repeat(75) })).error);
});

// ---- Üye ekleme doğrulama ----

test('addMembers: zaten üye olan sessizce atlanır; hepsi üyeyse eklenen yok, bilgi satırı yok', async () => {
  const { s, group } = await makeGroup();
  const r = await emit(s, 'group:addMembers', { groupId: group.id, userIds: [ali.userId, veli.userId, veli.userId] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.added.map((u) => u.id), [veli.userId]);
  assert.equal(r.message.body, "Burki, Veli'yi gruba ekledi");
  const again = await emit(s, 'group:addMembers', { groupId: group.id, userIds: [ali.userId, String(veli.userId)] });
  assert.equal(again.ok, true);
  assert.deepEqual(again.added, []);
  assert.equal(again.message, null);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM messages WHERE kind = 'system'").get().n, 1);
});

test('addMembers: onaysız, kapatılmış ya da olmayan kullanıcı varsa hiçbiri eklenmez', async () => {
  const { s, group } = await makeGroup();
  for (const bad of [pending, disabled, 424242]) {
    const r = await emit(s, 'group:addMembers', { groupId: group.id, userIds: [veli.userId, bad] });
    assert.equal(r.error, 'Listedeki bir kişi bulunamadı ya da henüz onaylanmadı. Listeyi gözden geçirip tekrar dene.');
  }
  assert.deepEqual(memberIds(group.id), [burki.userId, ali.userId].sort((x, y) => x - y));
});

test('addMembers: bozuk tipler ve 101 kişilik liste reddedilir, sunucu çökmez', async () => {
  const { s, group } = await makeGroup();
  const bads = [
    undefined,
    null,
    42,
    'x',
    { groupId: group.id },
    { groupId: group.id, userIds: 'abc' },
    { groupId: group.id, userIds: { length: 1, 0: veli.userId } },
    { groupId: group.id, userIds: [] },
    { groupId: group.id, userIds: [{ toString: 1 }] },
    { groupId: group.id, userIds: [veli.userId, { toString: 1 }] },
    { groupId: group.id, userIds: [null] },
    { groupId: group.id, userIds: [1.5] },
    { groupId: group.id, userIds: [[veli.userId]] },
    { groupId: group.id, userIds: Array.from({ length: 101 }, (_, i) => i + 1) },
    { groupId: group.id, userIds: Array.from({ length: 40000 }, (_, i) => i + 1) },
    { groupId: { toString: 1 }, userIds: [veli.userId] },
    { groupId: [group.id], userIds: [veli.userId] },
    { groupId: null, userIds: [veli.userId] },
    { groupId: 'abc', userIds: [veli.userId] },
  ];
  for (const p of bads) {
    const r = await emit(s, 'group:addMembers', p);
    assert.ok(r && r.error, `hata dönmeli: ${JSON.stringify(p)?.slice(0, 80)}`);
  }
  for (const p of [undefined, null, 'x', { groupId: { toString: 1 }, name: 'a' }, { groupId: group.id, name: { toString: 1 } }]) {
    const r = await emit(s, 'group:rename', p);
    assert.ok(r && r.error);
  }
  // ack'siz çağrılar da sunucuyu düşürmez
  s.emit('group:addMembers', { groupId: group.id, userIds: [{ toString: 1 }] });
  s.emit('group:rename', { groupId: { toString: 1 } });
  assert.deepEqual(memberIds(group.id), [burki.userId, ali.userId].sort((x, y) => x - y));
  // ardından normal işler çalışır
  const ok = await emit(s, 'group:addMembers', { groupId: group.id, userIds: [veli.userId] });
  assert.equal(ok.ok, true);
  const m = await emit(s, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'merhaba' });
  assert.ok(m.message);
});

test('addMembers: 100 kişi sınırı kabul edilir', async () => {
  const { s, group } = await makeGroup();
  const ids = [];
  for (let i = 0; i < 99; i++) {
    ids.push(Number(db.prepare("INSERT INTO users (username, password_hash, status) VALUES (?, 'x', 'active')").run(`u${i}`).lastInsertRowid));
  }
  const r = await emit(s, 'group:addMembers', { groupId: group.id, userIds: [ali.userId, ...ids] });
  assert.equal(r.ok, true);
  assert.equal(r.added.length, 99);
  assert.equal(memberIds(group.id).length, 101);
});

test('addMembers: birden çok kişi tek bilgi satırında, Türkçe ek doğru', async () => {
  const { s, group } = await makeGroup();
  const r = await emit(s, 'group:addMembers', { groupId: group.id, userIds: [veli.userId, ayse.userId] });
  assert.equal(r.message.body, "Burki, Veli ve Ayşe'yi gruba ekledi");
  const sa = await open(admin.token);
  const { group: g2 } = await emit(s, 'group:create', { name: 'g2', memberUserIds: [] });
  const r2 = await emit(sa, 'group:addMembers', { groupId: g2.id, userIds: [ali.userId, admin.userId] });
  assert.equal(r2.message.body, "admin, Ali ve admin'i gruba ekledi");
});

// ---- Sonradan eklenen üye eski mesajları görmez ----

test('sonradan eklenen üye: geçmiş listesi yalnızca eklendikten sonrakini gösterir, bilgi satırı dahil', async () => {
  const { s, group } = await makeGroup();
  await emit(s, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'eski 1' });
  const sAli = await open(ali.token);
  await emit(sAli, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'eski 2' });
  const add = await emit(s, 'group:addMembers', { groupId: group.id, userIds: [veli.userId] });
  await emit(sAli, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'yeni' });

  const veliHist = await get(`/api/messages?withGroup=${group.id}`, veli.token);
  assert.equal(veliHist.status, 200);
  assert.deepEqual(veliHist.body.map((m) => m.body), [add.message.body, 'yeni']);
  assert.deepEqual(veliHist.body.map((m) => m.kind), ['system', 'message']);
  // before ile geriye sayfalamak da eskiyi vermez
  const page = await get(`/api/messages?withGroup=${group.id}&before=${add.message.id}`, veli.token);
  assert.deepEqual(page.body, []);
  // ilk üyeler her şeyi görür
  const aliHist = await get(`/api/messages?withGroup=${group.id}`, ali.token);
  assert.deepEqual(aliHist.body.map((m) => m.body), ['eski 1', 'eski 2', add.message.body, 'yeni']);
  // joined_message_id: bilgi satırından küçük, eski mesajlardan büyük ya da eşit
  const j = db.prepare('SELECT joined_message_id AS j FROM group_members WHERE group_id = ? AND user_id = ?').get(group.id, veli.userId).j;
  assert.ok(j < add.message.id);
  assert.equal(db.prepare('SELECT joined_message_id AS j FROM group_members WHERE group_id = ? AND user_id = ?').get(group.id, ali.userId).j, 0);
});

test('sonradan eklenen üye: okunmamış sayımı eski mesajları ve bilgi satırlarını saymaz', async () => {
  const { s, group } = await makeGroup();
  await emit(s, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'eski' });
  await emit(s, 'group:addMembers', { groupId: group.id, userIds: [veli.userId] });
  await emit(s, 'group:rename', { groupId: group.id, name: 'Yeni ad' });
  // read_state satırı yok sayılsa (silinse) bile eski mesaj sayılmamalı: sınır joined_message_id'den gelir
  db.prepare("DELETE FROM read_state WHERE user_id = ? AND kind = 'group'").run(veli.userId);
  assert.deepEqual((await get('/api/unread', veli.token)).body, {});
  await emit(s, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'yeni' });
  assert.deepEqual((await get('/api/unread', veli.token)).body, { [`group:${group.id}`]: 1 });
  // Ali için: eski + yeni = 2; iki bilgi satırı sayılmaz
  assert.deepEqual((await get('/api/unread', ali.token)).body, { [`group:${group.id}`]: 2 });
});

test('sonradan eklenen üye: canlı soketi odaya katılır, group:created ve bilgi satırını alır, eskiyi almaz', async () => {
  const { s, group } = await makeGroup();
  const sVeli = await open(veli.token);
  const created = collect(sVeli, 'group:created');
  const msgs = collect(sVeli, 'message:new');
  await emit(s, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'eklenmeden önce' });
  await settle();
  assert.equal(msgs.length, 0);
  const add = await emit(s, 'group:addMembers', { groupId: group.id, userIds: [veli.userId] });
  await settle();
  assert.equal(created.length, 1);
  assert.equal(created[0].id, group.id);
  assert.equal(created[0].created_by, burki.userId);
  assert.deepEqual(created[0].members.map((m) => m.username).sort(), ['Ali', 'Burki', 'Veli']);
  assert.deepEqual(msgs.map((m) => m.id), [add.message.id]);
  // artık odada: yeni mesaj canlı gelir ve Veli gruba yazabilir
  await emit(s, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'sonra' });
  await settle();
  assert.deepEqual(msgs.map((m) => m.body), [add.message.body, 'sonra']);
  assert.ok((await emit(sVeli, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'ben' })).message);
});

test('üye olmayan yönetici kendini eklerse eski mesajları görmez', async () => {
  const { s, group } = await makeGroup();
  await emit(s, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'gizli eski' });
  const sAdmin = await open(admin.token);
  const add = await emit(sAdmin, 'group:addMembers', { groupId: group.id, userIds: [admin.userId] });
  assert.equal(add.ok, true);
  assert.deepEqual(add.added.map((u) => u.id), [admin.userId]);
  assert.match(add.message.body, /^admin, admin'i gruba ekledi$/);
  const hist = await get(`/api/messages?withGroup=${group.id}`, admin.token);
  assert.equal(hist.status, 200);
  assert.deepEqual(hist.body.map((m) => m.body), [add.message.body]);
  assert.deepEqual((await get('/api/unread', admin.token)).body, {});
});

test('olay sırası: eski üyeye updated → message:new; yeni üyeye created → message:new, updated gelmez', async () => {
  const { s, group } = await makeGroup();
  const sAli = await open(ali.token);
  const sVeli = await open(veli.token);
  const trace = (sock) => {
    const seq = [];
    for (const ev of ['group:updated', 'group:created', 'message:new']) sock.on(ev, () => seq.push(ev));
    return seq;
  };
  const aliSeq = trace(sAli);
  const veliSeq = trace(sVeli);
  await emit(s, 'group:addMembers', { groupId: group.id, userIds: [veli.userId] });
  await settle();
  assert.deepEqual(aliSeq, ['group:updated', 'message:new']);
  assert.deepEqual(veliSeq, ['group:created', 'message:new']);
});

test('GET /groups created_by ve üyeleri döner; mesajlarda kind alanı var', async () => {
  const { s, group } = await makeGroup();
  await emit(s, 'group:addMembers', { groupId: group.id, userIds: [veli.userId] });
  const r = await get('/api/groups', veli.token);
  const g = r.body.find((x) => x.id === group.id);
  assert.equal(g.created_by, burki.userId);
  assert.deepEqual(g.members.map((m) => m.username).sort(), ['Ali', 'Burki', 'Veli']);
  const sent = await emit(s, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'x' });
  assert.equal(sent.message.kind, 'message');
});

test('message:send istemciden kind alamaz (bilgi satırı taklit edilemez)', async () => {
  const { s, group } = await makeGroup();
  const r = await emit(s, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'sahte', kind: 'system' });
  assert.equal(r.message.kind, 'message');
});

test('group:rename: yalnızca boş görünen karakterlerden oluşan ad reddedilir', async () => {
  const { group } = await makeGroup();
  const s = await open(burki.token);
  const r = await emit(s, 'group:rename', { groupId: group.id, name: 'ㅤ⠀ᅟᅠﾠ' });
  assert.equal(r.error, 'Grup adı boş olamaz');
  const c = await emit(s, 'group:create', { name: 'ㅤ', memberUserIds: [ali.userId] });
  assert.equal(c.error, 'Grup adı boş olamaz');
});

// ---- Üye çıkarma ve grup silme (tasarım: 2026-12-09-grup-cikarma-silme-design.md) ----

test('removeMember: oluşturan ve yönetici çıkarır; sıradan üye, üye olmayan hata alır; oluşturan çıkarılamaz', async () => {
  const { s, group } = await makeGroup('G', [ali.userId, veli.userId]);
  const r1 = await emit(s, 'group:removeMember', { groupId: group.id, userId: veli.userId });
  assert.equal(r1.ok, true);
  assert.deepEqual(memberIds(group.id), [burki.userId, ali.userId].sort((a, b) => a - b));
  assert.ok(r1.message.body.includes('Veli'));
  assert.equal(r1.message.kind, 'system');

  const sAli = await open(ali.token);
  assert.equal((await emit(sAli, 'group:removeMember', { groupId: group.id, userId: burki.userId })).error, 'Bunun için yetkin yok');
  const sVeli = await open(veli.token);
  assert.equal((await emit(sVeli, 'group:removeMember', { groupId: group.id, userId: ali.userId })).error, 'Bu grubun üyesi değilsin');
  assert.equal((await emit(s, 'group:removeMember', { groupId: group.id, userId: burki.userId })).error, 'Grubu kuran kişi çıkarılamaz');
  assert.equal((await emit(s, 'group:removeMember', { groupId: group.id, userId: veli.userId })).error, 'Bu kişi grubun üyesi değil');

  const sa = await open(admin.token);
  assert.equal((await emit(sa, 'group:removeMember', { groupId: group.id, userId: ali.userId })).ok, true);
  assert.deepEqual(memberIds(group.id), [burki.userId]);
});

test('removeMember: çıkarılan kişi grubu, geçmişi ve okunmamışı görmez; odadan düşer; kalanlara olay gider', async () => {
  const { s, group } = await makeGroup('G', [ali.userId, veli.userId]);
  await emit(s, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'merhaba' });
  const sVeli = await open(veli.token);
  const gone = collect(sVeli, 'group:removed');
  const sAli = await open(ali.token);
  const upd = collect(sAli, 'group:updated');
  const newMsg = collect(sVeli, 'message:new');
  await emit(s, 'group:removeMember', { groupId: group.id, userId: veli.userId });
  await settle();
  assert.equal(gone.length, 1);
  assert.equal(gone[0].groupId, group.id);
  assert.equal(upd.length, 1);
  assert.equal(upd[0].members.length, 2);
  // Çıkarılan artık oda mesajı almaz.
  await emit(s, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'sonra' });
  await settle();
  assert.equal(newMsg.filter((m) => m.body === 'sonra').length, 0);
  assert.equal((await get('/api/groups', veli.token)).body.length, 0);
  assert.equal((await get(`/api/messages?withGroup=${group.id}`, veli.token)).status, 403);
});

test('removeMember: geçersiz kimlikler hata verir, çökmez', async () => {
  const { s, group } = await makeGroup();
  for (const bad of [null, {}, 'x', -1, 0, { toString: 1 }]) {
    const r = await emit(s, 'group:removeMember', { groupId: group.id, userId: bad });
    assert.ok(r.error);
  }
  assert.ok((await emit(s, 'group:removeMember', { groupId: 'x', userId: ali.userId })).error);
  assert.ok((await emit(s, 'group:removeMember', undefined)).error);
});

test('delete: oluşturan ve yönetici siler; sıradan üye silemez; mesajlar ve üyelikler gider', async () => {
  const { s, group } = await makeGroup('G', [ali.userId]);
  await emit(s, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'bir' });
  const sAli = await open(ali.token);
  const removed = collect(sAli, 'group:removed');
  assert.equal((await emit(sAli, 'group:delete', { groupId: group.id })).error, 'Bunun için yetkin yok');
  const r = await emit(s, 'group:delete', { groupId: group.id });
  assert.equal(r.ok, true);
  await settle();
  assert.equal(removed.length, 1);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM groups WHERE id = ?').get(group.id).c, 0);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM group_members WHERE group_id = ?').get(group.id).c, 0);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM messages WHERE recipient_type = 'group' AND recipient_id = ?").get(group.id).c, 0);
  assert.equal((await emit(s, 'group:delete', { groupId: group.id })).error, 'Grup bulunamadı');
});

test('delete: yalnızca o grubun mesajları ve temizlik önerileri silinir; yönetici üye olmasa da siler', async () => {
  const { s, group } = await makeGroup('G', [ali.userId]);
  const { group: other } = await makeGroup('Diger', [ali.userId]);
  await emit(s, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'a' });
  await emit(s, 'message:send', { recipientType: 'group', recipientId: other.id, body: 'b' });
  await emit(s, 'message:send', { recipientType: 'user', recipientId: ali.userId, body: 'dm' });
  db.prepare("INSERT INTO cleanup_proposals (conv_key, created_at, message_ids_json, file_count, total_bytes, oldest_at) VALUES (?, 'x', '[1]', 1, 1, 'x')").run(`group:${group.id}`);
  const sa = await open(admin.token);
  assert.equal((await emit(sa, 'group:delete', { groupId: group.id })).ok, true);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM messages WHERE body IN ('b','dm')").get().c, 2);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM cleanup_proposals WHERE conv_key = ?").get(`group:${group.id}`).c, 0);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM groups WHERE id = ?').get(other.id).c, 1);
});

// ---- Gruptan kendi isteğiyle ayrılma (tasarım: 2026-12-09-grup-cikarma-silme-design.md, "Ayrılma") ----

test('group:leave: sıradan üye ayrılır, bilgi satırı yazılır, grubu artık görmez; kalanlara olay gider', async () => {
  const { s, group } = await makeGroup('G', [ali.userId, veli.userId]);
  const sVeli = await open(veli.token);
  const gone = collect(sVeli, 'group:removed');
  const sAli = await open(ali.token);
  const upd = collect(sAli, 'group:updated');
  const msgs = collect(sAli, 'message:new');
  const r = await emit(sVeli, 'group:leave', { groupId: group.id });
  await settle();
  assert.equal(r.ok, true);
  assert.deepEqual(memberIds(group.id), [burki.userId, ali.userId].sort((a, b) => a - b));
  assert.equal(gone.length, 1);
  assert.equal(upd.length, 1);
  assert.equal(msgs.at(-1).kind, 'system');
  assert.ok(msgs.at(-1).body.includes('ayrıldı'));
  assert.equal((await get('/api/groups', veli.token)).body.length, 0);
  assert.equal((await get(`/api/messages?withGroup=${group.id}`, veli.token)).status, 403);
  await emit(s, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'sonra' });
  await settle();
});

test('group:leave: kurucu ayrılamaz, üye olmayan ayrılamaz, geçersiz grup hata verir', async () => {
  const { s, group } = await makeGroup('G', [ali.userId]);
  assert.equal((await emit(s, 'group:leave', { groupId: group.id })).error, 'Grubu kuran kişi ayrılamaz; grubu silebilirsin.');
  const sVeli = await open(veli.token);
  assert.equal((await emit(sVeli, 'group:leave', { groupId: group.id })).error, 'Bu grubun üyesi değilsin');
  assert.ok((await emit(sVeli, 'group:leave', { groupId: 'x' })).error);
  assert.ok((await emit(sVeli, 'group:leave', {})).error);
  assert.deepEqual(memberIds(group.id), [burki.userId, ali.userId].sort((a, b) => a - b));
});
