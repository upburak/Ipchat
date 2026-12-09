import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mutedFromConfig, withMuted } from '../src/notifications.js';
import { tooltipLines } from '../src/tray-state.js';

const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');

test('mutedFromConfig: varsayilan false, bozuk deger false, yalnizca true boolean true', () => {
  assert.equal(mutedFromConfig(undefined), false);
  assert.equal(mutedFromConfig({}), false);
  assert.equal(mutedFromConfig({ notificationsMuted: 'true' }), false);
  assert.equal(mutedFromConfig({ notificationsMuted: 1 }), false);
  assert.equal(mutedFromConfig({ notificationsMuted: null }), false);
  assert.equal(mutedFromConfig({ notificationsMuted: false }), false);
  assert.equal(mutedFromConfig({ notificationsMuted: true }), true);
});

test('withMuted: boolean olmayan reddedilir, ayarlar korunur, girdi degismez', () => {
  assert.equal(withMuted({}, 'evet'), null);
  assert.equal(withMuted({}, 1), null);
  assert.equal(withMuted({}, undefined), null);
  const input = { theme: 'acik', calendar: { on: true } };
  const out = withMuted(input, true);
  assert.deepEqual(out, { theme: 'acik', calendar: { on: true }, notificationsMuted: true });
  assert.deepEqual(input, { theme: 'acik', calendar: { on: true } });
  assert.deepEqual(withMuted(undefined, false), { notificationsMuted: false });
});

test('tepsi ipucu: kapaliyken "bildirimler kapali"', () => {
  const state = { badge: 0, unread: 0, running: false, urls: [], warning: false };
  assert.ok(!tooltipLines(state, false).some((l) => /kapalı/.test(l)));
  assert.ok(tooltipLines(state, true).includes('Bildirimler kapalı'));
});

test('main.js: IPC kanallari yalnizca bagli sunucu sayfasindan, gecersiz deger reddedilir, kayit hatasi hata doner', () => {
  const main = read('../src/main.js');
  for (const channel of ['notifications:getMuted', 'notifications:setMuted']) {
    const at = main.indexOf(`ipcMain.handle('${channel}'`);
    assert.ok(at !== -1, `${channel} isleyicisi yok`);
    assert.match(main.slice(at, at + 300), /isThemeSender\(event\.senderFrame\?\.url,\s*serverUrl,\s*\[\]\)/);
  }
  assert.match(main.slice(main.indexOf("ipcMain.handle('notifications:setMuted'")).slice(0, 300), /setNotificationsMuted\(value\)/);
  const at = main.indexOf('function setNotificationsMuted');
  assert.ok(at !== -1);
  const body = main.slice(at, at + 500);
  assert.match(body, /withMuted\(/);
  assert.match(body, /saveConfig\(/);
  assert.match(body, /catch/);
});

test('main.js: app:notify kapaliyken bildirim gostermez; rozet ve sayac islevleri kapidan etkilenmez', () => {
  const main = read('../src/main.js');
  const at = main.indexOf("ipcMain.handle('app:notify'");
  const end = main.indexOf("ipcMain.handle('app:badge'");
  const body = main.slice(at, end);
  const gate = body.search(/mutedFromConfig\(loadConfig\(configDir\(\)\)\)/);
  assert.ok(gate !== -1, 'kapali denetimi yok');
  assert.ok(gate < body.indexOf('new Notification'), 'kapi Notification olusturmadan once olmali');
  assert.match(main.slice(end, end + 300), /setBadge\(validCount\(count\)\)/);
});

test('main.js: tepsi ayni ayari config.json uzerinden okur/yazar', () => {
  const main = read('../src/main.js');
  assert.match(main, /isNotificationsMuted:\s*\(\)\s*=>\s*mutedFromConfig\(loadConfig\(configDir\(\)\)\)/);
  assert.match(main, /setNotificationsMuted:\s*\(value\)\s*=>/);
});

test('preload: kopru adlari', () => {
  const preload = read('../src/preload.cjs');
  assert.match(preload, /getNotificationsMuted:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('notifications:getMuted'\)/);
  assert.match(preload, /setNotificationsMuted:\s*\(value\)\s*=>\s*ipcRenderer\.invoke\('notifications:setMuted',\s*value\)/);
});
