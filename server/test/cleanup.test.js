// Dosya temizliği çekirdeği (tasarım 2026-12-03): teklif, onay, silme, yetim dosya. Saat enjekte edilir
// (gerçek 90 gün beklenmez); dosyalar geçici uploads klasöründe gerçekten oluşturulur/silinir.
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-cleanup-'));
const uploadsDir = path.join(tmp, 'uploads');
process.env.IPCHAT_DB_PATH = ':memory:';
process.env.IPCHAT_DATA_DIR = tmp;
process.env.IPCHAT_UPLOADS_DIR = uploadsDir;

const { db } = await import('../src/db.js');
const C = await import('../src/cleanup.js');
const U = await import('../src/uploads.js');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 3, 12, 0, 0);
const ago = (days) => C.sqlTime(NOW - days * DAY);

let ids;
function user(name, status = 'active') {
  return Number(db.prepare("INSERT INTO users (username, password_hash, status) VALUES (?, 'x', ?)").run(name, status).lastInsertRowid);
}
function fileOnDisk(bytes = 100) {
  const name = crypto.randomBytes(16).toString('hex') + '.pdf';
  fs.writeFileSync(path.join(uploadsDir, name), Buffer.alloc(bytes, 1));
  return `/uploads/${name}`;
}
const onDisk = (url) => fs.existsSync(path.join(uploadsDir, url.replace('/uploads/', '')));
function msg({ from, to, type = 'user', url = null, days = 100, size = null, kind = 'message', body = null }) {
  return Number(
    db
      .prepare(
        `INSERT INTO messages (sender_id, recipient_type, recipient_id, body, file_url, file_name, file_type, file_size, kind, created_at)
         VALUES (?, ?, ?, ?, ?, 'rapor.pdf', 'application/pdf', ?, ?, ?)`
      )
      .run(from, type, to, body, url, size, kind, ago(days)).lastInsertRowid
  );
}
function group(creator, members, name = 'Grup') {
  const g = Number(db.prepare('INSERT INTO groups (name, created_by) VALUES (?, ?)').run(name, creator).lastInsertRowid);
  for (const m of members) db.prepare('INSERT INTO group_members (group_id, user_id, joined_message_id) VALUES (?, ?, 0)').run(g, m);
  return g;
}
const proposals = () => db.prepare('SELECT * FROM cleanup_proposals ORDER BY id').all();
const cleaned = (id) => db.prepare('SELECT file_cleaned_at FROM messages WHERE id = ?').get(id).file_cleaned_at;

beforeEach(() => {
  db.exec(
    'DELETE FROM cleanup_approvals; DELETE FROM cleanup_proposals; DELETE FROM read_state; DELETE FROM messages; DELETE FROM group_members; DELETE FROM groups; DELETE FROM sessions; DELETE FROM devices; DELETE FROM users; DELETE FROM sqlite_sequence WHERE name = \'cleanup_proposals\';'
  );
  for (const f of fs.readdirSync(uploadsDir)) fs.rmSync(path.join(uploadsDir, f), { recursive: true, force: true });
  ids = { a: user('ali'), b: user('veli'), c: user('can') };
});

test('uygunluk: 90 günden eski dosya teklif olur, 90 günden yeni olmaz', () => {
  const old = fileOnDisk();
  const fresh = fileOnDisk();
  msg({ from: ids.a, to: ids.b, url: old, days: 91 });
  msg({ from: ids.a, to: ids.c, url: fresh, days: 89 });
  const created = C.createProposals(NOW);
  assert.equal(created.length, 1);
  const p = proposals();
  assert.equal(p.length, 1);
  assert.equal(p[0].conv_key, `user:${Math.min(ids.a, ids.b)}:${Math.max(ids.a, ids.b)}`);
});

test('kind=system, dosyasız mesaj, yabancı biçimli adres ve temizlenmiş dosya teklife girmez', () => {
  msg({ from: ids.a, to: ids.b, body: 'merhaba' });
  msg({ from: ids.a, to: ids.b, url: 'https://evil.example/x.pdf' });
  msg({ from: ids.a, to: ids.b, url: '/uploads/../../etc/passwd' });
  msg({ from: ids.a, to: ids.b, url: `/uploads/avatars/${'a'.repeat(32)}.png` });
  const done = fileOnDisk();
  const m = msg({ from: ids.a, to: ids.b, url: done });
  db.prepare("UPDATE messages SET file_cleaned_at = '2026-01-01 00:00:00' WHERE id = ?").run(m);
  assert.deepEqual(C.createProposals(NOW), []);
});

test('teklif anlık görüntüsü: dosya sayısı, boyut (diskten, NULL file_size için), en eski tarih, mesaj numaraları', () => {
  const u1 = fileOnDisk(1000);
  const u2 = fileOnDisk(500);
  const m1 = msg({ from: ids.a, to: ids.b, url: u1, days: 200, size: 1000 });
  const m2 = msg({ from: ids.b, to: ids.a, url: u2, days: 100, size: null });
  C.createProposals(NOW);
  const [p] = proposals();
  assert.deepEqual(JSON.parse(p.message_ids_json).sort(), [m1, m2].sort());
  assert.equal(p.file_count, 2);
  assert.equal(p.total_bytes, 1500);
  assert.equal(p.oldest_at, ago(200));
  assert.equal(p.status, 'open');
});

