import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTrayTemplate } from '../src/tray-menu.js';

const baseState = { running: false, urls: [], badge: 0, unread: 0, warning: false, networkServerKnown: false, connected: false, serverLabel: '' };

function make(stateOver = {}, over = {}) {
  const calls = [];
  const h = (name) => () => calls.push(name);
  const template = buildTrayTemplate({
    state: { ...baseState, ...stateOver },
    version: '9.9.9',
    platform: over.platform || 'win32',
    autoStart: over.autoStart ?? false,
    remindersOn: over.remindersOn ?? false,
    notificationsMuted: over.notificationsMuted ?? false,
    handlers: {
      setNotificationsMuted: (v) => calls.push(`muted:${v}`),
      showCalendar: h('showCalendar'),
      setRemindersOn: (v) => calls.push(`reminders:${v}`),
      showWindow: h('showWindow'),
      changeServer: h('changeServer'),
      uninstall: h('uninstall'),
      hostServer: h('hostServer'),
      stopHosting: h('stopHosting'),
      quit: h('quit'),
      copy: (url) => calls.push(`copy:${url}`),
      setAutoStart: (v) => calls.push(`autostart:${v}`),
    },
  });
  const settings = template.find((i) => i.label === 'Ayarlar');
  return { template, calls, settings };
}

const labels = (items) => items.filter((i) => i.label).map((i) => i.label);

test('üst düzeyde yalnızca durum, Aç, takvim satırları, Ayarlar ve Çık var', () => {
  const { template } = make();
  const top = labels(template);
  assert.equal(top[0], 'Bağlı değil');
  assert.equal(top[1], 'Ipchat v9.9.9 (bu bilgisayardaki uygulama)');
  assert.deepEqual(top.slice(2), ['Aç', 'Takvim ve hatırlatıcılar', 'Takvimi göster', 'Klasörler penceresi', 'Bildirimleri kapat', 'Paylaşılan klasörler (bu bilgisayar)', 'Ayarlar', 'Çık']);
});

test('sunucu, bağlantı ve kaldırma maddeleri üst düzeyde değil, Ayarlar alt menüsünde', () => {
  const { template, settings } = make();
  const top = labels(template);
  for (const gone of ['Bu bilgisayarı sunucu yap', 'Başka bir sunucuya bağlan…', 'Bilgisayar açılınca kendiliğinden başlat', "Ipchat'i kaldır…"]) {
    assert.ok(!top.includes(gone), `${gone} üst düzeyde kalmış`);
  }
  assert.ok(Array.isArray(settings.submenu));
  const inner = labels(settings.submenu);
  assert.deepEqual(inner, ['Bu bilgisayarı sunucu yap', 'Başka bir sunucuya bağlan…', 'Bilgisayar açılınca kendiliğinden başlat', "Ipchat'i kaldır…"]);
});

test('tıklamalar aynı işleyicilere gider', () => {
  const { template, calls, settings } = make();
  const find = (items, label) => items.find((i) => i.label === label);
  find(template, 'Aç').click();
  find(template, 'Çık').click();
  find(settings.submenu, 'Bu bilgisayarı sunucu yap').click();
  find(settings.submenu, 'Başka bir sunucuya bağlan…').click();
  find(settings.submenu, "Ipchat'i kaldır…").click();
  assert.deepEqual(calls, ['showWindow', 'quit', 'hostServer', 'changeServer', 'uninstall']);
});

test('sunucu modundayken durum, adresler ve kapatma Ayarlar içinde', () => {
  const { settings, calls } = make({ running: true, urls: ['https://10.0.0.5:3000'], warning: true });
  const inner = labels(settings.submenu);
  assert.deepEqual(inner.slice(0, 4), [
    'Sunucu: Çalışıyor',
    'Adres: https://10.0.0.5:3000',
    'Uyarı: güvenlik duvarı kurum ilkesiyle yönetiliyor',
    'Sunucu modunu kapat',
  ]);
  assert.ok(!inner.includes('Bu bilgisayarı sunucu yap'));
  assert.ok(!inner.includes('Başka bir sunucuya bağlan…'));
  settings.submenu.find((i) => i.label === 'Sunucu modunu kapat').click();
  settings.submenu.find((i) => i.label.startsWith('Adres:')).click();
  assert.deepEqual(calls, ['stopHosting', 'copy:https://10.0.0.5:3000']);
});

