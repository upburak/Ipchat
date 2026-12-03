// Yanıtla/alıntıla (tasarım 2026-12-03-yanitla-alintila-design.md): doğrulama ve izleyici başına önizleme.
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

const app = express();
app.use(express.json());
app.use('/api', messagesRouter);
const server = http.createServer(app);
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

// Ack gelmezse test asılı kalmasın: 3 sn sonra hata ile başarısız olur.
const emit = (s, ev, payload) =>
  new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error(`${ev}: ack gelmedi (3 sn)`)), 3000);
    s.emit(ev, payload, (r) => {
      clearTimeout(t);
      res(r);
    });
  });
async function open(token) {
  const s = connect(base, { auth: { token }, transports: ['websocket'] });
  clients.push(s);
  s.seen = [];
  s.on('message:new', (m) => s.seen.push(m));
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
const tick = () => new Promise((r) => setTimeout(r, 80));
const SECRET = 'GIZLI-ESKI-ICERIK';

let ali, veli, can, ayse; // { token, userId }
beforeEach(() => {
  db.exec('DELETE FROM read_state; DELETE FROM messages; DELETE FROM group_members; DELETE FROM groups; DELETE FROM sessions; DELETE FROM devices; DELETE FROM users;');
  for (const n of ['ali', 'veli', 'can', 'ayse']) auth.register(n, 'sifre123');
  db.prepare("UPDATE users SET status = 'active'").run();
  db.prepare("UPDATE users SET is_admin = 1 WHERE username = 'ali'").run();
  ali = auth.login('ali', 'sifre123');
  veli = auth.login('veli', 'sifre123');
  can = auth.login('can', 'sifre123');
  ayse = auth.login('ayse', 'sifre123');
});

async function directPair() {
  const sa = await open(ali.token);
  const sv = await open(veli.token);
  const first = await emit(sa, 'message:send', { recipientType: 'user', recipientId: veli.userId, body: 'Merhaba nasılsın' });
  return { sa, sv, first: first.message };
}

test('geçerli yanıt: ack ve iki tarafın canlı yayını önizleme taşır', async () => {
  const { sa, sv, first } = await directPair();
  const r = await emit(sv, 'message:send', { recipientType: 'user', recipientId: ali.userId, body: 'iyiyim', replyToId: first.id });
  assert.ok(r.message, JSON.stringify(r));
  assert.equal(r.message.reply_to_id, first.id);
  assert.equal(r.message.reply.id, first.id);
  assert.equal(r.message.reply.senderName, 'ali');
  assert.equal(r.message.reply.text, 'Merhaba nasılsın');
  assert.ok(!r.message.reply.unavailable);
  await tick();
  const live = sa.seen.find((m) => m.id === r.message.id);
  assert.equal(live.reply.text, 'Merhaba nasılsın');
});

test('replyToId sayısal metin olabilir; yanıtsız mesajda reply alanı yok', async () => {
  const { sv, first } = await directPair();
  const r = await emit(sv, 'message:send', { recipientType: 'user', recipientId: ali.userId, body: 'x', replyToId: String(first.id) });
  assert.equal(r.message.reply.id, first.id);
  const plain = await emit(sv, 'message:send', { recipientType: 'user', recipientId: ali.userId, body: 'y' });
  assert.equal(plain.message.reply, undefined);
  const nul = await emit(sv, 'message:send', { recipientType: 'user', recipientId: ali.userId, body: 'z', replyToId: null });
  assert.equal(nul.message.reply_to_id, null);
});

test('bozuk replyToId türleri ve olmayan/başka konuşma/system hedefi: ack hatası, mesaj gitmez', async () => {
  const { sv, first } = await directPair();
  const sc = await open(can.token);
  const other = (await emit(sc, 'message:send', { recipientType: 'user', recipientId: ali.userId, body: 'başka konuşma' })).message;
  const g = (await emit(sv, 'group:create', { name: 'g', memberUserIds: [ali.userId] })).group;
  const sys = db.prepare("INSERT INTO messages (sender_id, recipient_type, recipient_id, body, kind) VALUES (?, 'group', ?, 'bilgi', 'system')").run(veli.userId, g.id);
  const before = db.prepare('SELECT COUNT(*) AS n FROM messages').get().n;
  const bad = [{}, [], [1], true, 'abc', '1.5', 1.5, 0, -1, 99999, other.id, Number(sys.lastInsertRowid)];
  for (const replyToId of bad) {
    const r = await emit(sv, 'message:send', { recipientType: 'user', recipientId: ali.userId, body: 'x', replyToId });
    assert.ok(r.error, `kabul edilmemeliydi: ${JSON.stringify(replyToId)}`);
  }
  // 1:1 mesajı başka bir konuşmaya (gruba) taşınamaz
  const r2 = await emit(sv, 'message:send', { recipientType: 'group', recipientId: g.id, body: 'x', replyToId: first.id });
  assert.ok(r2.error);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM messages').get().n, before);
});

test('başka konuşmadaki mesaj: üçüncü kişinin yazışmasına yanıt verilemez', async () => {
  const { first } = await directPair();
  const sc = await open(can.token);
  const r = await emit(sc, 'message:send', { recipientType: 'user', recipientId: ali.userId, body: 'x', replyToId: first.id });
  assert.equal(r.error, 'Yanıtlanan mesaj bulunamadı');
});

test('geçmiş, around ve arama yanıt önizlemesini taşır', async () => {
  const { sv, first } = await directPair();
  const r = await emit(sv, 'message:send', { recipientType: 'user', recipientId: ali.userId, body: 'cevapxyz', replyToId: first.id });
  const hist = await get(`/api/messages?withUser=${veli.userId}`, ali.token);
  assert.equal(hist.body.find((m) => m.id === r.message.id).reply.text, 'Merhaba nasılsın');
  const around = await get(`/api/messages/around?withUser=${veli.userId}&id=${first.id}`, ali.token);
  assert.equal(around.body.find((m) => m.id === r.message.id).reply.text, 'Merhaba nasılsın');
  const found = await get(`/api/messages/search?withUser=${veli.userId}&q=cevapxyz`, ali.token);
  assert.equal(found.body.results[0].reply.text, 'Merhaba nasılsın');
});

test('önizleme 140 karakterle sınırlı (üç noktalı), dosya mesajı ad/tür taşır', async () => {
  const sa = await open(ali.token);
  const sv = await open(veli.token);
  const long = (await emit(sa, 'message:send', { recipientType: 'user', recipientId: veli.userId, body: 'ğ'.repeat(300) })).message;
  const r = await emit(sv, 'message:send', { recipientType: 'user', recipientId: ali.userId, body: 'x', replyToId: long.id });
  assert.equal([...r.message.reply.text].length, 140);
  assert.ok(r.message.reply.text.endsWith('…'));
  const fid = `/uploads/${'a'.repeat(32)}.pdf`;
  const file = (await emit(sa, 'message:send', { recipientType: 'user', recipientId: veli.userId, fileUrl: fid, fileName: 'rapor.pdf', fileType: 'application/pdf' })).message;
  const r2 = await emit(sv, 'message:send', { recipientType: 'user', recipientId: ali.userId, body: 'tamam', replyToId: file.id });
  assert.equal(r2.message.reply.fileName, 'rapor.pdf');
  assert.equal(r2.message.reply.fileType, 'application/pdf');
  assert.equal(r2.message.reply.text, null);
});

test('silinmiş kullanıcı: ad maskelenir, içerik görünür kalır', async () => {
  const { sa, sv, first } = await directPair();
  db.prepare("UPDATE users SET status = 'deleted', username = 'silinmis-1', display_name = NULL WHERE id = ?").run(ali.userId);
  const r = await emit(sv, 'message:send', { recipientType: 'user', recipientId: ali.userId, body: 'x', replyToId: first.id });
  // silinmiş alıcıya gönderilemez; geçmişte maske denetlenir
  assert.ok(r.error);
  db.prepare("INSERT INTO messages (sender_id, recipient_type, recipient_id, body, reply_to_id) VALUES (?, 'user', ?, 'y', ?)").run(veli.userId, ali.userId, first.id);
  const hist = await get(`/api/messages?withUser=${ali.userId}`, veli.token);
  const m = hist.body.find((x) => x.body === 'y');
  assert.equal(m.reply.senderName, 'Silinmiş kullanıcı');
  assert.equal(m.reply.text, 'Merhaba nasılsın');
  assert.ok(!JSON.stringify(m.reply).includes('silinmis-'));
  void sa;
});

test('görünen ad varsa önizlemede o kullanılır', async () => {
  const { sv, first } = await directPair();
  db.prepare("UPDATE users SET display_name = 'Ali Hoca' WHERE id = ?").run(ali.userId);
  const r = await emit(sv, 'message:send', { recipientType: 'user', recipientId: ali.userId, body: 'x', replyToId: first.id });
  assert.equal(r.message.reply.senderName, 'Ali Hoca');
});

// ---- Grup: sonradan eklenen üyeye görünmeyen asıl mesaj hiçbir yoldan sızmaz ----
async function groupScenario() {
  const sa = await open(ali.token);
  const sv = await open(veli.token);
  const { group } = await emit(sa, 'group:create', { name: 'sınıf', memberUserIds: [veli.userId] });
  const old = (await emit(sa, 'message:send', { recipientType: 'group', recipientId: group.id, body: SECRET })).message;
  const add = await emit(sa, 'group:addMembers', { groupId: group.id, userIds: [can.userId] });
  assert.equal(add.ok, true);
  const sc = await open(can.token);
  await tick();
  return { sa, sv, sc, group, old };
}

test('grup: yeni üye eski mesaja yanıt veremez', async () => {
  const { sc, group, old } = await groupScenario();
  const r = await emit(sc, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'x', replyToId: old.id });
  assert.equal(r.error, 'Yanıtlanan mesaj bulunamadı');
});