test('anlık görüntü değişmez; açık teklif varken yenisi açılmaz; onaylı teklifteki mesajlar tekrar teklif edilmez', () => {
  const u1 = fileOnDisk();
  const m1 = msg({ from: ids.a, to: ids.b, url: u1 });
  C.createProposals(NOW);
  const u2 = fileOnDisk();
  msg({ from: ids.a, to: ids.b, url: u2 });
  assert.deepEqual(C.createProposals(NOW + DAY), []);
  assert.equal(proposals().length, 1);
  assert.deepEqual(JSON.parse(proposals()[0].message_ids_json), [m1]);
  // Teklif tam onaylanınca kapanır; dosya 2'nin konuşması ise yeni teklif alır, dosya 1 tekrar önerilmez.
  C.approveProposal(ids.a, 1, { now: NOW });
  C.approveProposal(ids.b, 1, { now: NOW });
  assert.equal(proposals()[0].status, 'done');
  const again = C.createProposals(NOW + 2 * DAY);
  assert.equal(again.length, 1);
  assert.equal(proposals().length, 2);
  assert.equal(JSON.parse(proposals()[1].message_ids_json).includes(m1), false);
});

test('birebir: iki taraf da onaylayınca dosya diskten silinir ve mesaj işaretlenir; ad/tür/boyut kalır', () => {
  const u = fileOnDisk(321);
  const m = msg({ from: ids.a, to: ids.b, url: u, size: 321 });
  C.createProposals(NOW);
  const r1 = C.approveProposal(ids.a, 1, { now: NOW });
  assert.equal(r1.ok, true, JSON.stringify(r1));
  assert.equal(onDisk(u), true, 'tek taraf onayında dosya kalır');
  assert.equal(cleaned(m), null);
  const r2 = C.approveProposal(ids.b, 1, { now: NOW });
  assert.equal(r2.ok, true);
  assert.equal(onDisk(u), false);
  assert.equal(cleaned(m), C.sqlTime(NOW));
  const row = db.prepare('SELECT file_url, file_name, file_type, file_size FROM messages WHERE id = ?').get(m);
  assert.equal(row.file_name, 'rapor.pdf');
  assert.equal(row.file_type, 'application/pdf');
  assert.equal(row.file_size, 321);
  assert.equal(row.file_url, u);
});

test('biri onaylamazsa dosya kalır (sonraki turlarda da)', () => {
  const u = fileOnDisk();
  const m = msg({ from: ids.a, to: ids.b, url: u });
  C.createProposals(NOW);
  C.approveProposal(ids.a, 1, { now: NOW });
  for (let i = 1; i <= 3; i++) C.runCycle({ now: NOW + i * DAY });
  assert.equal(onDisk(u), true);
  assert.equal(cleaned(m), null);
  assert.equal(proposals()[0].status, 'open');
});

test('onay idempotent: aynı kullanıcı ikinci kez onaylayınca yeni satır yok, sonuç ok', () => {
  msg({ from: ids.a, to: ids.b, url: fileOnDisk() });
  C.createProposals(NOW);
  assert.equal(C.approveProposal(ids.a, 1, { now: NOW }).ok, true);
  assert.equal(C.approveProposal(ids.a, 1, { now: NOW }).ok, true);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cleanup_approvals').get().n, 1);
  // teklif tamamlanıp kapandıktan sonra da aynı kişinin tekrarı zararsız ok
  C.approveProposal(ids.b, 1, { now: NOW });
  assert.equal(C.approveProposal(ids.a, 1, { now: NOW }).ok, true);
});

test('yetkisiz onay reddedilir: konuşmada olmayan, kapatılmış hesap, olmayan teklif, geçersiz kimlik', () => {
  msg({ from: ids.a, to: ids.b, url: fileOnDisk() });
  C.createProposals(NOW);
  assert.ok(C.approveProposal(ids.c, 1, { now: NOW }).error);
  assert.ok(C.approveProposal(ids.a, 999, { now: NOW }).error);
  for (const bad of [null, undefined, 'x', 1.5, -1, {}, [], true]) assert.ok(C.approveProposal(ids.a, bad, { now: NOW }).error, String(bad));
  assert.ok(C.approveProposal(99999, 1, { now: NOW }).error);
  db.prepare("UPDATE users SET status = 'disabled' WHERE id = ?").run(ids.b);
  assert.ok(C.approveProposal(ids.b, 1, { now: NOW }).error);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cleanup_approvals').get().n, 0);
});

test('yetki her çağrıda veritabanından okunur: onaydan sonra SİLİNEN hesap sayılmaz, kalan kişi onaylayınca silinir', () => {
  const u = fileOnDisk();
  msg({ from: ids.a, to: ids.b, url: u });
  C.createProposals(NOW);
  C.approveProposal(ids.a, 1, { now: NOW });
  db.prepare("UPDATE users SET status = 'deleted' WHERE id = ?").run(ids.b);
  C.runCycle({ now: NOW + DAY });
  assert.equal(onDisk(u), false, 'silinmiş hesap onaylayacaklardan sayılmaz');
});

