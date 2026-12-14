import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-folders-'));
process.env.IPCHAT_DB_PATH = ':memory:';
process.env.IPCHAT_DATA_DIR = tmp;
process.env.IPCHAT_UPLOADS_DIR = path.join(tmp, 'uploads');

const { db } = await import('../src/db.js');
const auth = await import('../src/auth.js');
const { migrate } = await import('../src/migrate.js');
const f = await import('../src/folders.js');

after(() => fs.rmSync(tmp, { recursive: true, force: true }));

let ali, veli;
beforeEach(() => {
  db.exec('DELETE FROM folder_log; DELETE FROM folder_files; DELETE FROM folder_access; DELETE FROM shared_folders; DELETE FROM sessions; DELETE FROM devices; DELETE FROM users;');
  fs.rmSync(path.join(tmp, 'shared'), { recursive: true, force: true });
  auth.register('yonetici', 'sifre123');
  auth.register('ali', 'sifre123');
  auth.register('veli', 'sifre123');
  db.prepare("UPDATE users SET status = 'active' WHERE username IN ('ali', 'veli')").run();
  ali = db.prepare("SELECT id FROM users WHERE username = 'ali'").get().id;
  veli = db.prepare("SELECT id FROM users WHERE username = 'veli'").get().id;
});

// Diskte gerçek bir dosya bırakır (multer'ın yaptığı gibi) ve addFile'a verir.
function put(folderId, name, { ownerId = ali, level = 'write', content = 'x' } = {}) {
  fs.mkdirSync(f.folderDir(folderId), { recursive: true });
  const storedPath = path.join(f.folderDir(folderId), f.newStoredName(name));
  fs.writeFileSync(storedPath, content);
  return f.addFile(folderId, { originalName: name, storedPath, size: content.length, ownerId, level });
}

test('levelRank sırası', () => {
  assert.ok(f.levelRank('read') < f.levelRank('write'));
  assert.ok(f.levelRank('write') < f.levelRank('full'));
  assert.equal(f.levelRank(null), -1);
});

test('effectiveLevel: yok, kişi satırı herkesin önüne geçer (düşük de olabilir), yönetici', () => {
  const { id } = f.createFolder('Taramalar');
  assert.equal(f.effectiveLevel(ali, false, id), null);
  f.setAccess(id, [{ userId: f.EVERYONE, level: 'read' }, { userId: ali, level: 'write' }]);
  assert.equal(f.effectiveLevel(ali, false, id), 'write');
  assert.equal(f.effectiveLevel(veli, false, id), 'read');
  assert.equal(f.effectiveLevel(veli, true, id), 'full');
  f.setAccess(id, [{ userId: f.EVERYONE, level: 'full' }, { userId: ali, level: 'read' }]);
  assert.equal(f.effectiveLevel(ali, false, id), 'read'); // kişiye özel, herkesten düşük
  assert.equal(f.effectiveLevel(veli, false, id), 'full');
});

test('can matrisi', () => {
  const me = { ownerId: 1, userId: 1 };
  const other = { ownerId: 2, userId: 1 };
  assert.equal(f.can(null, 'list', me), false);
  for (const a of ['list', 'download']) assert.equal(f.can('read', a, me), true);
  for (const a of ['upload', 'delete', 'overwrite']) assert.equal(f.can('read', a, me), false);
  for (const a of ['list', 'download', 'upload']) assert.equal(f.can('write', a, me), true);
  assert.equal(f.can('write', 'delete', me), true);
  assert.equal(f.can('write', 'delete', other), false);
  assert.equal(f.can('write', 'overwrite', me), false);
  for (const a of ['list', 'download', 'upload', 'delete', 'overwrite']) assert.equal(f.can('full', a, other), true);
});

test('createFolder ad doğrulama ve benzersizlik', () => {
  const bad = (n, status) => assert.throws(() => f.createFolder(n), (e) => e instanceof f.FolderError && e.status === status);
  bad('', 400);
  bad('   ', 400);
  bad('a'.repeat(61), 400);
  bad('a\u0001b', 400);
  bad(5, 400);
  assert.equal(f.createFolder('a'.repeat(60)).name.length, 60);
  f.createFolder('Rapor');
  bad('rapor', 409);
  const { id } = f.createFolder('Eski');
  f.renameFolder(id, 'Yeni');
  assert.throws(() => f.renameFolder(id, 'RAPOR'), (e) => e.status === 409);
  assert.throws(() => f.renameFolder(9999, 'x'), (e) => e.status === 404);
});

