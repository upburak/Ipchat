import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-folders-routes-'));
process.env.IPCHAT_DB_PATH = ':memory:';
process.env.IPCHAT_DATA_DIR = tmp;
process.env.IPCHAT_UPLOADS_DIR = path.join(tmp, 'uploads');
process.env.IPCHAT_FOLDER_MAX_BYTES = '4096'; // 200 MB yerine küçük sınır

const { db } = await import('../src/db.js');
const auth = await import('../src/auth.js');
const f = await import('../src/folders.js');
const { applyAction } = await import('../src/admin.js');
const { createFoldersRouter } = await import('../src/routes/folders.js');

const app = express();
app.use(express.json());
app.use('/api', createFoldersRouter(null));
const server = http.createServer(app);
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => {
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
async function upload(url, token, content = 'merhaba', name = 'rapor.pdf', field = 'file') {
  const fd = new FormData();
  fd.append(field, new Blob([content]), name);
  const res = await fetch(base + url, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const download = (url, token) => fetch(base + url, { headers: { Authorization: `Bearer ${token}` } });
const logOf = (extra = '') => db.prepare(`SELECT * FROM folder_log ${extra} ORDER BY id`).all();
const diskFiles = (id) => (fs.existsSync(f.folderDir(id)) ? fs.readdirSync(f.folderDir(id)) : []);

let adm, ali, veli, ayse; // oturum belirteçleri
let aliId, veliId, ayseId;
beforeEach(() => {
  db.exec('DELETE FROM folder_log; DELETE FROM folder_files; DELETE FROM folder_access; DELETE FROM shared_folders; DELETE FROM sessions; DELETE FROM devices; DELETE FROM users;');
  fs.rmSync(path.join(tmp, 'shared'), { recursive: true, force: true });
  adm = auth.register('yonetici', 'sifre123').token;
  for (const n of ['ali', 'veli', 'ayse']) auth.register(n, 'sifre123');
  db.prepare("UPDATE users SET status = 'active' WHERE username != 'yonetici'").run();
  ali = auth.login('ali', 'sifre123').token;
  veli = auth.login('veli', 'sifre123').token;
  ayse = auth.login('ayse', 'sifre123').token;
  const id = (n) => db.prepare('SELECT id FROM users WHERE username = ?').get(n).id;
  [aliId, veliId, ayseId] = [id('ali'), id('veli'), id('ayse')];
});

async function mkFolder(name = 'Taramalar', entries = []) {
  const r = await call('POST', '/api/admin/folders', adm, { name });
  assert.equal(r.status, 200);
  if (entries.length) assert.equal((await call('PUT', `/api/admin/folders/${r.body.id}/access`, adm, { entries })).status, 200);
  return r.body.id;
}

test('oturumsuz 401, yönetici dışı yönetici ucunda 403', async () => {
  assert.equal((await call('GET', '/api/folders')).status, 401);
  assert.equal((await call('GET', '/api/folders/log')).status, 401);
  assert.equal((await call('GET', '/api/admin/folders')).status, 401);
  assert.equal((await call('GET', '/api/admin/folders', ali)).status, 403);
  assert.equal((await call('POST', '/api/admin/folders', ali, { name: 'x' })).status, 403);
  assert.equal((await call('PUT', '/api/admin/folders/1/access', ali, { entries: [] })).status, 403);
  assert.equal((await call('GET', '/api/admin/folders/log', ali)).status, 403);
});

test('yönetici uçları: oluştur, çakışma 409, yeniden adlandır, erişim, sil', async () => {
  const id = await mkFolder('Bir');
  assert.equal((await call('POST', '/api/admin/folders', adm, { name: 'bIR' })).status, 409);
  assert.equal((await call('POST', '/api/admin/folders', adm, { name: '' })).status, 400);
  assert.deepEqual((await call('PATCH', `/api/admin/folders/${id}`, adm, { name: 'Yeni' })).body, { id, name: 'Yeni' });
  const acc = await call('PUT', `/api/admin/folders/${id}/access`, adm, { entries: [{ userId: 0, level: 'read' }, { userId: aliId, level: 'write' }] });
  assert.equal(acc.body.createdBy, 'yonetici');
  delete acc.body.createdBy;
  delete acc.body.createdAt;
  assert.deepEqual(acc.body, { id, name: 'Yeni', fileCount: 0, quotaBytes: 1073741824, usedBytes: 0, access: [{ userId: 0, level: 'read' }, { userId: aliId, level: 'write' }] });
  assert.equal((await call('PUT', `/api/admin/folders/${id}/access`, adm, { entries: [{ userId: aliId, level: 'tanri' }] })).status, 400);
  assert.equal((await call('PUT', `/api/admin/folders/999/access`, adm, { entries: [] })).status, 404);
  assert.equal((await call('GET', '/api/admin/folders', adm)).body.length, 1);
  assert.equal((await call('DELETE', `/api/admin/folders/${id}`, adm)).status, 200);
  assert.equal((await call('DELETE', `/api/admin/folders/${id}`, adm)).status, 404);
});

test('yetkisiz kullanıcı: listede yok, dosya listesi 404, kayıtta reddedildi', async () => {
  const id = await mkFolder('Gizli', [{ userId: aliId, level: 'read' }]);
  assert.deepEqual((await call('GET', '/api/folders', veli)).body, []);
  assert.equal((await call('GET', `/api/folders/${id}/files`, veli)).status, 404);
  const l = logOf();
  assert.equal(l.length, 1);
  assert.deepEqual([l[0].user_id, l[0].action, l[0].result], [veliId, 'listeleme', 'reddedildi']);
  assert.equal((await call('GET', '/api/folders/abc/files', veli)).status, 404);
  assert.equal((await call('GET', '/api/folders/9999/files', adm)).status, 404);
});

test('read: listeler ve indirir (bayt bayta), yükleyemez ve silemez', async () => {
  const id = await mkFolder('K', [{ userId: aliId, level: 'full' }, { userId: veliId, level: 'read' }]);
  const bytes = Buffer.from([0, 1, 2, 250, 251, 252, 0, 99]);
  const up = await upload(`/api/folders/${id}/files`, ali, bytes, 'Öğrenci Listesi.pdf');
  assert.equal(up.status, 200);
  assert.equal(up.body.overwritten, false);
  assert.deepEqual(Object.keys(up.body.file).sort(), ['createdAt', 'dir', 'id', 'name', 'ownerId', 'ownerName', 'size']);
  assert.equal(up.body.file.name, 'Öğrenci Listesi.pdf');
  assert.equal(up.body.file.size, 8);
  const fid = up.body.file.id;

  const listed = (await call('GET', '/api/folders', veli)).body;
  assert.equal(listed[0].createdBy, 'yonetici');
  assert.deepEqual(listed.map(({ createdBy, createdAt, ...r }) => r), [{ id, name: 'K', level: 'read', fileCount: 1, quotaBytes: 1073741824, usedBytes: 8 }]);
  const ls = await call('GET', `/api/folders/${id}/files`, veli);
  assert.deepEqual(ls.body.folder, { id, name: 'K', level: 'read' });
  assert.equal(ls.body.files.length, 1);

  const dl = await download(`/api/folders/${id}/files/${fid}/download`, veli);
  assert.equal(dl.status, 200);
  assert.deepEqual(Buffer.from(await dl.arrayBuffer()), bytes);
  assert.equal(dl.headers.get('x-content-type-options'), 'nosniff');
  assert.match(dl.headers.get('content-disposition'), /^attachment; filename=".*"; filename\*=UTF-8''%C3%96%C4%9Frenci%20Listesi\.pdf$/);

  assert.equal((await upload(`/api/folders/${id}/files`, veli)).status, 403);
  assert.equal((await call('DELETE', `/api/folders/${id}/files/${fid}`, veli)).status, 403);
  assert.equal(diskFiles(id).length, 1);
  const acts = logOf().map((r) => `${r.action}:${r.result}`);
  assert.deepEqual(acts, ['birakma:basarili', 'listeleme:basarili', 'indirme:basarili', 'birakma:reddedildi', 'silme:reddedildi']);
});

test('write: yükler, kendininkini siler, başkasınınkini silemez', async () => {
  const id = await mkFolder('K', [{ userId: 0, level: 'write' }]);
  const a = (await upload(`/api/folders/${id}/files`, ali, 'a', 'a.txt')).body.file;
  const v = (await upload(`/api/folders/${id}/files`, veli, 'v', 'v.txt')).body.file;
  assert.equal((await call('DELETE', `/api/folders/${id}/files/${v.id}`, ali)).status, 403);
  assert.deepEqual((await call('DELETE', `/api/folders/${id}/files/${a.id}`, ali)).body, { ok: true });
  assert.equal(diskFiles(id).length, 1);
  assert.equal((await call('GET', `/api/folders/${id}/files`, ali)).body.files.length, 1);
  const del = logOf("WHERE action = 'silme'");
  assert.deepEqual(del.map((r) => [r.result, r.file_name]), [['reddedildi', 'v.txt'], ['basarili', 'a.txt']]);
});

test('full: başkasınınkini siler; aynı adlıda hem full hem write (2) alır, üzerine yazılmaz', async () => {
  const id = await mkFolder('K', [{ userId: aliId, level: 'full' }, { userId: veliId, level: 'write' }]);
  const first = (await upload(`/api/folders/${id}/files`, veli, 'eski', 'Rapor.pdf')).body.file;
  const second = await upload(`/api/folders/${id}/files`, veli, 'baska', 'rapor.PDF');
  assert.equal(second.body.file.name, 'rapor (2).PDF');
  assert.equal(second.body.overwritten, false);

  const ow = await upload(`/api/folders/${id}/files`, ali, 'yeni-icerik', 'RAPOR.pdf');
  assert.equal(ow.body.overwritten, false);
  assert.equal(ow.body.file.name, 'RAPOR (3).pdf');
  assert.equal(diskFiles(id).length, 3);
  const dl = await download(`/api/folders/${id}/files/${first.id}/download`, veli);
  assert.equal(await dl.text(), 'eski');
  assert.equal(logOf("WHERE action = 'uzerine-yazma'").length, 0);

  assert.equal((await call('DELETE', `/api/folders/${id}/files/${second.body.file.id}`, ali)).status, 200);
  assert.equal(diskFiles(id).length, 2);
});

test('kötü adlı yükleme diske yansımaz; indirme başlığı temiz', async () => {
  const id = await mkFolder('K', [{ userId: aliId, level: 'write' }]);
  for (const name of ['../../x.txt', '..\\..\\y.txt', 'a\r\nSet-Cookie: x=1.txt', 'u'.repeat(400) + '.pdf']) {
    const r = await upload(`/api/folders/${id}/files`, ali, 'z', name);
    assert.equal(r.status, 200, name);
    const dl = await download(`/api/folders/${id}/files/${r.body.file.id}/download`, ali);
    const cd = dl.headers.get('content-disposition');
    assert.ok(!/[\r\n]/.test(cd));
    assert.equal(dl.headers.get('set-cookie'), null);
    await dl.arrayBuffer();
  }
  const files = diskFiles(id);
  assert.equal(files.length, 4);
  for (const n of files) assert.match(n, /^[0-9a-f]{32}(\.[a-z0-9]{1,10})?$/);
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'shared')), [String(id)]);
  assert.ok(!fs.existsSync(path.join(tmp, 'x.txt')));
});