test('Ö3: geçici KAPATILAN hesap onay kümesinden çıkmaz: dosya o hesap yeniden açılıp onaylayana kadar bekler', () => {
  const u = fileOnDisk();
  const m = msg({ from: ids.a, to: ids.b, url: u });
  C.createProposals(NOW);
  C.approveProposal(ids.a, 1, { now: NOW });
  db.prepare("UPDATE users SET status = 'disabled' WHERE id = ?").run(ids.b);
  C.runCycle({ now: NOW + DAY });
  assert.equal(onDisk(u), true, 'kapatma geri alınabilir, silme alınamaz: dosya kalır');
  assert.equal(cleaned(m), null);
  assert.equal(proposals()[0].status, 'open');
  assert.deepEqual(C.requiredApprovers(proposals()[0].conv_key, [m]).sort(), [ids.a, ids.b].sort());
  assert.ok(C.approveProposal(ids.b, 1, { now: NOW + DAY }).error, 'kapalı hesap onaylayamaz');
  db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(ids.b);
  C.approveProposal(ids.b, 1, { now: NOW + 2 * DAY });
  assert.equal(onDisk(u), false, 'yeniden açılıp onaylayınca silinir');
});

test('Ö3: iki taraf da kapalıyken de teklif açılır (kapatma silme yetkisi vermez); ikisi de SİLİNMİŞSE açılmaz', () => {
  msg({ from: ids.a, to: ids.b, url: fileOnDisk() });
  db.prepare("UPDATE users SET status = 'disabled' WHERE id IN (?, ?)").run(ids.a, ids.b);
  assert.equal(C.createProposals(NOW).length, 1);
  db.exec('DELETE FROM cleanup_proposals');
  db.prepare("UPDATE users SET status = 'deleted' WHERE id IN (?, ?)").run(ids.a, ids.b);
  assert.deepEqual(C.createProposals(NOW), []);
});

test('M3: onaylayacak hiç kalmayınca (hepsi silindi) açık teklif onaysız tamamlanmaz, dosya silinmez', () => {
  const u = fileOnDisk();
  const m = msg({ from: ids.a, to: ids.b, url: u });
  C.createProposals(NOW);
  db.prepare("UPDATE users SET status = 'deleted' WHERE id IN (?, ?)").run(ids.a, ids.b);
  C.runCycle({ now: NOW + DAY });
  assert.equal(proposals()[0].status, 'open', 'boş onay kümesi tamam sayılmaz');
  assert.equal(onDisk(u), true);
  assert.equal(cleaned(m), null);
});

test('grup: sonradan eklenen üye (joined_message_id >= dosya mesajı) onaylamak zorunda değil, teklifi de görmez', () => {
  const g = group(ids.a, [ids.a, ids.b]);
  const u = fileOnDisk();
  const m = msg({ from: ids.a, to: g, type: 'group', url: u });
  db.prepare('INSERT INTO group_members (group_id, user_id, joined_message_id) VALUES (?, ?, ?)').run(g, ids.c, m);
  C.createProposals(NOW);
  assert.deepEqual(C.requiredApprovers(proposals()[0].conv_key, [m]).sort(), [ids.a, ids.b].sort());
  assert.deepEqual(C.listForUser(ids.c, NOW), []);
  assert.equal(C.listForUser(ids.a, NOW).length, 1);
  assert.ok(C.approveProposal(ids.c, 1, { now: NOW }).error, 'görmeyen üye onaylayamaz');
  C.approveProposal(ids.a, 1, { now: NOW });
  assert.equal(onDisk(u), true);
  C.approveProposal(ids.b, 1, { now: NOW });
  assert.equal(onDisk(u), false);
});

test('grup: teklifteki dosya mesajlarından en az birini gören üye onaylayacaktır (kısmi görme)', () => {
  const g = group(ids.a, [ids.a, ids.b]);
  const m1 = msg({ from: ids.a, to: g, type: 'group', url: fileOnDisk() });
  const m2 = msg({ from: ids.a, to: g, type: 'group', url: fileOnDisk() });
  db.prepare('INSERT INTO group_members (group_id, user_id, joined_message_id) VALUES (?, ?, ?)').run(g, ids.c, m1);
  C.createProposals(NOW);
  const key = proposals()[0].conv_key;
  assert.deepEqual(C.requiredApprovers(key, [m1, m2]).sort(), [ids.a, ids.b, ids.c].sort());
  assert.deepEqual(C.requiredApprovers(key, [m1]).sort(), [ids.a, ids.b].sort());
});

test('grup: kapatılmış/silinmiş üye sayılmaz; üyelik dışı kişi onaylayamaz', () => {
  const g = group(ids.a, [ids.a, ids.b, ids.c]);
  const u = fileOnDisk();
  msg({ from: ids.a, to: g, type: 'group', url: u });
  db.prepare("UPDATE users SET status = 'deleted' WHERE id = ?").run(ids.c);
  C.createProposals(NOW);
  const out = user('disari');
  assert.ok(C.approveProposal(out, 1, { now: NOW }).error);
  C.approveProposal(ids.a, 1, { now: NOW });
  C.approveProposal(ids.b, 1, { now: NOW });
  assert.equal(onDisk(u), false);
});

test('aynı dosya iki konuşmada (İlet): ikisi de tam onaylanmadan silinmez', () => {
  const g = group(ids.a, [ids.a, ids.c]);
  const u = fileOnDisk();
  const m1 = msg({ from: ids.a, to: ids.b, url: u, days: 120 });
  const m2 = msg({ from: ids.a, to: g, type: 'group', url: u, days: 100 });
  assert.equal(C.createProposals(NOW).length, 2);
  const [p1, p2] = proposals();
  C.approveProposal(ids.a, p1.id, { now: NOW });
  C.approveProposal(ids.b, p1.id, { now: NOW });
  assert.equal(proposals()[0].status, 'approved', 'birinci konuşma tamam ama dosya ikinci konuşmada bekliyor');
  assert.equal(onDisk(u), true);
  assert.equal(cleaned(m1), null);
  C.approveProposal(ids.a, p2.id, { now: NOW });
  assert.equal(onDisk(u), true);
  C.approveProposal(ids.c, p2.id, { now: NOW });
  assert.equal(onDisk(u), false);
  assert.ok(cleaned(m1) && cleaned(m2), 'dosyaya bağlı tüm mesajlar işaretlenir');
  assert.equal(proposals().every((p) => p.status === 'done'), true);
});

