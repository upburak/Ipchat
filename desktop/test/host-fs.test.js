import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { placeNew, listDir, readChunk, writeChunk, commitWrite, abortWrite, removeFile, cleanName, MAX_BYTES } from '../src/host-fs.js';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-hostfs-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
let root, outside;
beforeEach(() => {
  fs.rmSync(base, { recursive: true, force: true });
  root = path.join(base, 'paylasim');
  outside = path.join(base, 'disarisi');
  fs.mkdirSync(root, { recursive: true });
  fs.mkdirSync(outside, { recursive: true });
  fs.writeFileSync(path.join(outside, 'gizli.txt'), 'GIZLI');
});
const TMP = 'c'.repeat(32);

test('cleanName: yol, NUL, nokta, uzun ve boş adları reddeder', () => {
  for (const bad of ['', '.', '..', '../x', 'a/b', 'a\\b', 'a\0b', 'x'.repeat(201), null, 5, 'C:\\x', '.ipchat-tmp-abc'])
    assert.equal(cleanName(bad), null, String(bad));
  assert.equal(cleanName('Öğrenci Listesi.pdf'), 'Öğrenci Listesi.pdf');
});

test('listDir: yalnızca düz dosyalar; alt klasör, sembolik bağ ve geçici dosya yok', () => {
  fs.writeFileSync(path.join(root, 'a.txt'), '123');
  fs.mkdirSync(path.join(root, 'alt'));
  fs.writeFileSync(path.join(root, `.ipchat-tmp-${TMP}`), 'x');
  fs.symlinkSync(path.join(outside, 'gizli.txt'), path.join(root, 'baglanti.txt'));
  assert.deepEqual(listDir(root), [{ name: 'a.txt', size: 3 }]);
});

test('readChunk: parça okur, boyutu döner; yol atlatma ve sembolik bağ reddedilir', () => {
  fs.writeFileSync(path.join(root, 'a.txt'), '0123456789');
  const r = readChunk(root, 'a.txt', 3, 4);
  assert.equal(Buffer.from(r.data).toString(), '3456');
  assert.equal(r.size, 10);
  assert.throws(() => readChunk(root, '../disarisi/gizli.txt', 0, 10));
  fs.symlinkSync(path.join(outside, 'gizli.txt'), path.join(root, 'baglanti.txt'));
  assert.throws(() => readChunk(root, 'baglanti.txt', 0, 10));
  assert.throws(() => readChunk(root, 'yok.txt', 0, 10));
});

test('klasörün kendisi sembolik bağsa içine dalınmaz', () => {
  const link = path.join(base, 'link-kok');
  fs.symlinkSync(outside, link);
  assert.throws(() => listDir(link));
  assert.throws(() => readChunk(link, 'gizli.txt', 0, 10));
});

test('yazma: parçalar sırayla birleşir, commit ad verir; yarım dosya listelenmez', () => {
  writeChunk(root, TMP, 0, Buffer.from('ab'));
  writeChunk(root, TMP, 2, Buffer.from('cd'));
  assert.deepEqual(listDir(root), []);
  assert.deepEqual(commitWrite(root, TMP, 'r.txt', false), { name: 'r.txt', size: 4 });
  assert.equal(fs.readFileSync(path.join(root, 'r.txt'), 'utf8'), 'abcd');
  assert.deepEqual(fs.readdirSync(root), ['r.txt']);
});

test('yazma: sırasız parça, kötü tmpId ve boyut sınırı reddedilir', () => {
  assert.throws(() => writeChunk(root, TMP, 5, Buffer.from('x'))); // 0'dan başlamalı
  assert.throws(() => writeChunk(root, '../x', 0, Buffer.from('x')));
  assert.ok(MAX_BYTES > 0);
  assert.throws(() => writeChunk(root, TMP, MAX_BYTES + 1, Buffer.from('x')));
});

