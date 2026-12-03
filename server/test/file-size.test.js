import { test, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';
import { DatabaseSync } from 'node:sqlite';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-file-size-'));
const uploadsDir = path.join(tmp, 'uploads');
process.env.IPCHAT_DB_PATH = ':memory:';
process.env.IPCHAT_DATA_DIR = tmp;
process.env.IPCHAT_UPLOADS_DIR = uploadsDir;

const { db } = await import('../src/db.js');
const { migrate } = await import('../src/migrate.js');
const auth = await import('../src/auth.js');
const { attachSockets } = await import('../src/sockets/index.js');
const { messagesRouter } = await import('../src/routes/messages.js');
const { uploadRouter } = await import('../src/routes/upload.js');
const { uploadsStatic } = await import('../src/uploads.js');

const app = express();
app.use(express.json());
app.use('/uploads', uploadsStatic);
app.use('/api', messagesRouter);
app.use('/api', uploadRouter);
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
  fs.rmSync(tmp, { recursive: true, force: true });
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
async function upload(token, bytes, name = 'rapor.pdf', type = 'application/pdf') {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type }), name);
  const r = await fetch(`${base}/api/upload`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

let a, b;
beforeEach(() => {
  db.exec('DELETE FROM messages; DELETE FROM group_members; DELETE FROM groups; DELETE FROM sessions; DELETE FROM devices; DELETE FROM users;');
  auth.register('a', 'sifre123');
  auth.register('b', 'sifre123');
  db.prepare("UPDATE users SET status = 'active' WHERE username = 'b'").run();
  a = auth.login('a', 'sifre123');
  b = auth.login('b', 'sifre123');
});

const sizeOf = (id) => db.prepare('SELECT file_size FROM messages WHERE id = ?').get(id).file_size;

test('upload response carries the real byte size', async () => {
  const bytes = crypto.randomBytes(12345);
  const r = await upload(a.token, bytes);
  assert.equal(r.status, 200);
  assert.equal(r.body.fileSize, 12345);
  assert.equal(typeof r.body.fileSize, 'number');
  assert.equal(r.body.fileName, 'rapor.pdf');
  assert.match(r.body.url, /^\/uploads\/[0-9a-f]{32}\.pdf$/);
  assert.equal(fs.statSync(path.join(uploadsDir, path.basename(r.body.url))).size, 12345);
});

test('upload without a token is still refused', async () => {
  const form = new FormData();
  form.append('file', new Blob(['x']), 'x.txt');
  const r = await fetch(`${base}/api/upload`, { method: 'POST', body: form });
  assert.equal(r.status, 401);
});

test('message:send stores the size read from disk and ignores a forged fileSize', async () => {
  const up = await upload(a.token, crypto.randomBytes(777));
  const s = await open(a.token);
  const sb = await open(b.token);
  const got = new Promise((res) => sb.once('message:new', res));
  const r = await emit(s, 'message:send', {
    recipientType: 'user',
    recipientId: b.userId,
    fileUrl: up.body.url,
    fileName: up.body.fileName,
    fileType: up.body.fileType,
    fileSize: 999999999,
    file_size: 5,
  });
  assert.ok(r.message, JSON.stringify(r));
  assert.equal(r.message.file_size, 777);
  assert.equal(sizeOf(r.message.id), 777);
  assert.equal((await got).file_size, 777); // yayınlanan olay da taşır
});

test('a message without a file keeps file_size null', async () => {
  const s = await open(a.token);
  const r = await emit(s, 'message:send', { recipientType: 'user', recipientId: b.userId, body: 'merhaba', fileSize: 10 });
  assert.equal(r.message.body, 'merhaba');
  assert.equal(r.message.file_size, null);
});

test('a fileUrl outside uploads stores NULL size and does not read the file', async () => {
  // Yükleme klasörünün DIŞINDA gerçek bir dosya: yol atlatma çalışsaydı boyutu 17 okunurdu.
  fs.writeFileSync(path.join(tmp, 'secret.bin'), 'x'.repeat(17));
  // Klasörün İÇİNDE ama biçime uymayan adlarla gerçek dosyalar: yalnızca "dosya yok" yüzünden NULL olmadığını kanıtlar.
  const hex = crypto.randomBytes(16).toString('hex');
  const hex31 = hex.slice(1);
  const hexUpper = hex.toUpperCase();
  fs.writeFileSync(path.join(uploadsDir, hex31), 'x'.repeat(31));
  fs.writeFileSync(path.join(uploadsDir, hexUpper), 'x'.repeat(32));
  fs.writeFileSync(path.join(uploadsDir, `${hex}.tar.gz`), 'x'.repeat(33));
  fs.writeFileSync(path.join(uploadsDir, `${hex}.d-ocx`), 'x'.repeat(34));
  fs.writeFileSync(path.join(uploadsDir, 'plain.txt'), 'x'.repeat(35));
  fs.mkdirSync(path.join(uploadsDir, 'sub'), { recursive: true });
  fs.writeFileSync(path.join(uploadsDir, 'sub', `${hex}.txt`), 'x'.repeat(36));
  const sneaky = path.join(tmp, 'secret.bin');

  const attempts = [
    '/uploads/../secret.bin',
    `/uploads/${'a'.repeat(32)}/../../secret.bin`,
    '/uploads/%2e%2e%2fsecret.bin',
    '/uploads/..%2Fsecret.bin',
    '/uploads/..%252fsecret.bin',
    '/uploads/..\\secret.bin',
    '/uploads/%5c..%5csecret.bin',
    sneaky, // mutlak yol
    `file://${sneaky}`,
    `http://127.0.0.1/uploads/${hex}`,
    `/uploads/sub/${hex}.txt`,
    `/uploads/${hex31}`, // 31 hex
    `/uploads/${hexUpper}`, // büyük harf
    `/uploads/${hex}.tar.gz`, // başka uzantı biçimi
    `/uploads/${hex}.d-ocx`,
    `/uploads/${hex}.`,
    `/uploads/${hex}.txt?x=1`,
    `/uploads/${hex}.txt#a`,
    '/uploads/plain.txt',
    '/uploads/',
    '/uploads',
    '',
    `/uploads/${hex}\u0000.txt`,
    ` /uploads/${hex}.txt`,
    { toString: () => `/uploads/${hex}.txt` },
    ['/uploads/x'],
    12345,
    true,
  ];
  const s = await open(a.token);
  for (const fileUrl of attempts) {
    mock.method(fs, 'statSync');
    mock.method(fs, 'lstatSync');
    const calls = () => fs.statSync.mock.callCount() + fs.lstatSync.mock.callCount();
    const r = await emit(s, 'message:send', { recipientType: 'user', recipientId: b.userId, body: 'x', fileUrl, fileName: 'x', fileType: 'x' });
    const reads = calls();
    mock.restoreAll();
    if (r.error) continue; // gönderim reddedildi: yine de boyut yazılmadı
    assert.equal(r.message.file_size, null, `NULL olmalı: ${JSON.stringify(fileUrl)}`);
    assert.equal(sizeOf(r.message.id), null);
    assert.equal(reads, 0, `dosya sistemine dokunulmamalı: ${JSON.stringify(fileUrl)}`);
  }
  // Sunucu ayakta ve geçerli bir dosya hâlâ okunuyor
  const up = await upload(a.token, 'abc');
  const ok = await emit(s, 'message:send', { recipientType: 'user', recipientId: b.userId, fileUrl: up.body.url });
  assert.equal(ok.message.file_size, 3);
});

test('a missing file stores NULL and does not crash the handler', async () => {
  const s = await open(a.token);
  const missing = `/uploads/${crypto.randomBytes(16).toString('hex')}.pdf`;
  const r = await emit(s, 'message:send', { recipientType: 'user', recipientId: b.userId, fileUrl: missing, fileName: 'x.pdf' });
  assert.equal(r.message.file_size, null);
  assert.equal(sizeOf(r.message.id), null);
  // soket hâlâ çalışıyor
  const again = await emit(s, 'message:send', { recipientType: 'user', recipientId: b.userId, body: 'hâlâ buradayım' });
  assert.ok(again.message);
});

test('a directory named like an upload stores NULL', async () => {
  const name = crypto.randomBytes(16).toString('hex');
  fs.mkdirSync(path.join(uploadsDir, name));
  const s = await open(a.token);
  const r = await emit(s, 'message:send', { recipientType: 'user', recipientId: b.userId, fileUrl: `/uploads/${name}` });
  assert.equal(r.message.file_size, null);
});

test('a symlink inside uploads is not followed', async (t) => {
  const target = path.join(tmp, 'linktarget.bin');
  fs.writeFileSync(target, 'x'.repeat(50));
  const name = crypto.randomBytes(16).toString('hex');
  try {
    fs.symlinkSync(target, path.join(uploadsDir, name));
  } catch {
    return t.skip('symlink oluşturulamadı');
  }
  const s = await open(a.token);
  const r = await emit(s, 'message:send', { recipientType: 'user', recipientId: b.userId, fileUrl: `/uploads/${name}` });
  assert.equal(r.message.file_size, null);
});

test('history listing carries file_size, and old messages (no file_size) list with file_size null', async () => {
  // Eski mesaj: sütunu hiç yazmadan eklenir
  db.prepare('INSERT INTO messages (sender_id, recipient_type, recipient_id, body, file_url, file_name, file_type) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(a.userId, 'user', b.userId, null, '/uploads/eski.png', 'eski.png', 'image/png');
  const up = await upload(a.token, crypto.randomBytes(2048), 'yeni.png', 'image/png');
  const s = await open(a.token);
  await emit(s, 'message:send', { recipientType: 'user', recipientId: b.userId, fileUrl: up.body.url, fileName: 'yeni.png', fileType: 'image/png' });
  const r = await fetch(`${base}/api/messages?withUser=${b.userId}`, { headers: { Authorization: `Bearer ${a.token}` } });
  const list = await r.json();
  assert.equal(list.length, 2);
  assert.ok('file_size' in list[0]);
  assert.equal(list[0].file_size, null);
  assert.equal(list[1].file_size, 2048);
});

// --- Göç ---

const legacyMessages = () => {
  const h = new DatabaseSync(':memory:');
  h.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, pin_hash TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender_id INTEGER NOT NULL, recipient_type TEXT NOT NULL, recipient_id INTEGER NOT NULL, body TEXT, file_url TEXT, file_name TEXT, file_type TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));`);
  h.prepare("INSERT INTO users (username, password_hash) VALUES ('ali','x')").run();
  h.prepare("INSERT INTO messages (sender_id, recipient_type, recipient_id, body, file_url, file_name) VALUES (1,'user',2,'merhaba','/uploads/a.pdf','a.pdf')").run();
  h.prepare("INSERT INTO messages (sender_id, recipient_type, recipient_id, body) VALUES (1,'user',2,'ikinci')").run();
  return h;
};
const messageColumns = (h) => h.prepare('PRAGMA table_info(messages)').all().map((c) => c.name);

test('the migration adds file_size to an old database, is idempotent and keeps existing rows', () => {
  const h = legacyMessages();
  assert.ok(!messageColumns(h).includes('file_size'));
  migrate(h);
  migrate(h); // ikinci çağrı fırlatmaz
  const cols = messageColumns(h);
  assert.equal(cols.filter((c) => c === 'file_size').length, 1);
  const rows = h.prepare('SELECT body, file_url, file_size FROM messages ORDER BY id').all();
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => r.body), ['merhaba', 'ikinci']);
  assert.equal(rows[0].file_url, '/uploads/a.pdf');
  assert.deepEqual(rows.map((r) => r.file_size), [null, null]);
  h.prepare("INSERT INTO messages (sender_id, recipient_type, recipient_id, file_size) VALUES (1,'user',2,42)").run();
  migrate(h);
  assert.equal(h.prepare('SELECT file_size FROM messages WHERE id = 3').get().file_size, 42);
});

test('the migration tolerates a database with no messages table', () => {
  const h = new DatabaseSync(':memory:');
  h.exec('CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL)');
  assert.doesNotThrow(() => migrate(h));
  assert.equal(messageColumns(h).length, 0);
});

test('a database created fresh from db.js has exactly one file_size column', () => {
  assert.equal(messageColumns(db).filter((c) => c === 'file_size').length, 1);
  assert.doesNotThrow(() => migrate(db));
  assert.equal(messageColumns(db).filter((c) => c === 'file_size').length, 1);
});

// --- İndirme başlığı ---

async function stored(name = 'rapor.pdf') {
  const up = await upload(a.token, 'icerik', name);
  return up.body.url;
}

test('GET /uploads/<file>?name=… sends the sanitized filename and keeps attachment + nosniff', async () => {
  const url = await stored();
  const r = await fetch(`${base}${url}?name=${encodeURIComponent('Ödev raporu ğüş.pdf')}`);
  assert.equal(r.status, 200);
  assert.equal(await r.text(), 'icerik');
  assert.equal(
    r.headers.get('content-disposition'),
    `attachment; filename="_dev raporu ___.pdf"; filename*=UTF-8''%C3%96dev%20raporu%20%C4%9F%C3%BC%C5%9F.pdf`
  );
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});

test('?name= with CRLF, quotes and slashes cannot inject headers', async () => {
  const url = await stored();
  const evil = 'a"\r\nSet-Cookie: pwn=1\r\n/../b\\.pdf';
  const r = await fetch(`${base}${url}?name=${encodeURIComponent(evil)}`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('set-cookie'), null);
  const cd = r.headers.get('content-disposition');
  assert.match(cd, /^attachment; filename="[\x20-\x7e]*"; filename\*=UTF-8''[A-Za-z0-9%._~!$&+^`|#-]*$/);
  assert.ok(!cd.includes('\\') && !cd.includes('/'));
  assert.equal(cd.split('"').length, 3);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});