test('aynı dosyanın bir kopyası 90 günden yeniyse (yakın zamanda iletildi) dosya hiç teklif edilmez', () => {
  const u = fileOnDisk();
  msg({ from: ids.a, to: ids.b, url: u, days: 200 });
  msg({ from: ids.a, to: ids.c, url: u, days: 10 });
  assert.deepEqual(C.createProposals(NOW), []);
});

test('teklif sonrası iletilen kopya silmeyi engeller: tam onaya rağmen dosya kalır', () => {
  const u = fileOnDisk();
  const m1 = msg({ from: ids.a, to: ids.b, url: u, days: 200 });
  C.createProposals(NOW);
  const m2 = msg({ from: ids.a, to: ids.c, url: u, days: 0 });
  C.approveProposal(ids.a, 1, { now: NOW });
  C.approveProposal(ids.b, 1, { now: NOW });
  assert.equal(onDisk(u), true);
  assert.equal(cleaned(m1), null);
  assert.equal(cleaned(m2), null);
});

test('aynı dosyanın diğer konuşmasında zaten açık (eski) teklif varsa dosya o teklifte yoksa silinmez', () => {
  const g = group(ids.a, [ids.a, ids.c]);
  const other = fileOnDisk();
  msg({ from: ids.a, to: g, type: 'group', url: other, days: 300 });
  C.createProposals(NOW); // grupta açık teklif (other)
  const u = fileOnDisk();
  const m1 = msg({ from: ids.a, to: ids.b, url: u, days: 200 });
  msg({ from: ids.a, to: g, type: 'group', url: u, days: 150 });
  C.createProposals(NOW + DAY); // birebir için yeni teklif; grupta açık teklif olduğundan u grupta teklif edilmez
  const one = proposals().find((p) => JSON.parse(p.message_ids_json).includes(m1));
  C.approveProposal(ids.a, one.id, { now: NOW });
  C.approveProposal(ids.b, one.id, { now: NOW });
  assert.equal(onDisk(u), true, 'grup kopyası hiçbir onaylı teklifte değil');
});

test('silme hatasında kayıt temizlenmiş kalır ve sonraki turda yeniden denenir', () => {
  const u = fileOnDisk();
  const m = msg({ from: ids.a, to: ids.b, url: u });
  C.createProposals(NOW);
  const failing = () => 'error';
  C.approveProposal(ids.a, 1, { now: NOW, remove: failing });
  C.approveProposal(ids.b, 1, { now: NOW, remove: failing });
  assert.equal(cleaned(m), C.sqlTime(NOW), 'önce işaret yazılır');
  assert.equal(onDisk(u), true, 'silme başarısız oldu');
  const r = C.runCycle({ now: NOW + DAY });
  assert.equal(onDisk(u), false, 'sonraki turda yeniden denendi');
  assert.equal(r.removed, 1);
});

test('işaret önce yazılır, sonra silinir (silme anında işaret zaten var)', () => {
  const u = fileOnDisk();
  const m = msg({ from: ids.a, to: ids.b, url: u });
  C.createProposals(NOW);
  let seen = 'yok';
  const spy = (url) => {
    seen = cleaned(m);
    return 'removed';
  };
  C.approveProposal(ids.a, 1, { now: NOW, remove: spy });
  C.approveProposal(ids.b, 1, { now: NOW, remove: spy });
  assert.equal(seen, C.sqlTime(NOW));
});

test('sembolik bağ ve klasör silinmez, hedefine dokunulmaz; avatars/ klasörüne hiç dokunulmaz', () => {
  const outside = path.join(tmp, 'disarida.txt');
  fs.writeFileSync(outside, 'gizli');
  const linkName = `${'c'.repeat(32)}.txt`;
  fs.symlinkSync(outside, path.join(uploadsDir, linkName));
  fs.mkdirSync(path.join(uploadsDir, 'avatars'), { recursive: true });
  const av = path.join(uploadsDir, 'avatars', `${'d'.repeat(32)}.png`);
  fs.writeFileSync(av, 'png');
  msg({ from: ids.a, to: ids.b, url: `/uploads/${linkName}` });
  msg({ from: ids.a, to: ids.b, url: `/uploads/avatars/${'d'.repeat(32)}.png` });
  C.createProposals(NOW);
  C.approveProposal(ids.a, 1, { now: NOW });
  C.approveProposal(ids.b, 1, { now: NOW });
  C.runCycle({ now: NOW + 100 * DAY });
  assert.ok(fs.lstatSync(path.join(uploadsDir, linkName)).isSymbolicLink());
  assert.equal(fs.readFileSync(outside, 'utf8'), 'gizli');
  assert.equal(fs.readFileSync(av, 'utf8'), 'png');
});

test('dosya diskte zaten yoksa da işaret yazılır ve hata çıkmaz', () => {
  const u = fileOnDisk();
  fs.rmSync(path.join(uploadsDir, u.replace('/uploads/', '')));
  const m = msg({ from: ids.a, to: ids.b, url: u });
  C.createProposals(NOW);
  C.approveProposal(ids.a, 1, { now: NOW });
  assert.equal(C.approveProposal(ids.b, 1, { now: NOW }).ok, true);
  assert.ok(cleaned(m));
});

