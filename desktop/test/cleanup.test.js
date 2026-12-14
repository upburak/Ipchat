import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { uninstallConfirm, purgeArgs, hasServerData, leftoverServerDataNotice, removalRule } from '../src/cleanup.js';

// Gerçek kabukta çalıştırılan temizlik: metin testleri yanlış betiği de geçirebilir.
function makeFixture() {
  const root = mkdtempSync(join(tmpdir(), 'ipchat-purge-'));
  const dir = join(root, 'ipchat desktop');
  mkdirSync(join(dir, 'server-data', 'db'), { recursive: true });
  writeFileSync(join(dir, 'server-data', 'db', 'users.db'), 'kullanicilar');
  writeFileSync(join(dir, '.hidden'), 'gizli');
  writeFileSync(join(dir, 'a b'), 'bosluklu');
  writeFileSync(join(dir, '-dash'), 'tire');
  writeFileSync(join(dir, 'new\nline'), 'satir');
  return { root, dir };
}

// Eski Mac INSTALL_NOTICE testleri ilk açılış ekranının kaldırma kuralına taşındı.
test('kaldirma kurali iz birakmamayi ve otomatik baslatmanin silinecegini her platformda soyler', () => {
  for (const platform of ['darwin', 'win32']) {
    const t = removalRule(platform);
    assert.match(t, /iz bırakmaz/, platform);
    assert.match(t, /otomatik başlatma/, platform);
  }
});

test('istemcide onay metni her seyin silinecegini ve geri alinamayacagini soyler', () => {
  const c = uninstallConfirm(false, '/x/server-data');
  assert.match(`${c.message} ${c.detail}`, /geri alınamaz/);
  assert.doesNotMatch(`${c.message} ${c.detail}`, /silinmedi|korun/);
});

test('sunucuda onay metni verinin korunacagini ve yolunu soyler', () => {
  const c = uninstallConfirm(true, '/Users/a/Library/Application Support/ipchat-desktop/server-data');
  const t = `${c.message} ${c.detail}`;
  assert.match(t, /silinmez|silinmedi|korun/);
  assert.ok(t.includes('/Users/a/Library/Application Support/ipchat-desktop/server-data'));
});

test('onay penceresinin varsayilani ve iptali her zaman Vazgec', () => {
  for (const has of [true, false]) {
    const c = uninstallConfirm(has, '/x');
    assert.deepEqual(c.buttons, ['Kaldır', 'Vazgeç']);
    assert.equal(c.defaultId, 1);
    assert.equal(c.cancelId, 1);
  }
});

test('istemcide silme komutu klasorun tamamini siler', () => {
  const a = purgeArgs('/Users/a/Library/Application Support/ipchat-desktop', false);
  assert.equal(a[0], '-c');
  assert.equal(a[a.length - 1], '/Users/a/Library/Application Support/ipchat-desktop');
  assert.doesNotMatch(a[1], /server-data/);
});

test('sunucuda silme komutu server-data disindakileri siler', () => {
  const a = purgeArgs('/x/ipchat-desktop', true);
  assert.match(a[1], /server-data/);
  assert.equal(a[a.length - 1], '/x/ipchat-desktop');
});

test('silme komutu yolu metne gommez, degisken olarak gecirir', () => {
  const dir = '/Users/a/Library/Application Support/ipchat-desktop';
  for (const keep of [true, false]) {
    const a = purgeArgs(dir, keep);
    assert.ok(!a[1].includes(dir), 'yol kabuk metnine gomulmemeli');
    assert.ok(a[1].includes('"$1"'), 'yol $1 olarak kullanilmali');
  }
});

// Kural: yalnizca server-data'nin olmadigindan eminsek istemci; emin olamazsak sunucu say, koru.
// (NSIS belgelerine gore IfFileExists "dizin\\*.*" bos dizinde de eslesir; gercek Windows'ta denenmedi.)
test('server-data yoksa (ENOENT) istemci sayilir', () => {
  assert.equal(hasServerData(null, 'ENOENT'), false);
});

test('bos server-data da sunucu sayilir, Windows ile ayni', () => {
  assert.equal(hasServerData([]), true);
  assert.equal(hasServerData(['ipchat.db']), true);
});

