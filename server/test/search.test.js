import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';

process.env.IPCHAT_DB_PATH = ':memory:';
const { db } = await import('../src/db.js');
const auth = await import('../src/auth.js');
const { messagesRouter } = await import('../src/routes/messages.js');
const { foldText, SCAN_LIMIT } = await import('../src/search.js');

const app = express();
app.use(express.json());
app.use('/api', messagesRouter);
const server = http.createServer(app).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
after(() => server.close());

async function get(path, token) {
  const res = await fetch(base + path, { headers: { Authorization: `Bearer ${token}` } });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

const send = (senderId, type, recipientId, body, extra = {}) =>
  Number(
    db
      .prepare(
        'INSERT INTO messages (sender_id, recipient_type, recipient_id, body, file_name, kind) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(senderId, type, recipientId, body, extra.fileName ?? null, extra.kind ?? 'message').lastInsertRowid
  );

let ali, veli, can, aliToken, veliToken, canToken, grupId;
beforeEach(() => {
  db.exec(
    'DELETE FROM read_state; DELETE FROM messages; DELETE FROM group_members; DELETE FROM groups; DELETE FROM sessions; DELETE FROM devices; DELETE FROM users; DELETE FROM meta;'
  );
  const a = auth.register('ali', 'sifre123');
  ali = a.userId;
  aliToken = a.token;
  const v = auth.register('veli', 'sifre123');
  veli = v.userId;
  const c = auth.register('can', 'sifre123');
  can = c.userId;
  db.prepare("UPDATE users SET status = 'active'").run();
  veliToken = auth.login('veli', 'sifre123').token;
  canToken = auth.login('can', 'sifre123').token;
  grupId = Number(db.prepare('INSERT INTO groups (name, created_by) VALUES (?, ?)').run('sinif', ali).lastInsertRowid);
  db.prepare('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)').run(grupId, ali);
  db.prepare('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)').run(grupId, veli);
});

test('foldText Turkce katlar: I, İ, ı, ş, ğ, ç, ö, ü', () => {
  assert.equal(foldText('IŞIK'), 'isik');
  assert.equal(foldText('İSTANBUL'), 'istanbul');
  assert.equal(foldText('ığdır ÇÖĞÜŞ'), 'igdir cogus');
  assert.equal(foldText(null), '');
});

test('kimliksiz istek 401', async () => {
  assert.equal((await get(`/api/messages/search?withUser=${veli}&q=ab`, 'x')).status, 401);
  assert.equal((await get(`/api/messages/around?withUser=${veli}&id=1`, 'x')).status, 401);
});

test('Turkce katlama: "isik" mesajdaki "IŞIK" ve "ışık" ile eslesir', async () => {
  const a = send(veli, 'user', ali, 'Kapıdaki IŞIK yanıyor');
  const b = send(ali, 'user', veli, 'ışık söndü');
  send(ali, 'user', veli, 'alakasız');
  const r = await get(`/api/messages/search?withUser=${veli}&q=isik`, aliToken);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.results.map((m) => m.id), [b, a]); // yeniden eskiye
  assert.equal(r.body.truncated, false);
  assert.equal(r.body.nextBefore, null);
});

test('sonuc yalniz izin verilen alanlari icerir', async () => {
  send(veli, 'user', ali, 'merhaba dunya');
  const r = await get(`/api/messages/search?withUser=${veli}&q=merhaba`, aliToken);
  assert.deepEqual(Object.keys(r.body.results[0]).sort(), ['body', 'created_at', 'file_name', 'id', 'sender_id']);
});

test('birden cok sozcuk: hepsi gecmeli, sirasiz', async () => {
  const a = send(veli, 'user', ali, 'yarin sinav var');
  send(veli, 'user', ali, 'sinav bitti');
  const r = await get(`/api/messages/search?withUser=${veli}&q=${encodeURIComponent('VAR sınav')}`, aliToken);
  assert.deepEqual(r.body.results.map((m) => m.id), [a]);
});

test('dosya adi da aranir (govde bos olabilir)', async () => {
  const a = send(veli, 'user', ali, null, { fileName: 'Öğrenci Listesi.pdf' });
  const r = await get(`/api/messages/search?withUser=${veli}&q=ogrenci`, aliToken);
  assert.deepEqual(r.body.results.map((m) => m.id), [a]);
});

test('kisi aramasi yalniz iki tarafin mesajlarini tarar', async () => {
  send(veli, 'user', can, 'gizli plan');
  send(can, 'user', veli, 'gizli plan 2');
  const r = await get(`/api/messages/search?withUser=${veli}&q=gizli`, aliToken);
  assert.deepEqual(r.body.results, []);
});

test('grup aramasi: uye olmayan 403', async () => {
  send(ali, 'group', grupId, 'sinav tarihi');
  const r = await get(`/api/messages/search?withGroup=${grupId}&q=sinav`, canToken);
  assert.equal(r.status, 403);
});

test('grup aramasi: joined_message_id oncesi mesaj bulunmaz', async () => {
  const eski = send(ali, 'group', grupId, 'sinav eski');
  db.prepare('INSERT INTO group_members (group_id, user_id, joined_message_id) VALUES (?, ?, ?)').run(grupId, can, eski);
  const yeni = send(ali, 'group', grupId, 'sinav yeni');
  const r = await get(`/api/messages/search?withGroup=${grupId}&q=sinav`, canToken);
  assert.deepEqual(r.body.results.map((m) => m.id), [yeni]);
  const v = await get(`/api/messages/search?withGroup=${grupId}&q=sinav`, veliToken);
  assert.deepEqual(v.body.results.map((m) => m.id), [yeni, eski]);
});

test("kind='system' satirlari sonuca girmez", async () => {
  send(ali, 'group', grupId, 'Ali, Can’ı gruba ekledi', { kind: 'system' });
  const gercek = send(ali, 'group', grupId, 'gruba hos geldin');
  const r = await get(`/api/messages/search?withGroup=${grupId}&q=gruba`, aliToken);
  assert.deepEqual(r.body.results.map((m) => m.id), [gercek]);
});

test('q: kisa, uzun, eksik, dizi, bozuk limit/before 400', async () => {
  const p = `/api/messages/search?withUser=${veli}`;
  assert.equal((await get(`${p}&q=a`, aliToken)).status, 400);
  assert.equal((await get(`${p}&q=%20a%20`, aliToken)).status, 400); // kirpilinca 1 karakter
  assert.equal((await get(`${p}&q=${'x'.repeat(101)}`, aliToken)).status, 400);
  assert.equal((await get(`${p}`, aliToken)).status, 400);
  assert.equal((await get(`${p}&q=ab&q=cd`, aliToken)).status, 400);
  assert.equal((await get(`${p}&q=ab&limit=0`, aliToken)).status, 400);
  assert.equal((await get(`${p}&q=ab&limit=abc`, aliToken)).status, 400);
  assert.equal((await get(`${p}&q=ab&before=-3`, aliToken)).status, 400);
  assert.equal((await get(`${p}&q=ab&before=1.5`, aliToken)).status, 400);
  assert.equal((await get(`/api/messages/search?q=ab`, aliToken)).status, 400);
  assert.equal((await get(`/api/messages/search?withUser=abc&q=ab`, aliToken)).status, 400);
  assert.equal((await get(`/api/messages/search?withUser=${veli}&withGroup=${grupId}&q=ab`, aliToken)).status, 400);
  assert.equal((await get(`${'/api/messages/search'}?withUser[a]=1&q=ab`, aliToken)).status, 400);
  assert.equal((await get(`${p}&q=${'x'.repeat(100)}`, aliToken)).status, 200);
  assert.equal((await get(`${p}&q=ab`, aliToken)).status, 200);
});

test('limit ustu 50 e kisilir; sonraki sayfa before ile gelir', async () => {
  for (let i = 0; i < 7; i++) send(veli, 'user', ali, `merhaba ${i}`);
  const p1 = await get(`/api/messages/search?withUser=${veli}&q=merhaba&limit=3`, aliToken);
  assert.equal(p1.body.results.length, 3);
  assert.notEqual(p1.body.nextBefore, null);
  const p2 = await get(`/api/messages/search?withUser=${veli}&q=merhaba&limit=3&before=${p1.body.nextBefore}`, aliToken);
  assert.equal(p2.body.results.length, 3);
  assert.ok(p2.body.results[0].id < p1.body.results[2].id);
  const p3 = await get(`/api/messages/search?withUser=${veli}&q=merhaba&limit=3&before=${p2.body.nextBefore}`, aliToken);
  assert.equal(p3.body.results.length, 1);
  assert.equal(p3.body.nextBefore, null);
  assert.equal((await get(`/api/messages/search?withUser=${veli}&q=merhaba&limit=999`, aliToken)).body.results.length, 7);
});

test('500 luk gruplar arasinda eslesme kacmaz', async () => {
  const hedef = send(veli, 'user', ali, 'iğne');
  db.exec('BEGIN');
  const ins = db.prepare('INSERT INTO messages (sender_id, recipient_type, recipient_id, body) VALUES (?, ?, ?, ?)');
  for (let i = 0; i < 1200; i++) ins.run(veli, 'user', ali, `dolgu ${i}`);
  db.exec('COMMIT');
  const r = await get(`/api/messages/search?withUser=${veli}&q=igne`, aliToken);
  assert.deepEqual(r.body.results.map((m) => m.id), [hedef]);
  assert.equal(r.body.truncated, false);
});

test('tarama sinirina varilirsa truncated true ve nextBefore doner', async () => {
  assert.equal(SCAN_LIMIT, 20000);
  const hedef = send(veli, 'user', ali, 'iğne');
  db.exec('BEGIN');
  const ins = db.prepare('INSERT INTO messages (sender_id, recipient_type, recipient_id, body) VALUES (?, ?, ?, ?)');
  for (let i = 0; i < 20100; i++) ins.run(veli, 'user', ali, 'dolgu');
  db.exec('COMMIT');
  const r = await get(`/api/messages/search?withUser=${veli}&q=igne`, aliToken);
  assert.deepEqual(r.body.results, []);
  assert.equal(r.body.truncated, true);
  assert.ok(Number.isInteger(r.body.nextBefore));
  const r2 = await get(`/api/messages/search?withUser=${veli}&q=igne&before=${r.body.nextBefore}`, aliToken);
  assert.deepEqual(r2.body.results.map((m) => m.id), [hedef]);
  assert.equal(r2.body.truncated, false);
});

test('around: hedef cevresini artan sirada doner', async () => {
  const ids = [];
  for (let i = 0; i < 10; i++) ids.push(send(i % 2 ? ali : veli, 'user', i % 2 ? veli : ali, `m${i}`));
  const r = await get(`/api/messages/around?withUser=${veli}&id=${ids[5]}&radius=2`, aliToken);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.map((m) => m.id), ids.slice(3, 8));
});