test('listForUser yalnızca onaylayacağı AÇIK teklifleri döner; görünüm kişiye göre (onayım, k/n, karşı taraf)', () => {
  msg({ from: ids.a, to: ids.b, url: fileOnDisk(100), size: 100 });
  C.createProposals(NOW);
  const forA = C.listForUser(ids.a, NOW);
  assert.equal(forA.length, 1);
  assert.deepEqual(
    { peerType: forA[0].peerType, peerId: forA[0].peerId, approvedCount: forA[0].approvedCount, requiredCount: forA[0].requiredCount, approvedByMe: forA[0].approvedByMe, fileCount: forA[0].fileCount, totalBytes: forA[0].totalBytes, status: forA[0].status },
    { peerType: 'user', peerId: ids.b, approvedCount: 0, requiredCount: 2, approvedByMe: false, fileCount: 1, totalBytes: 100, status: 'open' }
  );
  C.approveProposal(ids.a, forA[0].id, { now: NOW });
  const after = C.listForUser(ids.a, NOW)[0];
  assert.equal(after.approvedByMe, true);
  assert.equal(after.approvedCount, 1);
  assert.equal(C.listForUser(ids.b, NOW)[0].peerId, ids.a);
  assert.deepEqual(C.listForUser(ids.c, NOW), []);
  C.approveProposal(ids.b, forA[0].id, { now: NOW });
  assert.deepEqual(C.listForUser(ids.a, NOW), [], 'kapanan teklif listelenmez');
  // görünümde kimin beklediği sızmaz
  assert.equal(JSON.stringify(forA[0]).includes('veli'), false);
});

test('grup görünümü: peerType group, peerId grup kimliği', () => {
  const g = group(ids.a, [ids.a, ids.b]);
  msg({ from: ids.a, to: g, type: 'group', url: fileOnDisk() });
  C.createProposals(NOW);
  const v = C.listForUser(ids.b, NOW)[0];
  assert.equal(v.peerType, 'group');
  assert.equal(v.peerId, g);
  assert.equal(v.requiredCount, 2);
});

// ---- yetim dosyalar ----
function aged(url, days) {
  const f = path.join(uploadsDir, url.replace('/uploads/', ''));
  const t = new Date(NOW - days * DAY);
  fs.utimesSync(f, t, t);
}

test('yetim: yalnızca 7 günden eski, hiçbir mesajın göstermediği düz dosyalar; avatars, sembolik bağ, yabancı ad hariç', () => {
  const orphanOld = fileOnDisk(10);
  aged(orphanOld, 8);
  const orphanNew = fileOnDisk(10);
  aged(orphanNew, 6);
  const used = fileOnDisk(10);
  aged(used, 400);
  msg({ from: ids.a, to: ids.b, url: used, days: 5 });
  const usedCleaned = fileOnDisk(10);
  aged(usedCleaned, 400);
  const mc = msg({ from: ids.a, to: ids.b, url: usedCleaned });
  db.prepare("UPDATE messages SET file_cleaned_at = 'x' WHERE id = ?").run(mc);
  fs.mkdirSync(path.join(uploadsDir, 'avatars'), { recursive: true });
  const av = path.join(uploadsDir, 'avatars', `${'e'.repeat(32)}.png`);
  fs.writeFileSync(av, 'png');
  fs.utimesSync(av, new Date(NOW - 999 * DAY), new Date(NOW - 999 * DAY));
  fs.writeFileSync(path.join(uploadsDir, 'notlar.txt'), 'yabanci');
  fs.utimesSync(path.join(uploadsDir, 'notlar.txt'), new Date(NOW - 999 * DAY), new Date(NOW - 999 * DAY));
  const outside = path.join(tmp, 'disarida2.txt');
  fs.writeFileSync(outside, 'x');
  fs.symlinkSync(outside, path.join(uploadsDir, `${'f'.repeat(32)}.txt`));

  const found = C.findOrphans(NOW);
  assert.deepEqual(found.map((o) => o.url), [orphanOld]);
  assert.equal(found[0].size, 10);

  const r = C.deleteOrphans(NOW);
  assert.deepEqual({ deleted: r.deleted, bytes: r.bytes }, { deleted: 1, bytes: 10 });
  assert.equal(onDisk(orphanOld), false);
  for (const keep of [orphanNew, used, usedCleaned]) assert.equal(onDisk(keep), true, keep);
  assert.equal(fs.readFileSync(av, 'utf8'), 'png');
  assert.equal(fs.readFileSync(path.join(uploadsDir, 'notlar.txt'), 'utf8'), 'yabanci');
  assert.equal(fs.readFileSync(outside, 'utf8'), 'x');
});

test('yetim silme yeniden doğrular: arada bir mesaj dosyayı göstermeye başlarsa silinmez', () => {
  const u = fileOnDisk(10);
  aged(u, 30);
  assert.equal(C.findOrphans(NOW).length, 1);
  msg({ from: ids.a, to: ids.b, url: u, days: 0 });
  assert.deepEqual(C.deleteOrphans(NOW), { deleted: 0, bytes: 0, failed: 0 });
  assert.equal(onDisk(u), true);
});

test('yetim dosyalar otomatik silinmez: günlük tur onlara dokunmaz', () => {
  const u = fileOnDisk(10);
  aged(u, 300);
  C.runCycle({ now: NOW });
  assert.equal(onDisk(u), true);
});

