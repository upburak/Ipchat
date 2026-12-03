// Dosya temizliği: gerçek Socket.IO + HTTP üzerinden (cleanup:list/approve, yayınlar, yönetici uçları, İlet koruması).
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

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-cleanup-sock-'));
const uploadsDir = path.join(tmp, 'uploads');
process.env.IPCHAT_DB_PATH = ':memory:';
process.env.IPCHAT_DATA_DIR = tmp;
process.env.IPCHAT_UPLOADS_DIR = uploadsDir;

const { db } = await import('../src/db.js');
const auth = await import('../src/auth.js');
const C = await import('../src/cleanup.js');
const { attachSockets } = await import('../src/sockets/index.js');
const { messagesRouter } = await import('../src/routes/messages.js');
const { createAdminRouter } = await import('../src/routes/admin.js');

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 3, 12, 0, 0);
C.setClock(() => NOW);
const ago = (d) => C.sqlTime(NOW - d * DAY);

const app = express();
app.use(express.json());
const server = http.createServer(app);
const io = new Server(server);
attachSockets(io);
app.use('/api', createAdminRouter(io));
app.use('/api', messagesRouter);
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const clients = [];
after(() => {
  C.setClock(null);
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
// Bir olayı yakalayan kutu (olay gelmediğini de sınamak için).
function listen(s, ev) {
  const got = [];
  s.on(ev, (p) => got.push(p));
  return got;
}
const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));
async function http_(method, url, token) {
  const r = await fetch(base + url, { method, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
function fileOnDisk(bytes = 100) {
  const name = crypto.randomBytes(16).toString('hex') + '.pdf';
  fs.writeFileSync(path.join(uploadsDir, name), Buffer.alloc(bytes, 1));
  return `/uploads/${name}`;
}
const onDisk = (url) => fs.existsSync(path.join(uploadsDir, url.replace('/uploads/', '')));
function msg({ from, to, type = 'user', url, days = 100 }) {
  return Number(
    db
      .prepare(
        `INSERT INTO messages (sender_id, recipient_type, recipient_id, file_url, file_name, file_type, file_size, created_at)
         VALUES (?, ?, ?, ?, 'rapor.pdf', 'application/pdf', 100, ?)`
      )
      .run(from, type, to, url, ago(days)).lastInsertRowid
  );
}

let admin, b, c, d;
beforeEach(() => {
  db.exec(
    "DELETE FROM cleanup_approvals; DELETE FROM cleanup_proposals; DELETE FROM read_state; DELETE FROM messages; DELETE FROM group_members; DELETE FROM groups; DELETE FROM sessions; DELETE FROM devices; DELETE FROM users; DELETE FROM sqlite_sequence WHERE name = 'cleanup_proposals';"
  );
  for (const f of fs.readdirSync(uploadsDir)) fs.rmSync(path.join(uploadsDir, f), { recursive: true, force: true });
  auth.register('yonetici', 'sifre123');
  for (const n of ['ali', 'veli', 'can']) auth.register(n, 'sifre123');
  db.prepare("UPDATE users SET status = 'active' WHERE username IN ('ali', 'veli', 'can')").run();
  admin = auth.login('yonetici', 'sifre123');
  b = auth.login('ali', 'sifre123');
  c = auth.login('veli', 'sifre123');
  d = auth.login('can', 'sifre123');
});

test('cleanup:list yalnızca onaylayacağı açık teklifleri döner; bozuk yük çökertmez', async () => {
  msg({ from: b.userId, to: c.userId, url: fileOnDisk() });
  C.createProposals(NOW);
  const sb = await open(b.token);
  const sd = await open(d.token);
  const lb = await emit(sb, 'cleanup:list');
  assert.equal(lb.proposals.length, 1);
  assert.equal(lb.proposals[0].peerId, c.userId);
  assert.deepEqual((await emit(sd, 'cleanup:list')).proposals, []);
  // ack'siz ve bozuk yükler
  sb.emit('cleanup:list');
  sb.emit('cleanup:approve');
  sb.emit('cleanup:approve', null);
  sb.emit('cleanup:approve', { proposalId: { toString: 1 } });
  for (const bad of [undefined, null, 'x', {}, { proposalId: [] }, { proposalId: {} }, { proposalId: true }, { proposalId: -3 }]) {
    const r = await emit(sb, 'cleanup:approve', bad);
    assert.ok(r.error, JSON.stringify(bad));
  }
  assert.equal((await emit(sb, 'cleanup:list')).proposals.length, 1, 'sunucu hâlâ ayakta');
});

test('onay akışı: karşı tarafa cleanup:updated (k/n), tam onayda cleanup:done; üçüncü kişiye hiçbir şey gitmez', async () => {
  const u = fileOnDisk();
  const m = msg({ from: b.userId, to: c.userId, url: u });
  C.createProposals(NOW);
  const sb = await open(b.token);
  const sc = await open(c.token);
  const sd = await open(d.token);
  const upC = listen(sc, 'cleanup:updated');
  const doneB = listen(sb, 'cleanup:done');
  const doneC = listen(sc, 'cleanup:done');
  const upD = listen(sd, 'cleanup:updated');
  const doneD = listen(sd, 'cleanup:done');

  const r1 = await emit(sb, 'cleanup:approve', { proposalId: 1 });
  assert.equal(r1.ok, true);
  assert.equal(r1.proposal.approvedCount, 1);
  await wait();
  assert.equal(upC.length, 1);
  assert.equal(upC[0].approvedCount, 1);
  assert.equal(upC[0].approvedByMe, false);
  assert.equal(upC[0].status, 'open');
  assert.equal(onDisk(u), true);

  const r2 = await emit(sc, 'cleanup:approve', { proposalId: 1 });
  assert.equal(r2.ok, true);
  await wait();
  assert.equal(onDisk(u), false);
  assert.deepEqual(doneB.map((x) => x.messageIds), [[m]]);
  assert.deepEqual(doneC.map((x) => x.messageIds), [[m]]);
  assert.equal(upC.at(-1).status, 'done');
  assert.deepEqual([upD.length, doneD.length], [0, 0]);

  // Üçüncü kişi (konuşmada yok) onaylayamaz
  assert.ok((await emit(sd, 'cleanup:approve', { proposalId: 1 })).error);

  // Geçmişte temizlenmiş işareti görünür; ad/tür/boyut yerinde
  const hist = await http_('GET', `/api/messages?withUser=${c.userId}`, b.token);
  assert.equal(hist.body[0].file_cleaned_at, C.sqlTime(NOW));
  assert.equal(hist.body[0].file_name, 'rapor.pdf');
});

test('grup: cleanup:done yalnızca mesajı görebilenlere gider (sonradan eklenen üye görmez)', async () => {
  const g = Number(db.prepare('INSERT INTO groups (name, created_by) VALUES (?, ?)').run('Grup', b.userId).lastInsertRowid);
  for (const u of [b, c]) db.prepare('INSERT INTO group_members (group_id, user_id, joined_message_id) VALUES (?, ?, 0)').run(g, u.userId);
  const u = fileOnDisk();
  const m = msg({ from: b.userId, to: g, type: 'group', url: u });
  db.prepare('INSERT INTO group_members (group_id, user_id, joined_message_id) VALUES (?, ?, ?)').run(g, d.userId, m);
  C.createProposals(NOW);
  const sb = await open(b.token);
  const sc = await open(c.token);
  const sd = await open(d.token);
  const doneD = listen(sd, 'cleanup:done');
  const upD = listen(sd, 'cleanup:updated');
  const doneC = listen(sc, 'cleanup:done');
  assert.deepEqual((await emit(sd, 'cleanup:list')).proposals, []);
  await emit(sb, 'cleanup:approve', { proposalId: 1 });
  await emit(sc, 'cleanup:approve', { proposalId: 1 });
  await wait();
  assert.equal(onDisk(u), false);
  assert.deepEqual(doneC.map((x) => x.messageIds), [[m]]);
  assert.deepEqual([doneD.length, upD.length], [0, 0]);
});

test('temizlenmiş dosya adresi yeniden iletilemez; başka dosya iletilebilir', async () => {
  const u = fileOnDisk();
  const m = msg({ from: b.userId, to: c.userId, url: u });
  const u2 = fileOnDisk();
  msg({ from: b.userId, to: c.userId, url: u2, days: 1 });
  db.prepare('UPDATE messages SET file_cleaned_at = ? WHERE id = ?').run(ago(0), m);
  const sb = await open(b.token);
  const r = await emit(sb, 'message:send', { recipientType: 'user', recipientId: d.userId, fileUrl: u, fileName: 'rapor.pdf', fileType: 'application/pdf' });
  assert.ok(r.error);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM messages WHERE recipient_id = ?').get(d.userId).n, 0);
  const r2 = await emit(sb, 'message:send', { recipientType: 'user', recipientId: d.userId, fileUrl: u2, fileName: 'rapor.pdf', fileType: 'application/pdf' });
  assert.ok(r2.message);
});

test('yönetici uçları: yalnızca yönetici; özet doğru; yetim silme yalnızca yetimleri siler', async () => {
  const u = fileOnDisk(400);
  msg({ from: b.userId, to: c.userId, url: u });
  const orphan = fileOnDisk(50);
  fs.utimesSync(path.join(uploadsDir, orphan.replace('/uploads/', '')), new Date(NOW - 30 * DAY), new Date(NOW - 30 * DAY));
  C.createProposals(NOW);

  assert.equal((await http_('GET', '/api/admin/cleanup')).status, 401);
  assert.equal((await http_('GET', '/api/admin/cleanup', b.token)).status, 403);
  assert.equal((await http_('POST', '/api/admin/cleanup/orphans/delete', b.token)).status, 403);
  assert.equal(onDisk(orphan), true);

  const s = await http_('GET', '/api/admin/cleanup', admin.token);
  assert.equal(s.status, 200);
  assert.equal(s.body.openCount, 1);
  assert.equal(s.body.orphans.count, 1);
  assert.equal(s.body.waiting[0].waitingFor.length, 2);

  const del = await http_('POST', '/api/admin/cleanup/orphans/delete', admin.token);
  assert.equal(del.status, 200);
  assert.deepEqual({ deleted: del.body.deleted, bytes: del.body.bytes }, { deleted: 1, bytes: 50 });
  assert.equal(onDisk(orphan), false);
  assert.equal(onDisk(u), true);
});