test('commit: aynı ad ezilmez (ad (2)), overwrite ezer, büyük/küçük harf aynı sayılır', () => {
  fs.writeFileSync(path.join(root, 'R.txt'), 'eski');
  writeChunk(root, TMP, 0, Buffer.from('yeni'));
  assert.equal(commitWrite(root, TMP, 'r.txt', false).name, 'r (2).txt');
  assert.equal(fs.readFileSync(path.join(root, 'R.txt'), 'utf8'), 'eski');
  writeChunk(root, 'd'.repeat(32), 0, Buffer.from('ezen'));
  commitWrite(root, 'd'.repeat(32), 'R.txt', true);
  assert.equal(fs.readFileSync(path.join(root, 'R.txt'), 'utf8'), 'ezen');
});

test('commit: hedef sembolik bağsa üzerine yazmaz', () => {
  fs.symlinkSync(path.join(outside, 'gizli.txt'), path.join(root, 'x.txt'));
  writeChunk(root, TMP, 0, Buffer.from('ZARAR'));
  const r = commitWrite(root, TMP, 'x.txt', true);
  assert.equal(fs.readFileSync(path.join(outside, 'gizli.txt'), 'utf8'), 'GIZLI');
  assert.notEqual(r.name, 'x.txt');
});

test('abortWrite geçici dosyayı siler; removeFile yalnızca düz dosyayı siler', () => {
  writeChunk(root, TMP, 0, Buffer.from('x'));
  abortWrite(root, TMP);
  assert.deepEqual(fs.readdirSync(root), []);
  fs.writeFileSync(path.join(root, 'a.txt'), '1');
  removeFile(root, 'a.txt');
  assert.deepEqual(fs.readdirSync(root), []);
  fs.symlinkSync(path.join(outside, 'gizli.txt'), path.join(root, 'b.txt'));
  assert.throws(() => removeFile(root, 'b.txt'));
  assert.ok(fs.existsSync(path.join(outside, 'gizli.txt')));
  assert.throws(() => removeFile(root, '../disarisi/gizli.txt'));
});

import { listSubdirs, makeDir, removeDir } from '../src/host-fs.js';

test('alt klasör: listeler, içine yazar/okur/siler, sembolik bağ ve yol atlatma reddedilir', () => {
  fs.mkdirSync(path.join(root, 'alt', 'ic'), { recursive: true });
  fs.writeFileSync(path.join(root, 'alt', 'a.txt'), 'abc');
  fs.symlinkSync(os.tmpdir(), path.join(root, 'baglanti-klasor'));
  assert.deepEqual(listSubdirs(root).map((d) => d.name).sort(), ['alt']);
  assert.deepEqual(listSubdirs(root, 'alt'), [{ name: 'ic' }]);
  assert.deepEqual(listDir(root, 'alt'), [{ name: 'a.txt', size: 3 }]);
  assert.equal(readChunk(root, 'a.txt', 0, 10, 'alt').data.toString(), 'abc');
  writeChunk(root, TMP, 0, Buffer.from('xy'));
  assert.deepEqual(commitWrite(root, TMP, 'b.txt', false, 'alt/ic'), { name: 'b.txt', size: 2 });
  assert.deepEqual(makeDir(root, 'alt', 'yeni'), { name: 'yeni' });
  assert.throws(() => makeDir(root, 'alt', 'YENI'));
  assert.throws(() => makeDir(root, 'alt', '..'));
  assert.throws(() => listDir(root, '../')); // yol atlatma reddedilir
  assert.throws(() => readChunk(root, 'gizli.txt', 0, 5, '../disarisi'));
  assert.throws(() => readChunk(root, 'x', 0, 5, 'baglanti-klasor'));
  removeDir(root, 'alt/ic');
  assert.equal(fs.existsSync(path.join(root, 'alt', 'ic')), false);
  assert.throws(() => removeDir(root, ''));
});

