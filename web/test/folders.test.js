import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  LEVEL_LABELS,
  canUpload,
  canDeleteFile,
  describeLog,
  whenText,
  accessRows,
  entriesFromRows,
  toggleLevel,
  parentPath,
  locationLabel,
  folderTooltip,
  masterState,
  setAll,
  formatGb,
  quotaText,
  parseQuotaGb,
} from '../src/lib/folders.js';

test('LEVEL_LABELS: üç seviye Türkçe etiketli', () => {
  assert.deepEqual(LEVEL_LABELS, { read: 'Okuma', write: 'Okuma ve yazma', full: 'Tam yetki' });
});

test('canUpload: yalnızca write ve full', () => {
  assert.equal(canUpload('read'), false);
  assert.equal(canUpload('write'), true);
  assert.equal(canUpload('full'), true);
  assert.equal(canUpload(null), false);
  assert.equal(canUpload(undefined), false);
});

test('canDeleteFile: read hayır; write yalnızca kendi dosyası; full hepsi; seviyesiz hayır', () => {
  const mine = { ownerId: 5 };
  const theirs = { ownerId: 6 };
  assert.equal(canDeleteFile('read', mine, 5), false);
  assert.equal(canDeleteFile('write', mine, 5), true);
  assert.equal(canDeleteFile('write', theirs, 5), false);
  assert.equal(canDeleteFile('full', theirs, 5), true);
  assert.equal(canDeleteFile(null, mine, 5), false);
  assert.equal(canDeleteFile('write', null, 5), false);
  assert.equal(canDeleteFile('write', { ownerId: null }, null), false);
});

test('describeLog: başarılı işlemler Türkçe cümle', () => {
  const base = { username: 'Ali', folderName: 'Taramalar', fileName: 'rapor.pdf', result: 'basarili' };
  assert.equal(describeLog({ ...base, action: 'birakma' }), 'Ali, "Taramalar" klasörüne rapor.pdf dosyasını bıraktı');
  assert.equal(describeLog({ ...base, action: 'indirme' }), 'Ali, "Taramalar" klasöründen rapor.pdf dosyasını indirdi');
  assert.equal(describeLog({ ...base, action: 'silme' }), 'Ali, "Taramalar" klasöründen rapor.pdf dosyasını sildi');
  assert.equal(describeLog({ ...base, action: 'uzerine-yazma' }), 'Ali, "Taramalar" klasöründeki rapor.pdf dosyasının üzerine yazdı');
  assert.equal(describeLog({ ...base, action: 'listeleme', fileName: null }), 'Ali, "Taramalar" klasörünün dosya listesine baktı');
});

test('describeLog: reddedilen ve başarısız denemelerde neden yazılır', () => {
  const e = { username: 'Ali', folderName: 'Taramalar', fileName: 'x.pdf', action: 'silme', result: 'reddedildi', reason: 'Yetkin yok' };
  assert.equal(describeLog(e), 'Ali, "Taramalar" / x.pdf: silme reddedildi: Yetkin yok');
  assert.equal(describeLog({ ...e, result: 'basarisiz', reason: '' }), 'Ali, "Taramalar" / x.pdf: silme başarısız');
  assert.equal(describeLog({ username: 'Ali', folderName: 'T', action: 'listeleme', result: 'reddedildi' }), 'Ali, "T": listeleme reddedildi');
});

test('describeLog: bozuk girdide boş ya da güvenli metin', () => {
  assert.equal(describeLog(null), '');
  assert.equal(describeLog(undefined), '');
  assert.match(describeLog({ action: 'birakma', result: 'basarili' }), /^Bir kullanıcı, /);
});

test('whenText: SQLite UTC dizesi ve ISO okunur, bozuk girdi boş', () => {
  assert.notEqual(whenText('2026-12-09 10:20:00'), '');
  assert.notEqual(whenText('2026-12-09T10:20:00Z'), '');
  assert.equal(whenText(null), '');
  assert.equal(whenText('çöp'), '');
});

const USERS = [
  { id: 3, username: 'zeynep', displayName: 'Zeynep', status: 'active' },
  { id: 2, username: 'ali', displayName: 'Ali', status: 'active' },
  { id: 4, username: 'bekleyen', status: 'pending' },
  { id: 5, username: 'kapali', status: 'disabled' },
];

test('accessRows: yalnız kişiler ada göre; eski Herkes kaydı kişilere açıkça yazılır, kendi satırı önceliklidir', () => {
  const rows = accessRows([{ userId: 0, level: 'read' }, { userId: 3, level: 'write' }], USERS);
  assert.deepEqual(rows, [
    { userId: 2, label: 'Ali', level: 'read' },
    { userId: 3, label: 'Zeynep', level: 'write' },
  ]);
});

test('accessRows: erişimi olan kapalı hesap görünür kalır, bozuk girdi çökertmez', () => {
  const rows = accessRows([{ userId: 5, level: 'read' }], USERS);
  assert.ok(rows.some((r) => r.userId === 5 && r.level === 'read'));
  assert.deepEqual(accessRows(null, null), []);
});

test('entriesFromRows: seviyesizler çıkar, Herkes (0) hiç yazılmaz', () => {
  const rows = accessRows([{ userId: 0, level: 'read' }, { userId: 3, level: 'full' }], USERS);
  assert.deepEqual(entriesFromRows(rows), [{ userId: 2, level: 'read' }, { userId: 3, level: 'full' }]);
  assert.deepEqual(entriesFromRows([{ userId: 0, level: 'full' }]), []);
  assert.deepEqual(entriesFromRows(null), []);
});

