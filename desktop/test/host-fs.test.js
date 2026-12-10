import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { listDir, readChunk, writeChunk, commitWrite, abortWrite, removeFile, cleanName, MAX_BYTES } from '../src/host-fs.js';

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
  assert.deepEqual(listDir(link), []);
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

import { countDirs as countDirs2 } from '../src/host-fs.js';
import fs2 from 'node:fs';
import os2 from 'node:os';
import path2 from 'node:path';
import test3 from 'node:test';
import assert3 from 'node:assert/strict';
test3('countDirs: kökteki alt klasörleri sayar', () => {
  const d = fs2.mkdtempSync(path2.join(os2.tmpdir(), 'cd-'));
  fs2.mkdirSync(path2.join(d, 'x'));
  fs2.writeFileSync(path2.join(d, 'a.txt'), 'a');
  assert3.equal(countDirs2(d), 1);
});
