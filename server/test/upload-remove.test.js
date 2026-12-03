// Silme geri alınamaz: yalnızca uploads/ altındaki, biçimi doğru, düz dosyalar silinir.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-upload-remove-'));
const uploadsDir = path.join(tmp, 'uploads');
process.env.IPCHAT_UPLOADS_DIR = uploadsDir;
const { removeUploadFile, uploadFilePath } = await import('../src/uploads.js');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const NAME = 'a'.repeat(32);
const url = (n = NAME, ext = '.pdf') => `/uploads/${n}${ext}`;

test('düz dosya silinir; ikinci kez "missing"', () => {
  fs.writeFileSync(path.join(uploadsDir, `${NAME}.pdf`), 'x');
  assert.equal(removeUploadFile(url()), 'removed');
  assert.equal(fs.existsSync(path.join(uploadsDir, `${NAME}.pdf`)), false);
  assert.equal(removeUploadFile(url()), 'missing');
});

test('biçime uymayan adresler hiçbir şeye dokunmaz ("unsafe")', () => {
  const outside = path.join(tmp, 'disarida.txt');
  fs.writeFileSync(outside, 'gizli');
  const bad = [
    '/uploads/../disarida.txt',
    '/uploads/..%2Fdisarida.txt',
    `/uploads/${NAME}.pdf/../../disarida.txt`,
    '/uploads/avatars/' + 'b'.repeat(32) + '.png',
    '/uploads/' + 'g'.repeat(32) + '.pdf',
    `/uploads/${'a'.repeat(31)}.pdf`,
    `/uploads/${NAME}.toolongextension`,
    `https://evil.example/uploads/${NAME}.pdf`,
    `//host/uploads/${NAME}`,
    '/uploads/avatars',
    '', null, undefined, 42, {}, [],
  ];
  for (const b of bad) assert.equal(removeUploadFile(b), 'unsafe', String(b));
  assert.equal(fs.readFileSync(outside, 'utf8'), 'gizli');
  assert.equal(uploadFilePath('/uploads/../disarida.txt'), null);
});

test('avatars klasöründeki dosya ve avatars klasörünün kendisi silinmez', () => {
  fs.mkdirSync(path.join(uploadsDir, 'avatars'), { recursive: true });
  const av = path.join(uploadsDir, 'avatars', 'b'.repeat(32) + '.png');
  fs.writeFileSync(av, 'png');
  assert.equal(removeUploadFile('/uploads/avatars/' + 'b'.repeat(32) + '.png'), 'unsafe');
  assert.equal(removeUploadFile('/uploads/avatars'), 'unsafe');
  assert.ok(fs.existsSync(av));
});

test('sembolik bağ silinmez, hedefi de silinmez', () => {
  const target = path.join(tmp, 'hedef.txt');
  fs.writeFileSync(target, 'hedef');
  const link = path.join(uploadsDir, `${'c'.repeat(32)}.txt`);
  fs.symlinkSync(target, link);
  assert.equal(removeUploadFile(url('c'.repeat(32), '.txt')), 'unsafe');
  assert.ok(fs.lstatSync(link).isSymbolicLink());
  assert.equal(fs.readFileSync(target, 'utf8'), 'hedef');
});

test('klasör (biçime uysa bile) silinmez', () => {
  const dir = path.join(uploadsDir, 'd'.repeat(32));
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'ic.txt'), 'ic');
  assert.equal(removeUploadFile(`/uploads/${'d'.repeat(32)}`), 'unsafe');
  assert.ok(fs.existsSync(path.join(dir, 'ic.txt')));
});

test('uzantısız ad da silinebilir', () => {
  fs.writeFileSync(path.join(uploadsDir, 'e'.repeat(32)), 'x');
  assert.equal(removeUploadFile(`/uploads/${'e'.repeat(32)}`), 'removed');
});