test('yönetici özeti: açık teklif sayısı, geri kazanılacak boyut, uploads boyutu, yetim, kimlerin beklediği', () => {
  const u = fileOnDisk(400);
  msg({ from: ids.a, to: ids.b, url: u, size: 400 });
  const orphan = fileOnDisk(50);
  aged(orphan, 20);
  C.createProposals(NOW);
  C.approveProposal(ids.a, 1, { now: NOW });
  const s = C.adminSummary(NOW);
  assert.equal(s.openCount, 1);
  assert.equal(s.reclaimBytes, 400);
  assert.equal(s.uploadsBytes, 450);
  assert.deepEqual(s.orphans, { count: 1, bytes: 50 });
  assert.equal(s.waiting.length, 1);
  assert.deepEqual(s.waiting[0].waitingFor.map((x) => x.username), ['veli']);
  assert.equal(s.waiting[0].approvedCount, 1);
  assert.equal(s.waiting[0].requiredCount, 2);
  assert.equal(s.waiting[0].fileCount, 1);
  assert.equal(s.waiting[0].convType, 'user');
  assert.ok(s.waiting[0].label.includes('ali') && s.waiting[0].label.includes('veli'));
});

test('zamanlayıcı: ilk tur (ertelenmiş) çalışır, 24 saatlik aralık kurulur, tetiklenince enjekte saatle çalışır, durdurulabilir', () => {
  const u = fileOnDisk();
  msg({ from: ids.a, to: ids.b, url: u, days: 100 });
  let clock = NOW;
  let cb = null;
  let ms = null;
  let cleared = false;
  let firstRun = null;
  const timer = { unref() {} };
  const stop = C.startCleanupScheduler(null, {
    now: () => clock,
    intervalMs: undefined,
    setIntervalFn: (fn, interval) => {
      cb = fn;
      ms = interval;
      return timer;
    },
    clearIntervalFn: (t) => {
      cleared = t === timer;
    },
    setTimeoutFn: (fn) => {
      firstRun = fn;
      return { unref() {} };
    },
    clearTimeoutFn: () => {},
  });
  assert.equal(ms, 24 * 3600 * 1000);
  firstRun();
  assert.equal(proposals().length, 1, 'açılıştan sonra ilk tur');
  const u2 = fileOnDisk();
  msg({ from: ids.a, to: ids.c, url: u2, days: 100 });
  clock = NOW + DAY;
  cb();
  assert.equal(proposals().length, 2, 'ikinci tur yeni konuşmayı teklif etti');
  stop();
  assert.equal(cleared, true);
});

test('zamanlayıcı turu hata verirse sunucu çökmez', () => {
  let cb = null;
  C.startCleanupScheduler(null, { now: () => { throw new Error('saat bozuk'); }, setIntervalFn: (fn) => { cb = fn; return { unref() {} }; } });
  assert.doesNotThrow(() => cb());
});

// ---------------------------------------------------------------------------------------------
// K1: dosya adresi büyük/küçük harfe DUYARSIZ aynı dosya sayılır (NTFS/APFS'de ".png" ile ".PNG" aynı dosyadır).
// Windows/Mac'i Linux'ta taklit: diske silme isteği küçük harfe çevrilerek gider.
const insensitiveRemove = (url) => U.removeUploadFile(url.toLowerCase());
const upper = (url) => url.replace(/\.[a-z0-9]+$/, (e) => e.toUpperCase());

test('K1: .png ve .PNG aynı dosyadır; yalnızca saldırganın konuşması onaylarsa dosya SİLİNMEZ (büyük/küçük harf duyarsız disk)', () => {
  const d = user('dur');
  const u = fileOnDisk(); // ali -> veli konuşmasına ait dosya (.pdf)
  const mAli = msg({ from: ids.a, to: ids.b, url: u });
  const mCan = msg({ from: ids.c, to: d, url: upper(u) }); // can aynı adresi büyük harfle kendi konuşmasına yazar
  const created = C.createProposals(NOW);
  assert.equal(created.length, 2, 'iki konuşma, iki teklif');
  const propCan = proposals().find((p) => JSON.parse(p.message_ids_json).includes(mCan));
  C.approveProposal(ids.c, propCan.id, { now: NOW, remove: insensitiveRemove });
  C.approveProposal(d, propCan.id, { now: NOW, remove: insensitiveRemove });
  C.runCycle({ now: NOW + DAY, remove: insensitiveRemove });
  assert.equal(onDisk(u), true, 'ali-veli konuşması onaylamadan dosya silinmemeli');
  assert.equal(cleaned(mAli), null);
  assert.equal(cleaned(mCan), null);
  // ali-veli de onaylayınca iki varyant birlikte temizlenir.
  const propAli = proposals().find((p) => JSON.parse(p.message_ids_json).includes(mAli));
  C.approveProposal(ids.a, propAli.id, { now: NOW + DAY, remove: insensitiveRemove });
  C.approveProposal(ids.b, propAli.id, { now: NOW + DAY, remove: insensitiveRemove });
  assert.equal(onDisk(u), false);
  assert.ok(cleaned(mAli) && cleaned(mCan));
});