test('ağda sunucu varsa "sunucu yap" yerine pasif bilgi satırı çıkar', () => {
  const { settings } = make({ networkServerKnown: true });
  const item = settings.submenu.find((i) => i.label === 'Ağda zaten bir sunucu var');
  assert.ok(item);
  assert.equal(item.enabled, false);
  assert.equal(item.click, undefined);
  assert.ok(!labels(settings.submenu).includes('Bu bilgisayarı sunucu yap'));
});

test('otomatik başlatma kutusu işaretli gelir ve değişikliği bildirir', () => {
  const { settings, calls } = make({}, { autoStart: true });
  const box = settings.submenu.find((i) => i.type === 'checkbox');
  assert.equal(box.checked, true);
  box.click({ checked: false });
  assert.deepEqual(calls, ['autostart:false']);
});

test('kaldırma etiketi platforma göre', () => {
  assert.ok(make({}, { platform: 'win32' }).settings.submenu.some((i) => i.label === "Ipchat'i kaldır…"));
  assert.ok(make({}, { platform: 'darwin' }).settings.submenu.some((i) => i.label === "Ipchat'i tamamen kaldır…"));
});

test('Ayarlar alt menüsü tehlikeli maddeyi (kaldır) en sona koyar', () => {
  const { settings } = make();
  const last = settings.submenu[settings.submenu.length - 1];
  assert.equal(last.label, "Ipchat'i kaldır…");
});

test('"Bildirimleri kapat" kutusu ayara göre işaretli gelir ve değişikliği bildirir', () => {
  const off = make({}, { notificationsMuted: false });
  const boxOff = off.template.find((i) => i.label === 'Bildirimleri kapat');
  assert.equal(boxOff.type, 'checkbox');
  assert.equal(boxOff.checked, false);
  const on = make({}, { notificationsMuted: true });
  const boxOn = on.template.find((i) => i.label === 'Bildirimleri kapat');
  assert.equal(boxOn.checked, true);
  boxOn.click({ checked: false });
  assert.deepEqual(on.calls, ['muted:false']);
});

test('takvim kutusu kapalıyken işaretsiz, "Takvimi göster" pasif', () => {
  const { template } = make({}, { remindersOn: false });
  const box = template.find((i) => i.label === 'Takvim ve hatırlatıcılar');
  assert.equal(box.type, 'checkbox');
  assert.equal(box.checked, false);
  assert.equal(template.find((i) => i.label === 'Takvimi göster').enabled, false);
});

test('takvim açıkken kutu işaretli, "Takvimi göster" etkin ve işleyicilere gider', () => {
  const { template, calls } = make({}, { remindersOn: true });
  const box = template.find((i) => i.label === 'Takvim ve hatırlatıcılar');
  const show = template.find((i) => i.label === 'Takvimi göster');
  assert.equal(box.checked, true);
  assert.equal(show.enabled, true);
  box.click({ checked: false });
  show.click();
  assert.deepEqual(calls, ['reminders:false', 'showCalendar']);
});

test('Paylaşılan klasörler alt menüsü: paylaş, kaldır maddeleri ve yönetici notu', () => {
  const calls = [];
  const template = buildTrayTemplate({
    state: { running: false, urls: [], badge: 0, unread: 0, warning: false, networkServerKnown: false, connected: false, serverLabel: '' },
    version: '9.9.9',
    platform: 'win32',
    autoStart: false,
    sharedFolders: [{ key: 'k1', name: 'Taramalar' }],
    handlers: { shareFolder: () => calls.push('share'), unshareFolder: (k) => calls.push(k) },
  });
  const sub = template.find((i) => i.label === 'Paylaşılan klasörler (bu bilgisayar)').submenu;
  sub[0].click();
  sub.find((i) => i.label === 'Paylaşımı kaldır…: Taramalar').click();
  assert.deepEqual(calls, ['share', 'k1']);
  assert.ok(sub.some((i) => /yönetici belirler/.test(i.label ?? '')));
});

test('Klasörler penceresi kutusu: bağlı değilken pasif, bağlıyken durumu gösterir ve tıklamada işleyiciyi çağırır', () => {
  const calls = [];
  const build = (connected, foldersOn) =>
    buildTrayTemplate({
      state: { ...baseState, connected },
      version: '9.9.9',
      platform: 'win32',
      autoStart: false,
      foldersOn,
      handlers: { setFoldersOn: (v) => calls.push(v) },
    }).find((i) => i.label === 'Klasörler penceresi');
  assert.equal(build(false, false).enabled, false);
  const item = build(true, true);
  assert.equal(item.enabled, true);
  assert.equal(item.checked, true);
  item.click({ checked: false });
  assert.deepEqual(calls, [false]);
});
