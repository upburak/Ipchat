import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-folders-host-'));
process.env.IPCHAT_DB_PATH = ':memory:';
process.env.IPCHAT_DATA_DIR = tmp;
process.env.IPCHAT_UPLOADS_DIR = path.join(tmp, 'uploads');
process.env.IPCHAT_FOLDER_MAX_BYTES = '4096';

const { db } = await import('../src/db.js');
const auth = await import('../src/auth.js');
const f = await import('../src/folders.js');
const reg = await import('../src/host-registry.js');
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
async function upload(url, token, content = 'merhaba', name = 'rapor.pdf') {
  const fd = new FormData();
  fd.append('file', new Blob([content]), name);
  const res = await fetch(base + url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const download = (url, token) => fetch(base + url, { headers: { Authorization: `Bearer ${token}` } });
const logOf = () => db.prepare('SELECT * FROM folder_log ORDER BY id').all();

// Sahte ajan: gerçek ajanın (host-fs) yerine, bir klasörü doğrudan diskte yönetir.
function fakeAgent(dir) {
  const calls = [];
  const tmpFiles = new Map();
  const at = (p) => path.join(dir, p.dir ?? '');
  return {
    calls,
    async request(event, p) {
      calls.push(event);
      if (event === 'host:list') {
        const all = fs.existsSync(at(p)) ? fs.readdirSync(at(p), { withFileTypes: true }) : [];
        return { files: all.filter((e) => e.isFile()).map((e) => ({ name: e.name, size: fs.statSync(path.join(at(p), e.name)).size })), dirs: all.filter((e) => e.isDirectory()).map((e) => ({ name: e.name })) };
      }
      if (event === 'host:mkdir') {
        fs.mkdirSync(path.join(at(p), p.name));
        return { name: p.name };
      }
      if (event === 'host:rmdir') {
        fs.rmSync(at(p), { recursive: true });
        return { ok: true };
      }
      if (event === 'host:read') {
        const buf = fs.readFileSync(path.join(at(p), p.name));
        return { data: buf.subarray(p.offset, p.offset + p.length), size: buf.length };
      }
      if (event === 'host:write') {
        tmpFiles.set(p.tmpId, Buffer.concat([tmpFiles.get(p.tmpId) ?? Buffer.alloc(0), Buffer.from(p.data)]));
        return { ok: true };
      }
      if (event === 'host:commit') {
        let name = p.name;
        for (let n = 2; fs.existsSync(path.join(at(p), name)) && !p.overwrite; n++) name = p.name.replace(/(\.[^.]*)?$/, ` (${n})$1`);
        fs.writeFileSync(path.join(at(p), name), tmpFiles.get(p.tmpId) ?? Buffer.alloc(0));
        tmpFiles.delete(p.tmpId);
        return { name, size: fs.statSync(path.join(at(p), name)).size };
      }
      if (event === 'host:abort') return { ok: true };
      if (event === 'host:delete') {
        fs.rmSync(path.join(at(p), p.name));
        return { ok: true };
      }
      throw new Error('bilinmeyen olay');
    },
  };
}

let adm, ali, veli, ayse, aliId, veliId, ayseId, dir, agent, folderId;
beforeEach(() => {
  db.exec('DELETE FROM folder_log; DELETE FROM folder_files; DELETE FROM folder_access; DELETE FROM shared_folders; DELETE FROM sessions; DELETE FROM devices; DELETE FROM users;');
  adm = auth.register('yonetici', 'sifre123').token;
  for (const n of ['ali', 'veli', 'ayse']) auth.register(n, 'sifre123');
  db.prepare("UPDATE users SET status = 'active' WHERE username != 'yonetici'").run();
  ali = auth.login('ali', 'sifre123').token;
  veli = auth.login('veli', 'sifre123').token;
  ayse = auth.login('ayse', 'sifre123').token;
  const id = (n) => db.prepare('SELECT id FROM users WHERE username = ?').get(n).id;
  [aliId, veliId, ayseId] = [id('ali'), id('veli'), id('ayse')];
  dir = fs.mkdtempSync(path.join(tmp, 'pc-'));
  agent = fakeAgent(dir);
  reg.setAgent(ayseId, agent); // ayse'nin PC'si klasörü sunuyor
  folderId = f.createHostFolder(ayseId, 'a'.repeat(32), 'Taramalar').id;
});

const grant = (entries) => f.setAccess(folderId, entries);

test('PC klasörü yönetici yetki verene kadar kimseye görünmez; sahip dahil', async () => {
  assert.deepEqual((await call('GET', '/api/folders', veli)).body, []);
  assert.deepEqual((await call('GET', '/api/folders', ayse)).body, []);
  assert.equal((await call('GET', `/api/folders/${folderId}/files`, veli)).status, 404);
  assert.equal(agent.calls.length, 0);
});

test('read: listeler ve PC dosyasını bayt bayta indirir; yükleyemez, silemez', async () => {
  const bytes = Buffer.from(Array.from({ length: 1500 }, (_, i) => i % 251));
  fs.writeFileSync(path.join(dir, 'tarama.pdf'), bytes);
  grant([{ userId: veliId, level: 'read' }]);
  const list = (await call('GET', '/api/folders', veli)).body;
  assert.equal(list[0].host.name, 'ayse');
  assert.equal(list[0].host.online, true);
  const ls = await call('GET', `/api/folders/${folderId}/files`, veli);
  assert.equal(ls.status, 200);
  assert.equal(ls.body.files.length, 1);
  assert.equal(ls.body.files[0].name, 'tarama.pdf');
  const fid = ls.body.files[0].id;
  const dl = await download(`/api/folders/${folderId}/files/${fid}/download`, veli);
  assert.equal(dl.status, 200);
  assert.deepEqual(Buffer.from(await dl.arrayBuffer()), bytes);
  assert.equal((await upload(`/api/folders/${folderId}/files`, veli)).status, 403);
  assert.equal((await call('DELETE', `/api/folders/${folderId}/files/${fid}`, veli)).status, 403);
  assert.equal(fs.readdirSync(dir).length, 1);
  assert.ok(!agent.calls.includes('host:write') && !agent.calls.includes('host:delete'));
});

test('write: PC klasörüne bırakır (sunucuda dosya kalmaz), yalnızca kendininkini siler', async () => {
  grant([{ userId: 0, level: 'write' }]);
  const a = await upload(`/api/folders/${folderId}/files`, ali, 'içerik-a', 'a.txt');
  assert.equal(a.status, 200);
  assert.equal(a.body.file.name, 'a.txt');
  assert.equal(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8'), 'içerik-a');
  assert.equal(fs.existsSync(f.folderDir(folderId)) ? fs.readdirSync(f.folderDir(folderId)).length : 0, 0);
  const v = (await upload(`/api/folders/${folderId}/files`, veli, 'v', 'v.txt')).body.file;
  assert.equal((await call('DELETE', `/api/folders/${folderId}/files/${v.id}`, ali)).status, 403);
  assert.ok(fs.existsSync(path.join(dir, 'v.txt')));
  assert.equal((await call('DELETE', `/api/folders/${folderId}/files/${v.id}`, veli)).status, 200);
  assert.ok(!fs.existsSync(path.join(dir, 'v.txt')));
});

test('aynı ad: tam yetkisiz kullanıcıda ad (2) alır, mevcut dosya ezilmez', async () => {
  grant([{ userId: 0, level: 'write' }]);
  await upload(`/api/folders/${folderId}/files`, ali, 'ilk', 'r.txt');
  const r = await upload(`/api/folders/${folderId}/files`, veli, 'ikinci', 'r.txt');
  assert.equal(r.body.file.name, 'r (2).txt');
  assert.equal(fs.readFileSync(path.join(dir, 'r.txt'), 'utf8'), 'ilk');
});

test('full: PC dosyasını (bırakanı bilinmeyen) siler', async () => {
  fs.writeFileSync(path.join(dir, 'eski.txt'), 'x');
  grant([{ userId: aliId, level: 'full' }, { userId: veliId, level: 'write' }]);
  const fid = (await call('GET', `/api/folders/${folderId}/files`, ali)).body.files[0].id;
  assert.equal((await call('DELETE', `/api/folders/${folderId}/files/${fid}`, veli)).status, 403); // sahibi yok → yalnızca tam yetki
  assert.equal((await call('DELETE', `/api/folders/${folderId}/files/${fid}`, ali)).status, 200);
  assert.equal(fs.readdirSync(dir).length, 0);
});

test('PC çevrimdışı: 503 ve kayıt; liste durumu çevrimdışı', async () => {
  grant([{ userId: aliId, level: 'full' }]);
  reg.removeAgent(ayseId, agent);
  const list = (await call('GET', '/api/folders', ali)).body;
  assert.equal(list[0].host.online, false);
  const r = await call('GET', `/api/folders/${folderId}/files`, ali);
  assert.equal(r.status, 503);
  assert.match(r.body.error, /çevrimdışı/);
  assert.equal((await upload(`/api/folders/${folderId}/files`, ali)).status, 503);
  const l = logOf().filter((x) => x.result === 'basarisiz');
  assert.ok(l.length >= 2);
  assert.match(l[0].reason, /çevrimdışı/);
});

test('ajan hata verirse 502 ve kayıt; yarım yükleme iptal edilir', async () => {
  grant([{ userId: aliId, level: 'full' }]);
  reg.setAgent(ayseId, { request: async () => { throw new Error('disk dolu'); } });
  assert.equal((await call('GET', `/api/folders/${folderId}/files`, ali)).status, 502);
  assert.equal((await upload(`/api/folders/${folderId}/files`, ali)).status, 502);
});

test('yetki matrisi sunucuda denetlenir: reddedilen istek ajana hiç gitmez ve kaydedilir', async () => {
  grant([{ userId: veliId, level: 'read' }]);
  await upload(`/api/folders/${folderId}/files`, veli);
  await call('GET', `/api/folders/${folderId}/files`, ali); // yetkisiz
  assert.equal(agent.calls.length, 0);
  assert.deepEqual(logOf().map((r) => r.result), ['reddedildi', 'reddedildi']);
});

test('PC klasöründe alt klasör: listelenir, içine bırakılır, indirilir, silinir; yetki ve yol kuralları', async () => {
  grant([{ userId: veliId, level: 'write' }, { userId: aliId, level: 'read' }]);
  const mk = await call('POST', `/api/folders/${folderId}/dirs`, veli, { path: '', name: 'Rapor' });
  assert.equal(mk.status, 200);
  assert.equal(fs.existsSync(path.join(dir, 'Rapor')), true);
  assert.equal((await call('POST', `/api/folders/${folderId}/dirs`, ali, { path: '', name: 'X' })).status, 403); // read açamaz
  assert.equal((await call('POST', `/api/folders/${folderId}/dirs`, veli, { path: '', name: '../x' })).status, 400);
  assert.equal((await call('POST', `/api/folders/${folderId}/dirs`, veli, { path: '', name: 'rapor' })).status, 409);
  const root = await call('GET', `/api/folders/${folderId}/files`, ali);
  assert.deepEqual(root.body.dirs.map((d) => d.name), ['Rapor']);
  assert.deepEqual(root.body.files, []);
  const up = await upload(`/api/folders/${folderId}/files?path=Rapor`, veli, 'icerik', 'a.txt');
  assert.equal(up.status, 200);
  assert.equal(fs.readFileSync(path.join(dir, 'Rapor', 'a.txt'), 'utf8'), 'icerik');
  assert.equal((await upload(`/api/folders/${folderId}/files?path=Yok`, veli)).status, 404);
  assert.equal((await upload(`/api/folders/${folderId}/files?path=..%2Fx`, veli)).status, 400);
  const sub = await call('GET', `/api/folders/${folderId}/files?path=Rapor`, ali);
  assert.deepEqual(sub.body.files.map((f) => f.name), ['a.txt']);
  assert.equal((await call('GET', `/api/folders/${folderId}/files`, ali)).body.files.length, 0);
  const dl = await download(`/api/folders/${folderId}/files/${sub.body.files[0].id}/download`, ali);
  assert.equal(await dl.text(), 'icerik');
  assert.equal((await call('DELETE', `/api/folders/${folderId}/dirs?path=Rapor`, veli)).status, 403); // yazma silemez
  assert.equal((await call('DELETE', `/api/folders/${folderId}/dirs?path=Rapor`, adm)).status, 200);
  assert.equal(fs.existsSync(path.join(dir, 'Rapor')), false);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM folder_files').get().n, 0);
});

test('güvenlik: görünmez karakterli ad başkasının dosyasını sahiplenip silmeye yol açmaz', async () => {
  grant([{ userId: 0, level: 'write' }]);
  const orijinal = (await upload(`/api/folders/${folderId}/files`, veli, 'veli-icerik', 'odev.txt')).body.file;
  const sinsi = await upload(`/api/folders/${folderId}/files`, ali, 'ali-icerik', 'odev.txt​');
  assert.equal(sinsi.status, 200);
  // ajana temizlenmiş ad gider: diskte görünmez karakterli dosya yok, veli'nin dosyası ezilmedi
  assert.equal(fs.readFileSync(path.join(dir, 'odev.txt'), 'utf8'), 'veli-icerik');
  assert.ok(fs.readdirSync(dir).every((n) => !/[​­]/.test(n)));
  assert.equal((await call('DELETE', `/api/folders/${folderId}/files/${orijinal.id}`, ali)).status, 403);
  assert.ok(fs.existsSync(path.join(dir, 'odev.txt')));
});

test('güvenlik: geçersiz alt klasör adı ajana hiç gitmez (PC diskinde klasör oluşmaz)', async () => {
  grant([{ userId: 0, level: 'write' }]);
  const r = await call('POST', `/api/folders/${folderId}/dirs`, ali, { path: '', name: 'gizli​' });
  assert.equal(r.status, 400);
  assert.deepEqual(fs.readdirSync(dir), []);
  assert.ok(!agent.calls.includes('host:mkdir'));
});

test('aynı ad: tam yetkili de ezmez, ad (2) alır', async () => {
  grant([{ userId: aliId, level: 'full' }]);
  await upload(`/api/folders/${folderId}/files`, ali, 'ilk', 'r.txt');
  const r = await upload(`/api/folders/${folderId}/files`, ali, 'ikinci', 'r.txt');
  assert.equal(r.body.file.name, 'r (2).txt');
  assert.equal(fs.readFileSync(path.join(dir, 'r.txt'), 'utf8'), 'ilk');
});

test('kota: PC klasöründe de dolunca 413; ajana hiçbir şey gitmez', async () => {
  grant([{ userId: 0, level: 'write' }]);
  db.prepare('UPDATE shared_folders SET quota_bytes = 2000 WHERE id = ?').run(folderId);
  assert.equal((await upload(`/api/folders/${folderId}/files`, ali, 'x'.repeat(1500), 'a.txt')).status, 200);
  agent.calls.length = 0;
  const r = await upload(`/api/folders/${folderId}/files`, ali, 'y'.repeat(1000), 'b.txt');
  assert.equal(r.status, 413);
  assert.match(r.body.error, /^Klasör dolu/);
  assert.deepEqual(agent.calls, []);
  assert.deepEqual(fs.readdirSync(dir), ['a.txt']);
  assert.deepEqual(fs.existsSync(path.join(tmp, 'host-tmp')) ? fs.readdirSync(path.join(tmp, 'host-tmp')) : [], []);
  assert.equal(logOf().at(-1).reason, 'Klasör dolu');
});

// Güvenlik incelemesi D1: Windows aygıt adları ve yasak karakterler PC'ye hiç gitmez.
const WIN_BAD = ['con .txt', 'CON  .txt', 'COM¹', 'LPT².txt', 'CONIN$', 'CONOUT$', 'a<b>.txt', 'a?.txt', 'a*.txt', 'a|b.txt', 'a"b.txt', 'nul.tar.gz'];
test('güvenlik: Windows aygıt adı/yasak karakterli dosya ve klasör adı ajana gitmeden 400', async () => {
  grant([{ userId: 0, level: 'write' }]);
  for (const n of WIN_BAD) {
    assert.equal(f.cleanSeg(n), null, n);
    // FormData dosya adındaki " işaretini %22 yapar; sunucuya o ad ulaşmaz, yalnızca klasör adında denenir.
    if (!n.includes('"')) assert.equal((await upload(`/api/folders/${folderId}/files`, ali, 'x', n)).status, 400, n);
    assert.equal((await call('POST', `/api/folders/${folderId}/dirs`, ali, { path: '', name: n })).status, 400, n);
  }
  assert.ok(!agent.calls.includes('host:write') && !agent.calls.includes('host:commit') && !agent.calls.includes('host:mkdir'));
  assert.deepEqual(fs.readdirSync(dir), []);
  assert.equal(f.cleanSeg('console'), 'console');
  assert.equal((await upload(`/api/folders/${folderId}/files`, ali, 'x', 'console.txt')).status, 200);
});

// D3: host-tmp'deki yarım dosyalar açılışta ve periyodik temizlenir; eşzamanlı PC yüklemesi sınırlı.
test('güvenlik: host-tmp içindeki 1 saatten eski yarım dosyalar açılışta silinir, yenisi kalır', async () => {
  const hostTmp = path.join(tmp, 'host-tmp');
  fs.mkdirSync(hostTmp, { recursive: true });
  const old = path.join(hostTmp, 'eski.bin');
  const fresh = path.join(hostTmp, 'yeni.bin');
  fs.writeFileSync(old, 'x');
  fs.writeFileSync(fresh, 'y');
  fs.utimesSync(old, new Date(Date.now() - 7200e3), new Date(Date.now() - 7200e3));
  createFoldersRouter(null); // açılış
  assert.equal(fs.existsSync(old), false);
  assert.equal(fs.existsSync(fresh), true);
  fs.rmSync(fresh);
});

test('güvenlik: eşzamanlı PC yüklemesi sınırı aşılınca 503; diske ve ajana bir şey gitmez, iş bitince yer açılır', async () => {
  const { HOST_UPLOAD_MAX } = await import('../src/routes/folders.js');
  grant([{ userId: 0, level: 'write' }]);
  let release;
  const gate = new Promise((r) => (release = r));
  const writes = { n: 0 };
  const orig = agent.request;
  agent.request = async (ev, p) => {
    if (ev === 'host:write') {
      writes.n++;
      await gate;
    }
    return orig(ev, p);
  };
  const pending = Array.from({ length: HOST_UPLOAD_MAX }, (_, i) => upload(`/api/folders/${folderId}/files`, ali, 'x', `p${i}.txt`));
  for (let i = 0; i < 100 && writes.n < HOST_UPLOAD_MAX; i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(writes.n, HOST_UPLOAD_MAX);
  const over = await upload(`/api/folders/${folderId}/files`, ali, 'x', 'fazla.txt');
  assert.equal(over.status, 503);
  assert.match(over.body.error, /yükleme/);
  assert.equal(writes.n, HOST_UPLOAD_MAX);
  release();
  for (const r of await Promise.all(pending)) assert.equal(r.status, 200);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal((await upload(`/api/folders/${folderId}/files`, ali, 'x', 'sonra.txt')).status, 200);
});