test('kutucuklar: üstü işaretlemek alttakileri, altı kaldırmak üsttekileri getirir/götürür', () => {
  assert.equal(toggleLevel(null, 'full', true), 'full');
  assert.equal(toggleLevel('read', 'write', true), 'write');
  assert.equal(toggleLevel('full', 'read', false), null);
  assert.equal(toggleLevel('full', 'full', false), 'write');
  assert.equal(toggleLevel('write', 'full', false), 'write');
  assert.equal(toggleLevel('read', 'read', true), 'read');
});

test('Herkes ana kutusu: hepsi/bazısı/hiçbiri; toplu seçim kişilerin seviyesini ayarlar', () => {
  const rows = [{ userId: 2, level: 'read' }, { userId: 3, level: null }];
  assert.equal(masterState(rows, 'read'), 'some');
  assert.equal(masterState(setAll(rows, 'read', true), 'read'), 'all');
  assert.equal(masterState(setAll(rows, 'read', false), 'read'), 'none');
  assert.equal(masterState([], 'read'), 'none');
  assert.deepEqual(setAll(rows, 'write', true).map((r) => r.level), ['write', 'write']);
});

test('ChatApp: Klasörler görünümü Hesaplar ile aynı anda açılmaz ve sohbet bırakmasını almaz', () => {
  const src = readFileSync(new URL('../src/pages/ChatApp.jsx', import.meta.url), 'utf8');
  assert.match(src, /setShowAdmin\(!showAdmin\);\s*setShowFolders\(false\)/);
  assert.match(src, /setShowFolders\(!showFolders\);\s*setShowAdmin\(false\)/);
  assert.match(src, /showAdmin: showAdminRef\.current \|\| showFoldersRef\.current/);
});

import { hostLabel } from '../src/lib/folders.js';

test('hostLabel: sunucu klasöründe boş, PC klasöründe sahip ve çevrimdışı durumu', () => {
  assert.equal(hostLabel({ id: 1, name: 'a' }), '');
  assert.equal(hostLabel(null), '');
  assert.equal(hostLabel({ host: { name: 'Ayşe', online: true } }), 'PC: Ayşe');
  assert.equal(hostLabel({ host: { name: 'Ayşe', online: false } }), 'PC: Ayşe · çevrimdışı');
});

import { sortFiles, fileTypeLabel } from '../src/lib/folders.js';
import test2 from 'node:test';
import assert2 from 'node:assert/strict';
test2('sortFiles: ada göre Türkçe sıralar, ters çevirir', () => {
  const f = [{ name: 'b.pdf', size: 1 }, { name: 'Ç.txt', size: 5 }, { name: 'a.png', size: 3 }];
  assert2.deepEqual(sortFiles(f, 'name').map((x) => x.name), ['a.png', 'b.pdf', 'Ç.txt']);
  assert2.deepEqual(sortFiles(f, 'size', 'desc').map((x) => x.size), [5, 3, 1]);
});
test2('fileTypeLabel: tür adı döner', () => {
  assert2.equal(typeof fileTypeLabel('a.pdf'), 'string');
  assert2.ok(fileTypeLabel('a.pdf').length > 0);
});

import { crumbs } from '../src/lib/folders.js';
test2('crumbs: yolu gezinti parçalarına böler', () => {
  assert.deepEqual(crumbs(''), []);
  assert.deepEqual(crumbs('a/b'), [{ name: 'a', path: 'a' }, { name: 'b', path: 'a/b' }]);
});

test('isFoldersView: yalnızca ?view=folders', async () => {
  const { isFoldersView } = await import('../src/lib/folders.js');
  assert.equal(isFoldersView('?view=folders'), true);
  assert.equal(isFoldersView('?a=1&view=folders'), true);
  for (const s of ['', '?view=chat', '?view=folders2', null, undefined, 5]) assert.equal(isFoldersView(s), false);
});

test('parentPath: alt klasörden bir üste, kökte boş', () => {
  assert.equal(parentPath('a/b/c'), 'a/b');
  assert.equal(parentPath('a'), '');
  assert.equal(parentPath(''), '');
});

test('locationLabel ve folderTooltip: sunucu klasöründe "sunucu", PC klasöründe kullanıcı adı', () => {
  assert.equal(locationLabel({}), 'Konumu: sunucu');
  assert.equal(locationLabel({ host: { name: 'Ayşe', online: true } }), 'Konumu: Ayşe');
  assert.equal(folderTooltip({ name: 'Taramalar', host: { name: 'Ayşe' } }), 'Taramalar\nKonumu: Ayşe');
});

const GB = 1073741824;
test('formatGb: Türkçe ondalık, en çok iki basamak', () => {
  assert.equal(formatGb(GB), '1');
  assert.equal(formatGb(2.5 * GB), '2,5');
  assert.equal(formatGb(0.1 * GB), '0,1');
  assert.equal(formatGb(0.125 * GB), '0,13');
  assert.equal(formatGb(0), '0');
});

test('quotaText: "X / Y GB"; kota bilgisi yoksa (eski sunucu) boş', () => {
  assert.equal(quotaText({ usedBytes: 0.25 * GB, quotaBytes: GB }), '0,25 / 1 GB');
  assert.equal(quotaText({ usedBytes: 0, quotaBytes: 10 * GB }), '0 / 10 GB');
  assert.equal(quotaText({ fileCount: 3 }), '');
  assert.equal(quotaText(null), '');
});

test('parseQuotaGb: virgül ya da nokta; 0,1–1000 dışı ve sayı olmayan null', () => {
  assert.equal(parseQuotaGb('2,5'), 2.5);
  assert.equal(parseQuotaGb(' 0.1 '), 0.1);
  assert.equal(parseQuotaGb('1000'), 1000);
  for (const bad of ['', '0', '0,05', '1000,5', 'abc', '1,2,3', '-1', '1e3x', null]) assert.equal(parseQuotaGb(bad), null, String(bad));
});