test('grup: canlı yayın üye başına hesaplanır; yeni üye içeriği görmez, eski üye görür', async () => {
  const { sa, sv, sc, group, old } = await groupScenario();
  const r = await emit(sv, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'katılıyorum', replyToId: old.id });
  assert.ok(r.message);
  assert.equal(r.message.reply.text, SECRET); // gönderen (eski üye) görür
  await tick();
  const forAli = sa.seen.find((m) => m.id === r.message.id);
  assert.equal(forAli.reply.text, SECRET);
  const forCan = sc.seen.find((m) => m.id === r.message.id);
  assert.deepEqual(forCan.reply, { id: old.id, unavailable: true });
  assert.ok(!JSON.stringify(forCan).includes(SECRET));
  assert.ok(!JSON.stringify(forCan).includes('senderName'));
});

test('grup: geçmiş, around ve arama yeni üyeye asıl içeriği sızdırmaz', async () => {
  const { sv, sc, group, old } = await groupScenario();
  const r = await emit(sv, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'katılıyorum arama', replyToId: old.id });
  const hist = await get(`/api/messages?withGroup=${group.id}`, can.token);
  const raw = JSON.stringify(hist.body);
  assert.ok(!raw.includes(SECRET));
  assert.deepEqual(hist.body.find((m) => m.id === r.message.id).reply, { id: old.id, unavailable: true });
  const around = await get(`/api/messages/around?withGroup=${group.id}&id=${r.message.id}`, can.token);
  assert.equal(around.status, 200);
  assert.ok(!JSON.stringify(around.body).includes(SECRET));
  assert.deepEqual(around.body.find((m) => m.id === r.message.id).reply, { id: old.id, unavailable: true });
  const found = await get(`/api/messages/search?withGroup=${group.id}&q=arama`, can.token);
  assert.ok(!JSON.stringify(found.body).includes(SECRET));
  assert.deepEqual(found.body.results[0].reply, { id: old.id, unavailable: true });
  // eski üye aynı yolları tam önizlemeyle görür
  const histOld = await get(`/api/messages?withGroup=${group.id}`, veli.token);
  assert.equal(histOld.body.find((m) => m.id === r.message.id).reply.text, SECRET);
  void sc;
});