test('başka klasörün fileId\'si: 404 ve kayıtta reddedildi', async () => {
  const k1 = await mkFolder('Bir', [{ userId: aliId, level: 'full' }]);
  const k2 = await mkFolder('Iki', [{ userId: aliId, level: 'full' }]);
  const fid = (await upload(`/api/folders/${k1}/files`, ali)).body.file.id;
  assert.equal((await download(`/api/folders/${k2}/files/${fid}/download`, ali)).status, 404);
  assert.equal((await call('DELETE', `/api/folders/${k2}/files/${fid}`, ali)).status, 404);
  assert.equal((await call('GET', `/api/folders/${k2}/files/abc/download`, ali)).status, 404);
  assert.equal((await call('GET', `/api/folders/${k1}/files`, ali)).body.files.length, 1);
  const bad = logOf("WHERE result = 'reddedildi'");
  assert.deepEqual(bad.map((r) => r.action), ['indirme', 'silme']);
  assert.equal(diskFiles(k1).length, 1);
});

test('yetkisiz yükleme diske hiçbir şey yazmaz; yanlış alan adı 400; boş istek 400', async () => {
  const id = await mkFolder('K', [{ userId: veliId, level: 'read' }, { userId: aliId, level: 'write' }]);
  assert.equal((await upload(`/api/folders/${id}/files`, veli)).status, 403);
  assert.equal((await upload(`/api/folders/${id}/files`, ayse)).status, 404);
  assert.deepEqual(diskFiles(id), []);
  assert.equal((await upload(`/api/folders/${id}/files`, ali, 'x', 'a.txt', 'baska')).status, 400);
  assert.equal((await call('POST', `/api/folders/${id}/files`, ali, {})).status, 400);
  assert.deepEqual(diskFiles(id), []);
});