test('around: baska konusmanin mesaji 404, bozuk girdi 400', async () => {
  const gizli = send(veli, 'user', can, 'gizli');
  assert.equal((await get(`/api/messages/around?withUser=${veli}&id=${gizli}`, aliToken)).status, 404);
  assert.equal((await get(`/api/messages/around?withUser=${veli}&id=abc`, aliToken)).status, 400);
  assert.equal((await get(`/api/messages/around?withUser=${veli}`, aliToken)).status, 400);
  assert.equal((await get(`/api/messages/around?id=3`, aliToken)).status, 400);
});

test('around: grupta ayni gorunurluk siniri; sinirdan onceki hedef 404, pencere sinirin altina inmez', async () => {
  const m1 = send(ali, 'group', grupId, 'bir');
  const m2 = send(ali, 'group', grupId, 'iki');
  db.prepare('INSERT INTO group_members (group_id, user_id, joined_message_id) VALUES (?, ?, ?)').run(grupId, can, m2);
  const m3 = send(ali, 'group', grupId, 'uc');
  const m4 = send(ali, 'group', grupId, 'dort');
  assert.equal((await get(`/api/messages/around?withGroup=${grupId}&id=${m1}`, canToken)).status, 404);
  assert.equal((await get(`/api/messages/around?withGroup=${grupId}&id=${m2}`, canToken)).status, 404);
  const r = await get(`/api/messages/around?withGroup=${grupId}&id=${m3}&radius=10`, canToken);
  assert.deepEqual(r.body.map((m) => m.id), [m3, m4]);
  assert.equal((await get(`/api/messages/around?withGroup=${grupId}&id=${m3}`, 'bozuk')).status, 401);
});

