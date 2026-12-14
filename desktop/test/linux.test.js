import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeAction, isQuitShortcut } from '../src/window-options.js';
import { buildTrayTemplate } from '../src/tray-menu.js';
import { removalRule } from '../src/cleanup.js';
import { uninstallBlockedReason } from '../src/uninstall.js';

test('pencere kapatılınca: Windows/Mac ve XFCE tepsiye gizler, diğer Linux masaüstleri küçültür', () => {
  assert.equal(closeAction('win32', undefined), 'hide');
  assert.equal(closeAction('darwin', 'GNOME'), 'hide');
  assert.equal(closeAction('linux', 'XFCE'), 'hide');
  assert.equal(closeAction('linux', 'xfce'), 'hide');
  assert.equal(closeAction('linux', 'X-Pardus:XFCE'), 'hide');
  assert.equal(closeAction('linux', 'GNOME'), 'minimize');
  assert.equal(closeAction('linux', 'ubuntu:GNOME'), 'minimize');
  assert.equal(closeAction('linux', ''), 'minimize');
  assert.equal(closeAction('linux', undefined), 'minimize');
});

test('Ctrl+Q yalnızca Linux\'ta çıkış kısayoludur', () => {
  const ctrlQ = { type: 'keyDown', control: true, key: 'q' };
  assert.equal(isQuitShortcut('linux', ctrlQ), true);
  assert.equal(isQuitShortcut('linux', { ...ctrlQ, key: 'Q' }), true);
  assert.equal(isQuitShortcut('linux', { ...ctrlQ, type: 'keyUp' }), false);
  assert.equal(isQuitShortcut('linux', { ...ctrlQ, control: false }), false);
  assert.equal(isQuitShortcut('linux', { ...ctrlQ, alt: true }), false);
  assert.equal(isQuitShortcut('win32', ctrlQ), false);
  assert.equal(isQuitShortcut('darwin', ctrlQ), false);
});

function settingsFor(platform) {
  const noop = () => {};
  const t = buildTrayTemplate({
    state: { running: false, urls: [], networkServerKnown: false, connected: false },
    version: '1',
    platform,
    autoStart: false,
    handlers: new Proxy({}, { get: () => noop }),
  });
  return t.find((i) => i.label === 'Ayarlar').submenu.map((i) => i.label);
}

test('Linux tepsisinde otomatik başlatma ve kaldırma maddeleri yok; Windows/Mac aynen kalır', () => {
  const linux = settingsFor('linux');
  assert.ok(!linux.some((l) => /kendiliğinden başlat/.test(l ?? '')));
  assert.ok(!linux.some((l) => /kaldır/.test(l ?? '')));
  for (const p of ['win32', 'darwin']) {
    const s = settingsFor(p);
    assert.ok(s.some((l) => /kendiliğinden başlat/.test(l ?? '')), p);
    assert.ok(s.some((l) => /kaldır…/.test(l ?? '')), p);
  }
});

test('Linux kaldırma kuralı apt remove ve kalan veri klasörünü söyler', () => {
  const t = removalRule('linux');
  assert.match(t, /apt remove ipchat/);
  assert.match(t, /~\/\.config\/ipchat-desktop/);
  assert.doesNotMatch(t, /iz bırakmaz/);
  assert.match(t, /hesapları ve mesaj geçmişi silinmez; korunur/);
});

test('Linux\'ta uygulama içinden kaldırma engellidir', () => {
  assert.match(uninstallBlockedReason({ platform: 'linux', isPackaged: true, bundle: null }), /apt remove ipchat/);
});