test('sınırı aşan yükleme 413 ve diskte kalıntı yok; sınırda olan geçer', async () => {
  const id = await mkFolder('K', [{ userId: aliId, level: 'write' }]);
  const big = await upload(`/api/folders/${id}/files`, ali, Buffer.alloc(5000, 1), 'buyuk.bin');
  assert.equal(big.status, 413);
  assert.match(big.body.error, /Dosya çok büyük/);
  assert.deepEqual(diskFiles(id), []);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM folder_files').get().n, 0);
  assert.equal((await upload(`/api/folders/${id}/files`, ali, Buffer.alloc(4096, 1), 'sinir.bin')).status, 200);
  assert.deepEqual(logOf("WHERE result = 'basarisiz'").map((r) => r.action), ['birakma']);
});

test('yarıda kesilen yükleme dosya bırakmaz', async () => {
  const id = await mkFolder('K', [{ userId: aliId, level: 'write' }]);
  await new Promise((resolve) => {
    const boundary = 'xxBOUNDARYxx';
    const req = http.request(base + `/api/folders/${id}/files`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ali}`, 'Content-Type': `multipart/form-data; boundary=${boundary}`, 'Content-Length': '100000' },
    });
    req.on('error', () => {});
    req.on('close', resolve);
    req.write(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="yari.bin"\r\nContent-Type: application/octet-stream\r\n\r\n${'a'.repeat(1000)}`);
    setTimeout(() => req.destroy(), 150);
  });
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(diskFiles(id), []);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM folder_files').get().n, 0);
});