test('güvenlik: placeNew var olan dosyanın üzerine yazmaz, (n) ile yanına koyar', () => {
  fs.writeFileSync(path.join(root, 'z.txt'), 'eski');
  const tmp = path.join(root, '.ipchat-tmp-' + 'e'.repeat(32));
  fs.writeFileSync(tmp, 'yeni');
  assert.equal(placeNew(tmp, root, 'z.txt').name, 'z (2).txt');
  assert.equal(fs.readFileSync(path.join(root, 'z.txt'), 'utf8'), 'eski');
  assert.equal(fs.readFileSync(path.join(root, 'z (2).txt'), 'utf8'), 'yeni');
  assert.equal(fs.existsSync(tmp), false);
});

test('güvenlik: Windows\'ta çakışmaya yol açan adlar reddedilir', () => {
  for (const n of ['a.txt.', 'a.txt ', 'CON', 'nul.txt', 'com1', 'LPT9.log']) assert.equal(cleanName(n), null, n);
  assert.equal(cleanName('console.txt'), 'console.txt');
});

test('güvenlik: geçici yola konan sembolik bağ üzerinden dışarı yazılmaz; eski geçici dosya temizlenir', { skip: process.platform === 'win32' }, () => {
  const id = 'f'.repeat(32);
  const tmp = path.join(root, '.ipchat-tmp-' + id);
  const target = path.join(outside, 'hedef.txt');
  fs.writeFileSync(target, 'x');
  fs.symlinkSync(target, tmp);
  assert.throws(() => writeChunk(root, id, fs.lstatSync(tmp).size, Buffer.from('zz')));
  assert.equal(fs.readFileSync(target, 'utf8'), 'x');
  fs.rmSync(tmp);
  const old = path.join(root, '.ipchat-tmp-' + 'a'.repeat(32));
  fs.writeFileSync(old, 'y');
  fs.utimesSync(old, new Date(Date.now() - 7200e3), new Date(Date.now() - 7200e3));
  listDir(root);
  assert.equal(fs.existsSync(old), false);
});

// Güvenlik incelemesi D1: Windows'ta aygıt açan adlar ve yasak karakterler.
test('güvenlik: Windows aygıt adları (boşluklu, üst simgeli, CONIN$/CONOUT$) ve < > : " | ? * reddedilir', () => {
  for (const n of ['con .txt', 'CON  .txt', 'COM¹', 'LPT².txt', 'com³', 'CONIN$', 'conout$.txt', 'a<b>.txt', 'a?.txt', 'a*.txt', 'a|b', 'a"b', 'a\x01b', '.IPCHAT-TMP-' + 'a'.repeat(32)])
    assert.equal(cleanName(n), null, n);
  for (const ok of ['console.txt', 'conin.txt', 'com10.txt', 'Ödev (2).pdf']) assert.equal(cleanName(ok), ok);
});

// D2: temizlik yalnızca kökte, yalnızca ipchat'in kendi geçici ad desenine uyan eski dosyalarda.
test('güvenlik: listeleme sahibin .ipchat-tmp- ile başlayan kendi dosyalarına dokunmaz; yalnızca kökteki eski ipchat geçici dosyasını siler', () => {
  const old = (p) => fs.utimesSync(p, new Date(Date.now() - 7200e3), new Date(Date.now() - 7200e3));
  fs.mkdirSync(path.join(root, 'alt'));
  const own = [
    path.join(root, 'alt', '.ipchat-tmp-yedek-notlarim.txt'),
    path.join(root, 'alt', '.ipchat-tmp-' + 'a'.repeat(32)),
    path.join(root, '.ipchat-tmp-yedek.txt'),
    path.join(root, '.IPCHAT-TMP-' + 'b'.repeat(32)),
  ];
  for (const p of own) {
    fs.writeFileSync(p, 'benim');
    old(p);
  }
  const ours = path.join(root, '.ipchat-tmp-' + 'd'.repeat(32));
  fs.writeFileSync(ours, 'yarim');
  old(ours);
  assert.deepEqual(listDir(root), []);
  assert.deepEqual(listDir(root, 'alt'), []);
  for (const p of own) assert.equal(fs.existsSync(p), true, p);
  assert.equal(fs.existsSync(ours), false);
});