test('okuma hatasinda emin olunamaz: ENOENT disindaki her hata sunucu sayilir', () => {
  for (const code of ['EACCES', 'EIO', 'ENOTDIR', 'EMFILE', 'EPERM', undefined]) {
    assert.equal(hasServerData(null, code), true, String(code));
  }
});

test('onay metni sunucuda programin da silinecegini soyler', () => {
  const c = uninstallConfirm(true, '/x/server-data');
  assert.match(c.detail, /Çöp Kutusu'na taşınır, ayarlar ve otomatik başlatma silinir/);
  assert.ok(c.detail.indexOf('Çöp Kutusu') < c.detail.indexOf('korunacak'));
});

test('istemci onayi gelecek zamanda yazilir', () => {
  assert.match(uninstallConfirm(false, '/x').message, /silinecek/);
});

test('Mac kaldirma kurali: guvenlik duvari ve kayit defteri yok, tepsideki kaldirma secenegi var', () => {
  const t = removalRule('darwin');
  assert.doesNotMatch(t, /güvenlik duvarı|kayıt defteri/);
  assert.match(t, /Ipchat'i tamamen kaldır/);
});

test('onceki kaldirmadan kalan gecici klasor yoksa uyari yok', () => {
  assert.equal(leftoverServerDataNotice('/a/Roaming/ipchat-desktop', false), null);
});

test('gecici klasor varsa uyari yolu ve geri alma adimini soyler', () => {
  const ud = join('/a', 'Roaming', 'ipchat-desktop');
  const n = leftoverServerDataNotice(ud, true);
  const tmp = join(dirname(ud), 'ipchat-server-data-tmp');
  assert.equal(n.tmpPath, tmp);
  const t = `${n.message} ${n.detail}`;
  assert.ok(t.includes(tmp));
  assert.ok(t.includes(join(ud, 'server-data')));
  assert.match(t, /hesaplar ve mesaj/);
  assert.match(t, /silme/);
});

test('sunucu temizligi gercek kabukta yalniz server-data\'yi birakir', () => {
  const { root, dir } = makeFixture();
  try {
    execFileSync('/bin/sh', purgeArgs(dir, true, 0));
    assert.deepEqual(readdirSync(dir), ['server-data']);
    assert.equal(readFileSync(join(dir, 'server-data', 'db', 'users.db'), 'utf8'), 'kullanicilar');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('istemci temizligi gercek kabukta tum klasoru siler', () => {
  const { root, dir } = makeFixture();
  try {
    execFileSync('/bin/sh', purgeArgs(dir, false, 0));
    assert.equal(existsSync(dir), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('removalRule for darwin mentions the tray menu and the Trash but not the firewall', () => {
  const text = removalRule('darwin');
  assert.match(text, /tepsi/);
  assert.match(text, /Çöp Kutusu/);
  assert.doesNotMatch(text, /güvenlik duvarı/);
});

test('removalRule for win32 mentions the firewall rules but not the tray menu or Trash', () => {
  const text = removalRule('win32');
  assert.match(text, /güvenlik duvarı kuralları/);
  assert.doesNotMatch(text, /Çöp Kutusu/);
  assert.doesNotMatch(text, /tepsi/);
});

test('removalRule says the server data is kept on every platform', () => {
  for (const platform of ['darwin', 'win32']) {
    const text = removalRule(platform);
    assert.match(text, /hesapları ve mesaj geçmişi silinmez; korunur/, platform);
  }
});

test('removalRule falls back to the Windows text for unknown platforms', () => {
  assert.equal(removalRule('freebsd'), removalRule('win32'));
  assert.equal(removalRule(undefined), removalRule('win32'));
});

test('hatırlatıcıların kaldırmada silineceği her kaldırma metninde söylenir', () => {
  for (const platform of ['darwin', 'win32']) {
    assert.match(removalRule(platform), /hatırlatıcılar da silinir.*CSV/, platform);
  }
  assert.match(uninstallConfirm(false, '/x').detail, /hatırlatıcılar da silinir.*CSV/);
  assert.match(uninstallConfirm(true, '/x/server-data').detail, /hatırlatıcılar da silinir.*CSV/);
});