test('klasör silinince diskteki dizin gider', async () => {
  const id = await mkFolder('K', [{ userId: aliId, level: 'write' }]);
  await upload(`/api/folders/${id}/files`, ali);
  assert.equal(diskFiles(id).length, 1);
  assert.equal((await call('DELETE', `/api/admin/folders/${id}`, adm)).status, 200);
  assert.equal(fs.existsSync(f.folderDir(id)), false);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM folder_files').get().n, 0);
});

test('aynı anda aynı adlı iki yükleme çakışmasız kalır', async () => {
  const id = await mkFolder('K', [{ userId: 0, level: 'write' }]);
  const rs = await Promise.all([
    upload(`/api/folders/${id}/files`, ali, '1', 'Rapor.pdf'),
    upload(`/api/folders/${id}/files`, veli, '2', 'rapor.pdf'),
    upload(`/api/folders/${id}/files`, ayse, '3', 'RAPOR.PDF'),
  ]);
  assert.ok(rs.every((r) => r.status === 200));
  const names = (await call('GET', `/api/folders/${id}/files`, ali)).body.files.map((x) => x.name.toLowerCase()).sort();
  assert.deepEqual(names, ['rapor (2).pdf', 'rapor (3).pdf', 'rapor.pdf']);
  assert.equal(diskFiles(id).length, 3);
});

test('kayıt: kullanıcı yalnızca kendini, yönetici hepsini görür; silme ucu yok', async () => {
  const id = await mkFolder('K', [{ userId: 0, level: 'write' }]);
  await upload(`/api/folders/${id}/files`, ali, 'a', 'a.txt');
  await upload(`/api/folders/${id}/files`, veli, 'b', 'b.txt');
  const mine = (await call('GET', '/api/folders/log', ali)).body;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].userId, aliId);
  assert.equal(mine[0].username, 'ali');
  assert.equal(mine[0].folderName, 'K');
  assert.equal(mine[0].fileName, 'a.txt');
  assert.equal((await call('GET', '/api/admin/folders/log', adm)).body.length, 2);
  assert.equal((await call('GET', '/api/admin/folders/log?limit=1', adm)).body.length, 1);
  assert.equal((await call('DELETE', '/api/folders/log', ali)).status, 404);
  assert.equal((await call('DELETE', '/api/admin/folders/log', adm)).status, 404);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM folder_log').get().n, 2);
});

test('silinen kullanıcının erişimi temizlenir, dosyaları kalır (sahip "Silinmiş kullanıcı")', async () => {
  const id = await mkFolder('K', [{ userId: aliId, level: 'write' }, { userId: veliId, level: 'read' }]);
  await upload(`/api/folders/${id}/files`, ali, 'a', 'a.txt');
  const adminId = db.prepare("SELECT id FROM users WHERE username = 'yonetici'").get().id;
  applyAction(adminId, aliId, 'delete', null);
  assert.deepEqual(db.prepare('SELECT user_id FROM folder_access WHERE folder_id = ?').all(id).map((r) => r.user_id), [veliId]);
  const ls = (await call('GET', `/api/folders/${id}/files`, veli)).body.files;
  assert.equal(ls.length, 1);
  assert.equal(ls[0].ownerName, 'Silinmiş kullanıcı');
  assert.equal((await call('GET', '/api/folders', ali)).status, 401); // oturum zaten düştü
});