test('around: uye olmayan grupta 403; system satiri hedef olamaz', async () => {
  const sys = send(ali, 'group', grupId, 'Ali ekledi', { kind: 'system' });
  assert.equal((await get(`/api/messages/around?withGroup=${grupId}&id=${sys}`, aliToken)).status, 404);
  assert.equal((await get(`/api/messages/around?withGroup=${grupId}&id=${sys}`, canToken)).status, 403);
});

test('kisi aramasi: iki yon dizinli okunur (tam tarama yok), sirali ve sayfalanir', async () => {
  const { conversationScope, searchSql, searchParams } = await import('../src/search.js');
  const scope = conversationScope({ withUser: String(veli) }, { id: ali });
  const plan = db.prepare(`EXPLAIN QUERY PLAN ${searchSql(scope)}`).all(...searchParams(scope, null, 500)).map((r) => r.detail).join('\n');
  assert.doesNotMatch(plan, /idx_messages_unread/);
  assert.match(plan, /idx_messages_conversation/);
  assert.doesNotMatch(plan, /SCAN messages/);
  assert.equal((plan.match(/SEARCH messages USING INDEX idx_messages_conversation \(recipient_type=\? AND recipient_id=\? AND sender_id=\?/g) || []).length, 2); // her yon sender_id dahil
  // (kalan TEMP B-TREE yalnizca kol basina en cok CHUNK satirlik LIMIT'li alt sorgudadir)
  // iki yonden karisik mesajlar yeniden eskiye gelir; before/limit dogru sayfalar
  const ids = [];
  for (let i = 0; i < 7; i++) ids.push(i % 3 ? send(ali, 'user', veli, `kayit ${i}`) : send(veli, 'user', ali, `kayit ${i}`));
  send(can, 'user', ali, 'kayit baska');
  const p1 = await get(`/api/messages/search?withUser=${veli}&q=kayit&limit=3`, aliToken);
  assert.deepEqual(p1.body.results.map((m) => m.id), [ids[6], ids[5], ids[4]]);
  const p2 = await get(`/api/messages/search?withUser=${veli}&q=kayit&limit=3&before=${p1.body.nextBefore}`, aliToken);
  assert.deepEqual(p2.body.results.map((m) => m.id), [ids[3], ids[2], ids[1]]);
  const p3 = await get(`/api/messages/search?withUser=${veli}&q=kayit&limit=3&before=${p2.body.nextBefore}`, aliToken);
  assert.deepEqual(p3.body.results.map((m) => m.id), [ids[0]]);
});