test('without name only attachment (and nosniff)', async () => {
  const url = await stored();
  const r = await fetch(`${base}${url}`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-disposition'), 'attachment');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  const empty = await fetch(`${base}${url}?name=`);
  assert.equal(empty.headers.get('content-disposition'), 'attachment');
  const bad = await fetch(`${base}${url}?name=${encodeURIComponent('///')}`);
  assert.equal(bad.headers.get('content-disposition'), 'attachment');
});

test('?name[]=a&name[]=b (array) and ?name[x]=y (object) do not crash and fall back to plain attachment', async () => {
  const url = await stored();
  for (const q of ['name[]=a&name[]=b', 'name[x]=y', 'name=a&name=b']) {
    const r = await fetch(`${base}${url}?${q}`);
    assert.equal(r.status, 200, q);
    assert.equal(r.headers.get('content-disposition'), 'attachment', q);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff', q);
  }
});

test('a missing upload is still 404 and path traversal over HTTP does not escape', async () => {
  fs.writeFileSync(path.join(tmp, 'outside.txt'), 'gizli');
  const r = await fetch(`${base}/uploads/${crypto.randomBytes(16).toString('hex')}.pdf`);
  assert.equal(r.status, 404);
  const t = await fetch(`${base}/uploads/..%2foutside.txt`);
  assert.notEqual(t.status, 200);
  assert.equal(t.status, 404); // express.static klasör dışı yolu dosya saymaz, sonraki katman 404 verir
  assert.notEqual(await t.text(), 'gizli');
});

// --- Yinelenen inceleme turu 1: uzaktan çökme, Türkçe ad, uzantı ---

const emitRaw = (s, payload) =>
  Promise.race([
    new Promise((res) => s.emit('message:send', payload, res)),
    new Promise((_, rej) => setTimeout(() => rej(new Error('ack gelmedi')), 3000)),
  ]);

test('a non-string body (true, [1], {}, 5) gets an ack and does not crash the server', async () => {
  const s = await open(a.token);
  for (const body of [true, [1], {}, 5, null, () => 1]) {
    const r = await emitRaw(s, { recipientType: 'user', recipientId: b.userId, body });
    assert.ok(r && r.error, `hata ack'i bekleniyordu: ${JSON.stringify(body)}`);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM messages').get().n, 0);
    // sunucu ayakta ve normal mesaj geçiyor
    const ok = await emitRaw(s, { recipientType: 'user', recipientId: b.userId, body: 'hâlâ buradayım' });
    assert.ok(ok.message, JSON.stringify(ok));
    db.exec('DELETE FROM messages');
  }
});

test('a non-string body next to a valid file stores the message with a null body', async () => {
  const up = await upload(a.token, 'abc');
  const s = await open(a.token);
  const r = await emitRaw(s, { recipientType: 'user', recipientId: b.userId, body: { x: 1 }, fileUrl: up.body.url, fileName: 'a.pdf' });
  assert.equal(r.message.body, null);
  assert.equal(r.message.file_size, 3);
});

test('odd types in the other message:send fields do not crash the server', async () => {
  const s = await open(a.token);
  const odd = [true, [1], {}, 5, '', 'x', null, undefined, NaN, [[1]], { toString: 1 }];
  for (const v of odd) {
    for (const field of ['recipientType', 'recipientId', 'fileUrl', 'fileName', 'fileType']) {
      const payload = { recipientType: 'user', recipientId: b.userId, body: 'x', [field]: v };
      const r = await emitRaw(s, payload);
      assert.ok(r && (r.message || r.error), `${field}=${JSON.stringify(v)}`);
    }
  }
  for (const payload of [null, undefined, 5, 'x', true, [], [1, 2]]) {
    const r = await emitRaw(s, payload);
    assert.ok(r.error);
  }
  const ok = await emitRaw(s, { recipientType: 'user', recipientId: b.userId, body: 'son' });
  assert.ok(ok.message);
});

test('group:create with odd types does not crash the server', async () => {
  const s = await open(a.token);
  const send = (payload) =>
    Promise.race([
      new Promise((res) => s.emit('group:create', payload, res)),
      new Promise((_, rej) => setTimeout(() => rej(new Error('ack gelmedi')), 3000)),
    ]);
  for (const name of [true, 5, [1], {}]) {
    const r = await send({ name, memberUserIds: [b.userId] });
    assert.ok(r.error, `name=${JSON.stringify(name)}`);
  }
  for (const ids of [[{}], [[1]], [true], [null], [NaN], [{ toString: 1 }], Array.from({ length: 40000 }, (_, i) => i + 1000)]) {
    const r = await send({ name: 'g', memberUserIds: ids });
    assert.ok(r.error, `ids=${JSON.stringify(ids).slice(0, 40)}`);
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM groups').get().n, 0);
  const ok = await send({ name: 'g', memberUserIds: [b.userId] });
  assert.ok(ok.group);
});

test('Turkish and emoji file names survive the upload (utf-8) and the stored name stays <hex>.<ext>', async () => {
  for (const name of ['Öğrenci ğüş.pdf', 'tatil 😀 fotoğrafı.png', 'İŞÇİ çalışması.docx']) {
    const r = await upload(a.token, 'abc', name);
    assert.equal(r.status, 200);
    assert.equal(r.body.fileName, name);
    const stored = path.basename(r.body.url);
    assert.match(stored, /^[0-9a-f]{32}\.(pdf|png|docx)$/);
    assert.ok(fs.existsSync(path.join(uploadsDir, stored)));
  }
});

test('an unusable extension is dropped at upload time and the message still gets a real size', async () => {
  const r = await upload(a.token, 'abcdef', 'x.d-ocx');
  assert.match(r.body.url, /^\/uploads\/[0-9a-f]{32}$/);
  assert.equal(r.body.fileName, 'x.d-ocx');
  const s = await open(a.token);
  const m = await emitRaw(s, { recipientType: 'user', recipientId: b.userId, fileUrl: r.body.url, fileName: r.body.fileName });
  assert.equal(m.message.file_size, 6);
  // çok uzun ve Unicode uzantılar da düşer
  for (const name of ['x.abcdefghijk', 'x.dösya', 'x.', 'noext']) {
    const u = await upload(a.token, 'z', name);
    assert.match(u.body.url, /^\/uploads\/[0-9a-f]{32}$/, name);
  }
});

test('alphanumeric extensions of up to 10 characters are kept (images keep .png/.jpg; upper case is lowered, see K1)', async () => {
  for (const [name, ext] of [['a.docx', '.docx'], ['a.webarchive', '.webarchive'], ['a.png', '.png'], ['a.jpg', '.jpg'], ['a.PNG', '.png'], ['a.tar.gz', '.gz']]) {
    const r = await upload(a.token, 'abcd', name, 'application/octet-stream');
    assert.match(r.body.url, new RegExp(`^/uploads/[0-9a-f]{32}${ext.replace('.', '\\.')}$`), name);
    const s = await open(a.token);
    const m = await emitRaw(s, { recipientType: 'user', recipientId: b.userId, fileUrl: r.body.url });
    assert.equal(m.message.file_size, 4, name);
  }
  const png = await upload(a.token, 'abcd', 'a.png', 'image/png');
  const got = await fetch(`${base}${png.body.url}`);
  assert.equal(got.headers.get('content-type'), 'image/png');
});

test('a foreign fileUrl is not stored: file fields are dropped and only the body is kept', async () => {
  const s = await open(a.token);
  const foreign = [
    'https://evil.example/x.exe',
    '//evil.example/rapor.pdf',
    'javascript:alert(1)',
    '/uploads/../secret.bin',
    `/uploads/${crypto.randomBytes(16).toString('hex').toUpperCase()}.pdf`,
  ];
  for (const fileUrl of foreign) {
    const r = await emit(s, 'message:send', { recipientType: 'user', recipientId: b.userId, body: 'merhaba', fileUrl, fileName: 'rapor.pdf', fileType: 'application/pdf' });
    assert.ok(r.message, JSON.stringify(r));
    assert.equal(r.message.body, 'merhaba');
    assert.equal(r.message.file_url, null, `saklanmamalı: ${fileUrl}`);
    assert.equal(r.message.file_name, null);
    assert.equal(r.message.file_type, null);
    // Gövdesiz: bugünkü gibi boş mesaj hatası
    const empty = await emit(s, 'message:send', { recipientType: 'user', recipientId: b.userId, fileUrl, fileName: 'rapor.pdf' });
    assert.equal(empty.error, 'Boş mesaj gönderilemez', fileUrl);
  }
  // Gerçek yükleme hâlâ çalışır
  const up = await upload(a.token, 'abcd', 'rapor.pdf');
  const ok = await emit(s, 'message:send', { recipientType: 'user', recipientId: b.userId, fileUrl: up.body.url, fileName: 'rapor.pdf', fileType: 'application/pdf' });
  assert.equal(ok.message.file_url, up.body.url);
  assert.equal(ok.message.file_name, 'rapor.pdf');
  assert.equal(ok.message.file_size, 4);
});

test('group file messages: a real upload is stored, a foreign fileUrl is dropped', async () => {
  const s = await open(a.token);
  const g = await new Promise((res) => s.emit('group:create', { name: 'g', memberUserIds: [b.userId] }, res));
  assert.ok(g.group, JSON.stringify(g));
  const up = await upload(a.token, 'abcde', 'tablo.xlsx');
  const ok = await emit(s, 'message:send', { recipientType: 'group', recipientId: g.group.id, fileUrl: up.body.url, fileName: 'tablo.xlsx' });
  assert.equal(ok.message.file_url, up.body.url);
  assert.equal(ok.message.file_size, 5);
  const bad = await emit(s, 'message:send', { recipientType: 'group', recipientId: g.group.id, body: 'x', fileUrl: 'https://evil.example/a.exe', fileName: 'a.pdf' });
  assert.equal(bad.message.file_url, null);
  assert.equal(bad.message.file_name, null);
});

test('K1: yüklenen dosyanın uzantısı küçük harfe çevrilir (.PNG ile .png büyük/küçük harfe duyarsız diskte aynı dosyadır)', async () => {
  const up = await upload(a.token, crypto.randomBytes(64), 'FOTO.PNG', 'image/png');
  assert.equal(up.status, 200);
  assert.match(up.body.url, /^\/uploads\/[0-9a-f]{32}\.png$/);
  assert.equal(fs.existsSync(path.join(uploadsDir, path.basename(up.body.url))), true);
});