test('setAccess: geçersiz girdi eski erişimi bozmaz', () => {
  const { id } = f.createFolder('K');
  f.setAccess(id, [{ userId: ali, level: 'read' }]);
  const bad = (entries) => assert.throws(() => f.setAccess(id, entries), (e) => e.status === 400);
  bad([{ userId: ali, level: 'admin' }]);
  bad([{ userId: 9999, level: 'read' }]);
  bad([{ userId: veli, level: 'read' }, { userId: veli, level: 'write' }]);
  bad('x');
  assert.throws(() => f.setAccess(9999, []), (e) => e.status === 404);
  assert.equal(f.effectiveLevel(ali, false, id), 'read');
  assert.equal(f.effectiveLevel(veli, false, id), null);
  f.setAccess(id, []);
  assert.equal(f.effectiveLevel(ali, false, id), null);
});

test('addFile çakışma: (2), (3), büyük/küçük harf; full da üzerine yazmaz, yeni ad verir', () => {
  const { id } = f.createFolder('K');
  const a = put(id, 'rapor.pdf');
  assert.equal(a.file.name, 'rapor.pdf');
  assert.equal(a.overwritten, false);
  assert.equal(put(id, 'Rapor.PDF').file.name, 'Rapor (2).PDF');
  assert.equal(put(id, 'rapor.pdf').file.name, 'rapor (3).pdf');
  assert.equal(f.listFiles(id).length, 3);

  const old = f.getFile(id, a.file.id).storedPath;
  assert.ok(fs.existsSync(old));
  const o = put(id, 'RAPOR.pdf', { level: 'full', content: 'yeni' });
  assert.equal(o.overwritten, false);
  assert.equal(o.file.name, 'RAPOR (4).pdf');
  assert.equal(f.listFiles(id).length, 4);
  assert.equal(fs.existsSync(old), true);
});

test('addFile: kötü ad diske yansımaz, depolama adı biçimi doğrulanır', () => {
  const { id } = f.createFolder('K');
  const r = put(id, '../../x.txt');
  assert.equal(r.file.name, 'x.txt');
  const { storedPath } = f.getFile(id, r.file.id);
  assert.equal(path.dirname(storedPath), f.folderDir(id));
  assert.match(path.basename(storedPath), /^[0-9a-f]{32}(\.[a-z0-9]{1,10})?$/);
  assert.equal(put(id, 'a\u0001b‮.txt').file.name, 'ab.txt');
  assert.ok([...put(id, 'u'.repeat(300) + '.pdf').file.name].length <= 200);
  // veritabanından gelen yol bileşeni bozuksa dosya çözümlenmez
  db.prepare("UPDATE folder_files SET stored_name = '../evil' WHERE id = ?").run(r.file.id);
  assert.equal(f.getFile(id, r.file.id), null);
});

test('removeFile ve deleteFolder diski temizler', () => {
  const { id } = f.createFolder('K');
  const a = put(id, 'a.txt');
  const b = put(id, 'b.txt');
  const pa = f.getFile(id, a.file.id).storedPath;
  assert.deepEqual(f.removeFile(id, a.file.id), { name: 'a.txt', size: 1 });
  assert.equal(fs.existsSync(pa), false);
  assert.equal(f.getFile(id, a.file.id), null);
  assert.equal(f.getFile(id + 1, b.file.id), null);
  f.deleteFolder(id);
  assert.equal(fs.existsSync(f.folderDir(id)), false);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM folder_files').get().n, 0);
});

test('listFoldersFor yetkisizi göstermez; admin hepsini görür', () => {
  const k1 = f.createFolder('Bir').id;
  const k2 = f.createFolder('İki').id;
  f.setAccess(k1, [{ userId: ali, level: 'write' }]);
  f.setAccess(k2, [{ userId: f.EVERYONE, level: 'read' }]);
  put(k1, 'a.txt');
  assert.deepEqual(f.listFoldersFor(ali, false).map((x) => [x.name, x.level, x.fileCount]), [['Bir', 'write', 1], ['İki', 'read', 0]]);
  assert.deepEqual(f.listFoldersFor(veli, false).map((x) => x.name), ['İki']);
  assert.equal(f.listFoldersFor(veli, true).length, 2);
  assert.ok(f.listFoldersFor(veli, true).every((x) => x.level === 'full'));
  assert.deepEqual(f.adminFolders().find((x) => x.id === k1).access, [{ userId: ali, level: 'write' }]);
});