test('K1: büyük harfli varyant tek başına teklif edilirken dosya sayısı ve boyut ikiye katlanmaz (tek dosya)', () => {
  const u = fileOnDisk(500);
  msg({ from: ids.a, to: ids.b, url: u, size: 500 });
  msg({ from: ids.b, to: ids.a, url: upper(u), size: 500 });
  C.createProposals(NOW);
  assert.equal(proposals().length, 1);
  assert.equal(proposals()[0].file_count, 1);
  assert.equal(proposals()[0].total_bytes, 500);
});

test('K1: bir varyant 90 günden yeniyse dosya hiç teklif edilmez', () => {
  const u = fileOnDisk();
  msg({ from: ids.a, to: ids.b, url: u, days: 200 });
  msg({ from: ids.c, to: ids.a, url: upper(u), days: 5 });
  assert.deepEqual(C.createProposals(NOW), []);
});

test('K1: temizlenmiş dosyanın harf varyantı da "temizlenmiş" sayılır (message:send yeniden kabul etmez)', () => {
  const u = fileOnDisk();
  msg({ from: ids.a, to: ids.b, url: u });
  C.createProposals(NOW);
  C.approveProposal(ids.a, 1, { now: NOW });
  C.approveProposal(ids.b, 1, { now: NOW });
  assert.equal(C.isCleanedFile(u), true);
  assert.equal(C.isCleanedFile(upper(u)), true);
  assert.equal(C.isCleanedFile('/uploads/' + 'b'.repeat(32) + '.pdf'), false);
});

test('K1: diskteki dosyaya mesaj başka harf boyuyla bağlıysa dosya yetim sayılmaz ve yetim silme dokunmaz', () => {
  const u = fileOnDisk();
  const name = u.replace('/uploads/', '');
  fs.utimesSync(path.join(uploadsDir, name), new Date(NOW - 30 * DAY), new Date(NOW - 30 * DAY));
  msg({ from: ids.a, to: ids.b, url: upper(u), days: 1 });
  assert.deepEqual(C.findOrphans(NOW), []);
  assert.equal(C.deleteOrphans(NOW).deleted, 0);
  assert.equal(onDisk(u), true);
});

test('M11: dosyaya bağlı mesajlardan biri temizlenmemişse (kısmi işaret) dosya diskten silinmez; silme anında yeniden denetlenir', () => {
  const u = fileOnDisk();
  const m1 = msg({ from: ids.a, to: ids.b, url: u });
  msg({ from: ids.a, to: ids.c, url: upper(u) });
  db.prepare("UPDATE messages SET file_cleaned_at = ? WHERE id = ?").run(C.sqlTime(NOW), m1); // yalnızca biri işaretli
  const seen = [];
  const r = C.settle({ now: NOW, remove: (x) => { seen.push(x); return 'removed'; } });
  assert.equal(r.removed, 0);
  assert.deepEqual(seen, [], 'hiç silme çağrısı yapılmamalı');
  assert.equal(onDisk(u), true);
});

test('K1: silinecek dosyanın TÜM harf varyantları silme çağrısı alır (Linux\'ta diskteki gerçek ad hangisiyse)', () => {
  const u = fileOnDisk();
  const m1 = msg({ from: ids.a, to: ids.b, url: u });
  const m2 = msg({ from: ids.a, to: ids.b, url: upper(u) });
  db.prepare("UPDATE messages SET file_cleaned_at = ? WHERE id IN (?, ?)").run(C.sqlTime(NOW), m1, m2);
  const seen = [];
  C.settle({ now: NOW, remove: (x) => { seen.push(x); return 'missing'; } });
  assert.deepEqual(seen.sort(), [u, upper(u)].sort());
});

// ---------------------------------------------------------------------------------------------
// Ö2: görünüm izleyicinin görebildiği mesajlara göre hesaplanır; görmediği dosyanın onayı sayılmaz.
test('Ö2: sonradan eklenen üyeye giden sayı/boyut/tarih yalnızca gördüğü mesajlardan hesaplanır', () => {
  const g = group(ids.a, [ids.a, ids.b]);
  const m1 = msg({ from: ids.a, to: g, type: 'group', url: fileOnDisk(), size: 1000, days: 300 });
  const m2 = msg({ from: ids.a, to: g, type: 'group', url: fileOnDisk(), size: 50, days: 100 });
  db.prepare('INSERT INTO group_members (group_id, user_id, joined_message_id) VALUES (?, ?, ?)').run(g, ids.c, m1);
  C.createProposals(NOW);
  const forA = C.listForUser(ids.a, NOW)[0];
  const forC = C.listForUser(ids.c, NOW)[0];
  assert.equal(forA.fileCount, 2);
  assert.equal(forA.totalBytes, 1050);
  assert.equal(forA.oldestAt, ago(300));
  assert.equal(forC.fileCount, 1, 'c yalnızca m2 dosyasını görür');
  assert.equal(forC.totalBytes, 50);
  assert.equal(forC.oldestAt, ago(100));
  assert.ok(!JSON.stringify(forC).includes('1000') && !JSON.stringify(forC).includes(ago(300)), 'görmediği dosyanın boyutu/tarihi sızmaz');
});