test('kapatılan hesabın oturumu düşer', async () => {
  const id = await mkFolder('K', [{ userId: aliId, level: 'read' }]);
  const adminId = db.prepare("SELECT id FROM users WHERE username = 'yonetici'").get().id;
  applyAction(adminId, aliId, 'disable', null);
  assert.equal((await call('GET', `/api/folders/${id}/files`, ali)).status, 401);
});

// ---- Kota (tasarım 2026-12-14 §1) ----
const setQuotaBytes = (id, n) => db.prepare('UPDATE shared_folders SET quota_bytes = ? WHERE id = ?').run(n, id);

test('kota: dolunca 413 "Klasör dolu", diske yazılmaz, kayıtta basarisiz; yükseltince geçer', async () => {
  const id = await mkFolder('K', [{ userId: aliId, level: 'write' }]);
  setQuotaBytes(id, 2000);
  assert.equal((await upload(`/api/folders/${id}/files`, ali, Buffer.alloc(1500, 1), 'a.bin')).status, 200);
  const full = await upload(`/api/folders/${id}/files`, ali, Buffer.alloc(1000, 2), 'b.bin');
  assert.equal(full.status, 413);
  assert.match(full.body.error, /^Klasör dolu \(kota: /);
  assert.equal(diskFiles(id).length, 1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM folder_files').get().n, 1);
  const last = logOf("WHERE result = 'basarisiz'").at(-1);
  assert.equal(last.action, 'birakma');
  assert.equal(last.reason, 'Klasör dolu');
  const patched = await call('PATCH', `/api/admin/folders/${id}`, adm, { quotaGb: 0.1 });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.quotaBytes, Math.round(0.1 * 1073741824));
  assert.equal((await upload(`/api/folders/${id}/files`, ali, Buffer.alloc(1000, 2), 'b.bin')).status, 200);
  const listed = (await call('GET', '/api/folders', ali)).body.find((x) => x.id === id);
  assert.equal(listed.usedBytes, 2500);
  assert.equal(listed.quotaBytes, Math.round(0.1 * 1073741824));
});

test('kota: Content-Length yoksa yazımdan sonra denetlenir, geçici dosya silinir', async () => {
  const id = await mkFolder('K', [{ userId: aliId, level: 'write' }]);
  setQuotaBytes(id, 2000);
  assert.equal((await upload(`/api/folders/${id}/files`, ali, Buffer.alloc(1500, 1), 'a.bin')).status, 200);
  const status = await new Promise((resolve, reject) => {
    const boundary = 'xxBOUNDARYxx';
    const req = http.request(base + `/api/folders/${id}/files`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ali}`, 'Content-Type': `multipart/form-data; boundary=${boundary}`, 'Transfer-Encoding': 'chunked' },
    }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.write(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="c.bin"\r\nContent-Type: application/octet-stream\r\n\r\n`);
    req.write('c'.repeat(1000));
    req.end(`\r\n--${boundary}--\r\n`);
  });
  assert.equal(status, 413);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(diskFiles(id).length, 1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM folder_files').get().n, 1);
});

test('kota ayarı: yönetici dışı 403, geçersiz 400, yeniden adlandırma bozulmaz', async () => {
  const id = await mkFolder('K');
  assert.equal((await call('PATCH', `/api/admin/folders/${id}`, ali, { quotaGb: 5 })).status, 403);
  for (const bad of [0, 0.05, 1001, 'abc', null, -2]) {
    assert.equal((await call('PATCH', `/api/admin/folders/${id}`, adm, { quotaGb: bad })).status, 400, String(bad));
  }
  assert.equal((await call('PATCH', '/api/admin/folders/999', adm, { quotaGb: 1 })).status, 404);
  assert.deepEqual((await call('PATCH', `/api/admin/folders/${id}`, adm, { name: 'Yeni' })).body, { id, name: 'Yeni' });
  const both = await call('PATCH', `/api/admin/folders/${id}`, adm, { name: 'Üç', quotaGb: 3 });
  assert.deepEqual(both.body, { id, name: 'Üç', quotaBytes: 3 * 1073741824 });
  assert.equal((await call('GET', '/api/admin/folders', adm)).body[0].quotaBytes, 3 * 1073741824);
});