test('grup: yeni üyenin kendi yanıtı (görünür mesaja) tam önizleme alır', async () => {
  const { sa, sc, group } = await groupScenario();
  const mine = (await emit(sa, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'yeni mesaj' })).message;
  const r = await emit(sc, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'ok', replyToId: mine.id });
  assert.equal(r.message.reply.text, 'yeni mesaj');
});

test('grup: üye olmayan (başka grup) ve yanıtsız yayın etkilenmez', async () => {
  const { sa, sv, sc, group } = await groupScenario();
  const plain = (await emit(sv, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'düz' })).message;
  await tick();
  for (const s of [sa, sc]) assert.equal(s.seen.filter((m) => m.id === plain.id).length, 1);
  // üye olmayan, başka grubun mesajına yanıt veremez
  const sy = await open(ayse.token);
  const r = await emit(sy, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'x', replyToId: plain.id });
  assert.ok(r.error);
});

test('grup: aynı kullanıcının iki soketi de tek yayın alır', async () => {
  const { sv, group, old } = await groupScenario();
  const sc2 = await open(can.token);
  const r = await emit(sv, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'çift', replyToId: old.id });
  await tick();
  assert.equal(sc2.seen.filter((m) => m.id === r.message.id).length, 1);
});

// ---- Başka grup / system satırı yalıtımı (reply.js visibleTo mutasyon boşlukları) ----
test('grup: iki grubun ortak üyesi A grubunda B grubunun mesajına yanıt veremez', async () => {
  const sa = await open(ali.token);
  const sv = await open(veli.token);
  const ga = (await emit(sa, 'group:create', { name: 'A', memberUserIds: [veli.userId] })).group;
  const gb = (await emit(sa, 'group:create', { name: 'B', memberUserIds: [veli.userId] })).group;
  const inB = (await emit(sa, 'message:send', { recipientType: 'group', recipientId: gb.id, body: 'B grubu içeriği' })).message;
  const before = db.prepare('SELECT COUNT(*) AS n FROM messages').get().n;
  const r = await emit(sv, 'message:send', { recipientType: 'group', recipientId: ga.id, body: 'x', replyToId: inB.id });
  assert.equal(r.error, 'Yanıtlanan mesaj bulunamadı');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM messages').get().n, before);
});