test('Ö2: görmediği dosyanın tek görüntüleyicisi kalmadıysa (hepsi silindi) sonradan eklenen üyenin onayı o dosyayı SİLDİRMEZ', () => {
  const g = group(ids.a, [ids.a, ids.b]);
  const u1 = fileOnDisk();
  const u2 = fileOnDisk();
  const m1 = msg({ from: ids.a, to: g, type: 'group', url: u1, days: 300 });
  const m2 = msg({ from: ids.a, to: g, type: 'group', url: u2, days: 100 });
  db.prepare('INSERT INTO group_members (group_id, user_id, joined_message_id) VALUES (?, ?, ?)').run(g, ids.c, m1);
  C.createProposals(NOW);
  db.prepare("UPDATE users SET status = 'deleted' WHERE id IN (?, ?)").run(ids.a, ids.b);
  C.approveProposal(ids.c, 1, { now: NOW });
  assert.equal(onDisk(u1), true, 'c bu dosyayı hiç görmedi');
  assert.equal(onDisk(u2), true);
  assert.equal(cleaned(m1), null);
  assert.equal(cleaned(m2), null);
  assert.equal(proposals()[0].status, 'open');
});

// ---------------------------------------------------------------------------------------------
// Küçük: teklif sonrası aynı dosya yeniden iletilirse 'skipped' (açık son durum) + istemciye bilgi.
function fakeIo() {
  const sent = [];
  return { sent, to: (room) => ({ emit: (ev, payload) => sent.push({ room, ev, payload }) }) };
}

test('teklif sonrası aynı dosya yeni mesajda iletilirse teklif sonsuza "approved" kalmaz: "skipped" olur, taraflara bildirilir, dosya kalır', () => {
  const u = fileOnDisk();
  const m1 = msg({ from: ids.a, to: ids.b, url: u, days: 200 });
  C.createProposals(NOW);
  const m2 = msg({ from: ids.a, to: ids.c, url: u, days: 0 });
  const io = fakeIo();
  C.approveProposal(ids.a, 1, { now: NOW, io });
  C.approveProposal(ids.b, 1, { now: NOW, io });
  assert.equal(proposals()[0].status, 'skipped');
  assert.equal(onDisk(u), true);
  assert.equal(cleaned(m1), null);
  assert.equal(cleaned(m2), null);
  const last = io.sent.filter((e) => e.ev === 'cleanup:updated' && e.payload.status === 'skipped');
  assert.deepEqual(last.map((e) => e.room).sort(), [`user:${ids.a}`, `user:${ids.b}`].sort());
  assert.equal(io.sent.some((e) => e.ev === 'cleanup:done'), false, 'hiçbir şey temizlenmedi');
  // Sonraki turda aynı mesajlar yeniden teklif edilmez (m2 90 günden yeni olduğu sürece) ve yığılma olmaz.
  assert.deepEqual(C.createProposals(NOW + DAY), []);
  // İletilen kopya da 90 günden eskiyse dosya (iki mesajıyla) yeniden önerilir.
  const later = C.createProposals(NOW + 100 * DAY);
  assert.equal(later.length, 2);
});

test('M20: tam onaylı ama dosya başka konuşmada bekleyen ("approved") teklifin mesajları yeniden teklif edilmez', () => {
  const u = fileOnDisk();
  const m1 = msg({ from: ids.a, to: ids.b, url: u, days: 200 });
  const m2 = msg({ from: ids.a, to: ids.c, url: u, days: 150 });
  C.createProposals(NOW);
  const p1 = proposals().find((p) => JSON.parse(p.message_ids_json).includes(m1));
  C.approveProposal(ids.a, p1.id, { now: NOW });
  C.approveProposal(ids.b, p1.id, { now: NOW });
  assert.equal(proposals().find((p) => p.id === p1.id).status, 'approved');
  assert.deepEqual(C.createProposals(NOW + DAY), [], 'approved teklifin mesajı yeniden teklif edilmez');
  assert.equal(proposals().length, 2);
  void m2;
});

test('BEGIN IMMEDIATE başarısız olursa onay kaydı korunur, ack hata VERMEZ ve sonraki tur temizler', () => {
  const u = fileOnDisk();
  const m = msg({ from: ids.a, to: ids.b, url: u });
  C.createProposals(NOW);
  C.approveProposal(ids.a, 1, { now: NOW });
  const realExec = db.exec;
  db.exec = function (sql) {
    if (String(sql).startsWith('BEGIN IMMEDIATE')) throw new Error('database is locked');
    return realExec.call(this, sql);
  };
  let res;
  try {
    res = C.approveProposal(ids.b, 1, { now: NOW });
  } finally {
    db.exec = realExec;
  }
  assert.equal(res.ok, true, 'onay kaydedildi; "kaydedilemedi" yanıltması yok');
  assert.equal(onDisk(u), true);
  assert.equal(cleaned(m), null);
  C.runCycle({ now: NOW + DAY });
  assert.equal(onDisk(u), false, 'sonraki tur temizledi');
});

test('zamanlayıcı: ilk tur ERTELENİR (başlatma sırasında ana iş parçacığını kilitlemez), sonra çalışır; durdurma ertelenmiş turu da iptal eder', () => {
  msg({ from: ids.a, to: ids.b, url: fileOnDisk(), days: 100 });
  let first = null;
  let firstDelay = null;
  let clearedFirst = false;
  const t1 = { unref() {} };
  const stop = C.startCleanupScheduler(null, {
    now: () => NOW,
    setIntervalFn: () => ({ unref() {} }),
    clearIntervalFn: () => {},
    setTimeoutFn: (fn, ms) => { first = fn; firstDelay = ms; return t1; },
    clearTimeoutFn: (t) => { clearedFirst = t === t1; },
  });
  assert.equal(proposals().length, 0, 'çağrı dönmeden tur çalışmaz');
  assert.ok(firstDelay > 0);
  first();
  assert.equal(proposals().length, 1);
  stop();
  assert.equal(clearedFirst, true);
});