test('listFiles: silinen sahip "Silinmiş kullanıcı"', () => {
  const { id } = f.createFolder('K');
  put(id, 'a.txt', { ownerId: ali });
  assert.equal(f.listFiles(id)[0].ownerName, 'ali');
  db.prepare("UPDATE users SET status = 'deleted', username = 'silinmis-' || id WHERE id = ?").run(ali);
  const [x] = f.listFiles(id);
  assert.equal(x.ownerName, 'Silinmiş kullanıcı');
  assert.equal(x.ownerId, ali);
});

test('logAction / listLog', () => {
  for (let i = 0; i < 5; i++) {
    f.logAction({ userId: i % 2 ? ali : veli, folderId: 1, folderName: 'K', fileName: `f${i}`, size: i, action: 'indirme', result: 'basarili' });
  }
  f.logAction({ userId: ali, folderId: 1, folderName: 'K', action: 'listeleme', result: 'reddedildi', reason: 'Yetki yok' });
  const all = f.listLog({});
  assert.equal(all.length, 6);
  assert.equal(all[0].result, 'reddedildi');
  assert.equal(all[0].reason, 'Yetki yok');
  assert.equal(all[0].username, 'ali');
  assert.ok(all[0].id > all[1].id);
  assert.equal(f.listLog({ userId: veli }).length, 3);
  assert.equal(f.listLog({ limit: 2 }).length, 2);
  assert.equal(f.listLog({ limit: -5 }).length, 1); // alt sınır 1
  assert.equal(f.listLog({ limit: 0 }).length, 6); // geçersiz → varsayılan
  assert.equal(f.listLog({ limit: 99999 }).length, 6);
  assert.deepEqual(Object.keys(all[0]).sort(), ['action', 'at', 'fileName', 'folderId', 'folderName', 'id', 'reason', 'result', 'size', 'userId', 'username']);
});