test('grup: yalnızca A üyesi olan, B grubunun mesajına A grubunda yanıt veremez', async () => {
  const sa = await open(ali.token);
  const sc = await open(can.token);
  const ga = (await emit(sa, 'group:create', { name: 'A', memberUserIds: [can.userId] })).group;
  const gb = (await emit(sa, 'group:create', { name: 'B', memberUserIds: [veli.userId] })).group;
  const inB = (await emit(sa, 'message:send', { recipientType: 'group', recipientId: gb.id, body: 'B grubu içeriği' })).message;
  const r = await emit(sc, 'message:send', { recipientType: 'group', recipientId: ga.id, body: 'x', replyToId: inB.id });
  assert.equal(r.error, 'Yanıtlanan mesaj bulunamadı');
});

test('grup: aynı grupta system satırına yanıt verilemez', async () => {
  const sa = await open(ali.token);
  const sv = await open(veli.token);
  const g = (await emit(sa, 'group:create', { name: 'g', memberUserIds: [veli.userId] })).group;
  const sys = db.prepare("INSERT INTO messages (sender_id, recipient_type, recipient_id, body, kind) VALUES (?, 'group', ?, 'bilgi', 'system')").run(ali.userId, g.id);
  const r = await emit(sv, 'message:send', { recipientType: 'group', recipientId: g.id, body: 'x', replyToId: Number(sys.lastInsertRowid) });
  assert.equal(r.error, 'Yanıtlanan mesaj bulunamadı');
});

// ---- Yanıtlı grup mesajında asıl mesaj bir kez okunur ----
test('yanıtlı grup mesajı: çok üyede de görenlere tam, görmeyenlere maskeli önizleme gider', async () => {
  const { sv, sc, group, old } = await groupScenario();
  const ins = db.prepare('INSERT INTO group_members (group_id, user_id, joined_message_id) VALUES (?, ?, ?)');
  const stmt = db.prepare("INSERT INTO users (username, password_hash, status) VALUES (?, 'x', 'active')");
  const maxId = db.prepare('SELECT MAX(id) AS m FROM messages').get().m;
  for (let i = 0; i < 50; i++) {
    const uid = Number(stmt.run(`toplu${i}`).lastInsertRowid);
    ins.run(group.id, uid, i % 2 ? 0 : maxId + 1000);
  }
  const r = await emit(sv, 'message:send', { recipientType: 'group', recipientId: group.id, body: 'çok', replyToId: old.id });
  assert.equal(r.message.reply.text, SECRET);
  await tick();
  assert.deepEqual(sc.seen.find((m) => m.id === r.message.id).reply, { id: old.id, unavailable: true });
});

test('GET /messages limit: üst sınır 500, geçersiz değer 50', async () => {
  const ins = db.prepare("INSERT INTO messages (sender_id, recipient_type, recipient_id, body) VALUES (?, 'user', ?, 'm')");
  for (let i = 0; i < 600; i++) ins.run(ali.userId, veli.userId);
  const n = async (q) => (await get(`/api/messages?withUser=${veli.userId}${q}`, ali.token)).body.length;
  assert.equal(await n(''), 50);
  assert.equal(await n('&limit=10'), 10);
  assert.equal(await n('&limit=100000'), 500);
  assert.equal(await n('&limit=abc'), 50);
  assert.equal(await n('&limit=-5'), 50);
  assert.equal(await n('&limit=0'), 50);
  assert.equal(await n('&limit=1.5'), 50);
});