test('göç tekrar çalışınca hata vermez, eski veritabanına tabloları ekler', () => {
  migrate(db);
  migrate(db);
  const old = new DatabaseSync(':memory:');
  old.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, pin_hash TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), status TEXT NOT NULL DEFAULT 'active', is_admin INTEGER NOT NULL DEFAULT 0);`);
  migrate(old);
  migrate(old);
  const names = old.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
  for (const t of ['shared_folders', 'folder_access', 'folder_files', 'folder_log']) assert.ok(names.includes(t), t);
});

test('alt klasör (sunucu klasörü): açılır, içine dosya girer, aynı ad ayrı klasörde olabilir, silinince diskten gider', () => {
  const { id } = f.createFolder('K');
  assert.throws(() => f.createDir(id, 'yok', 'x', ali), /bulunamadı/);
  assert.throws(() => f.createDir(id, '', '../x', ali), /geçersiz/);
  f.createDir(id, '', 'Rapor', ali);
  assert.throws(() => f.createDir(id, '', 'rapor', ali), /zaten var/);
  f.createDir(id, 'Rapor', 'Ic', ali);
  const mk = (dir, name) => {
    fs.mkdirSync(f.folderDir(id), { recursive: true });
    const storedPath = path.join(f.folderDir(id), f.newStoredName(name));
    fs.writeFileSync(storedPath, 'x');
    return f.addFile(id, { originalName: name, storedPath, size: 1, ownerId: ali, level: 'write', dir });
  };
  const kok = mk('', 'a.txt');
  const alt = mk('Rapor', 'a.txt');
  const ic = mk('Rapor/Ic', 'b.txt');
  assert.equal(alt.file.name, 'a.txt');
  assert.deepEqual(f.listFiles(id, '').map((x) => x.name), ['a.txt']);
  assert.deepEqual(f.listFiles(id, 'Rapor').map((x) => x.name), ['a.txt']);
  assert.deepEqual(f.listDirs(id, '').map((d) => [d.name, d.fileCount]), [['Rapor', 2]]);
  assert.throws(() => mk('Yok', 'c.txt'), /bulunamadı/);
  const paths = [alt, ic].map((x) => f.getFile(id, x.file.id).storedPath);
  assert.deepEqual(f.deleteDir(id, 'Rapor'), { files: 2 });
  for (const p of paths) assert.equal(fs.existsSync(p), false);
  assert.ok(f.getFile(id, kok.file.id));
  assert.deepEqual(f.listDirs(id, ''), []);
  assert.throws(() => f.deleteDir(id, ''), /silinemez/);
});

test('oluşturan: sunucu klasöründe oluşturan, PC klasöründe sahip, eski kayıtta null', () => {
  const a = f.createFolder('Duyurular', ali).id;
  const eski = f.createFolder('Eski').id; // oluşturan kaydedilmemiş (eski sürüm gibi)
  const pc = f.createHostFolder(veli, 'b'.repeat(32), 'Taramalar').id;
  const adminList = f.adminFolders();
  const by = (id) => adminList.find((x) => x.id === id);
  assert.equal(by(a).createdBy, 'ali');
  assert.equal(by(eski).createdBy, null);
  assert.equal(by(pc).createdBy, 'veli');
  assert.ok(by(a).createdAt);
  f.setAccess(a, [{ userId: f.EVERYONE, level: 'read' }]);
  assert.equal(f.listFoldersFor(veli, false).find((x) => x.id === a).createdBy, 'ali');
});

// ---- Kota (tasarım 2026-12-14 §1) ----
const GB = 1073741824;

test('kota: yeni klasör 1 GB; kullanılan alt klasörler dahil toplamdır; listelerde görünür', () => {
  const { id } = f.createFolder('Kota');
  f.setAccess(id, [{ userId: ali, level: 'write' }]);
  put(id, 'a.txt', { content: 'x'.repeat(10) });
  f.createDir(id, '', 'alt', ali);
  fs.mkdirSync(f.folderDir(id), { recursive: true });
  const sp = path.join(f.folderDir(id), f.newStoredName('b.txt'));
  fs.writeFileSync(sp, 'y'.repeat(5));
  f.addFile(id, { originalName: 'b.txt', storedPath: sp, size: 5, ownerId: ali, level: 'write', dir: 'alt' });
  assert.deepEqual(f.folderUsage(id), { quotaBytes: GB, usedBytes: 15 });
  const mine = f.listFoldersFor(ali, false).find((x) => x.id === id);
  assert.equal(mine.quotaBytes, GB);
  assert.equal(mine.usedBytes, 15);
  const adm = f.adminFolders().find((x) => x.id === id);
  assert.equal(adm.quotaBytes, GB);
  assert.equal(adm.usedBytes, 15);
});

test('kota: setQuota 0,1–1000 GB kabul eder, geçersizi 400 ile reddeder', () => {
  const { id } = f.createFolder('Kota');
  assert.equal(f.setQuota(id, 0.1).quotaBytes, Math.round(0.1 * GB));
  assert.equal(f.setQuota(id, 1000).quotaBytes, 1000 * GB);
  assert.equal(f.setQuota(id, 2.5).quotaBytes, 2.5 * GB);
  for (const bad of [0, 0.09, 1000.1, -1, NaN, Infinity, '1', null, undefined, {}]) {
    assert.throws(() => f.setQuota(id, bad), (e) => e instanceof f.FolderError && e.status === 400, String(bad));
  }
  assert.equal(f.folderUsage(id).quotaBytes, 2.5 * GB);
  assert.throws(() => f.setQuota(99999, 1), (e) => e.status === 404);
});

test('kota: quotaExceeded kullanılan + gelen > kota ise true', () => {
  const { id } = f.createFolder('Kota');
  put(id, 'a.txt', { content: 'x'.repeat(100) });
  db.prepare('UPDATE shared_folders SET quota_bytes = 150 WHERE id = ?').run(id);
  assert.equal(f.quotaExceeded(id, 50), false);
  assert.equal(f.quotaExceeded(id, 51), true);
  assert.match(f.quotaMessage(GB), /^Klasör dolu \(kota: 1 GB\)$/);
  assert.match(f.quotaMessage(2.5 * GB), /^Klasör dolu \(kota: 2,5 GB\)$/);
});

test('kota göçü: eski shared_folders satırları 1 GB alır; tekrar çalıştırma bozmaz', () => {
  const old = new DatabaseSync(':memory:');
  old.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, pin_hash TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), status TEXT NOT NULL DEFAULT 'active', is_admin INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE shared_folders (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    INSERT INTO shared_folders (name) VALUES ('Eski');`);
  migrate(old);
  migrate(old);
  assert.equal(old.prepare("SELECT quota_bytes q FROM shared_folders WHERE name = 'Eski'").get().q, GB);
  old.exec("INSERT INTO shared_folders (name) VALUES ('Yeni')");
  assert.equal(old.prepare("SELECT quota_bytes q FROM shared_folders WHERE name = 'Yeni'").get().q, GB);
});
