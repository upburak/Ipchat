import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  DESIGN_CHOICES,
  DEFAULT_DESIGN,
  DESIGN_STORAGE_KEY,
  normalizeDesign,
  isDesignChoice,
  readStoredDesign,
  storeDesign,
  decideInitialDesign,
  applyDesign,
  designFromShortcut,
  isEditableTarget,
  filterRoster,
  normalizeRosterFilter,
  unreadBadgeText,
  mainView,
  recentAttachments,
  serverLabel,
  chooseDesign,
  getDesign,
  subscribeDesign,
  initDesign,
} from '../src/lib/design.js';

const memoryStorage = (initial = {}) => {
  const data = { ...initial };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); } };
};
const throwingStorage = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };

test('uc tasarim var, varsayilan Derin Turkuaz', () => {
  assert.deepEqual(DESIGN_CHOICES, ['turkuaz', 'ferah', 'kompakt']);
  assert.equal(DEFAULT_DESIGN, 'turkuaz');
  assert.equal(DESIGN_STORAGE_KEY, 'ipchat-design');
});

test('normalizeDesign: gecersiz/bozuk deger varsayilana duser', () => {
  for (const c of DESIGN_CHOICES) assert.equal(normalizeDesign(c), c);
  for (const bad of [null, undefined, '', 'mor', 'constructor', '__proto__', 42, {}, ['ferah']]) {
    assert.equal(normalizeDesign(bad), 'turkuaz', String(bad));
    assert.equal(isDesignChoice(bad), false);
  }
});

test('readStoredDesign/storeDesign: try/catch ile korunur, engelli depolamada atmaz', () => {
  const s = memoryStorage();
  assert.equal(readStoredDesign(s), 'turkuaz');
  assert.equal(storeDesign('kompakt', s), true);
  assert.equal(s.data['ipchat-design'], 'kompakt');
  assert.equal(readStoredDesign(s), 'kompakt');
  assert.equal(storeDesign('bozuk', s), false);
  assert.equal(readStoredDesign(memoryStorage({ 'ipchat-design': 'yanlis' })), 'turkuaz');
  assert.equal(readStoredDesign(throwingStorage), 'turkuaz');
  assert.equal(storeDesign('ferah', throwingStorage), false);
  assert.equal(readStoredDesign(null), 'turkuaz');
  assert.equal(storeDesign('ferah', null), false);
});

test('decideInitialDesign: masaustu esz. degeri > yerel kayit > varsayilan', () => {
  assert.equal(decideInitialDesign({ sync: { design: 'ferah' }, stored: 'kompakt' }), 'ferah');
  assert.equal(decideInitialDesign({ sync: { design: 'bozuk' }, stored: 'kompakt' }), 'kompakt');
  assert.equal(decideInitialDesign({ sync: null, stored: 'kompakt' }), 'kompakt');
  assert.equal(decideInitialDesign({ sync: { theme: 'acik' }, stored: null }), 'turkuaz');
  assert.equal(decideInitialDesign(), 'turkuaz');
});

test('applyDesign: <html data-design> yazar, kok yoksa atmaz', () => {
  const root = { dataset: {} };
  assert.equal(applyDesign('kompakt', root), 'kompakt');
  assert.equal(root.dataset.design, 'kompakt');
  assert.equal(applyDesign('???', root), 'turkuaz');
  assert.equal(root.dataset.design, 'turkuaz');
  assert.equal(applyDesign('ferah', null), 'ferah');
});

test('index.html erken betigi design.js ile ayni karari verir', () => {
  const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');
  const m = /<script id="design-boot">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(m, 'index.html icinde design-boot betigi yok');
  // Tema betigi ilk <script> olarak kalir (theme.test.js onu okur)
  assert.ok(html.indexOf('<script>') < html.indexOf('<script id="design-boot">'));
  const run = ({ stored, sync, throws }) => {
    const root = { dataset: {} };
    const document = { documentElement: root };
    const localStorage = { getItem: (k) => { if (throws) throw new Error('blocked'); return k === 'ipchat-design' ? stored : null; } };
    const window = { localStorage, ipchat: sync === undefined ? undefined : { themeSync: sync } };
    new Function('window', 'document', m[1])(window, document);
    return root.dataset.design;
  };
  const cases = [
    { stored: null },
    { stored: 'ferah' },
    { stored: 'kompakt' },
    { stored: 'mor' },
    { stored: 'constructor' },
    { stored: 'ferah', throws: true },
    { stored: 'ferah', sync: { theme: 'koyu', design: 'kompakt' } },
    { stored: 'ferah', sync: { theme: 'koyu', design: 'yanlis' } },
    { stored: null, sync: null },
  ];
  for (const c of cases) {
    const expected = decideInitialDesign({ sync: c.sync, stored: c.throws ? null : c.stored });
    assert.equal(run(c), expected, JSON.stringify(c));
  }
});

test('designFromShortcut: Alt+Shift+1/2/3; yazi alaninda, Ctrl/Cmd ile ya da tekrar ederken calismaz', () => {
  const ev = (over) => ({ altKey: true, shiftKey: true, ctrlKey: false, metaKey: false, code: 'Digit1', target: { tagName: 'DIV' }, ...over });
  assert.equal(designFromShortcut(ev()), 'turkuaz');
  assert.equal(designFromShortcut(ev({ code: 'Digit2' })), 'ferah');
  assert.equal(designFromShortcut(ev({ code: 'Digit3' })), 'kompakt');
  assert.equal(designFromShortcut(ev({ code: 'Digit4' })), null);
  assert.equal(designFromShortcut(ev({ altKey: false })), null);
  assert.equal(designFromShortcut(ev({ shiftKey: false })), null);
  assert.equal(designFromShortcut(ev({ ctrlKey: true })), null);
  assert.equal(designFromShortcut(ev({ metaKey: true })), null);
  assert.equal(designFromShortcut(ev({ repeat: true })), null);
  for (const tagName of ['INPUT', 'textarea', 'SELECT']) assert.equal(designFromShortcut(ev({ target: { tagName } })), null, tagName);
  assert.equal(designFromShortcut(ev({ target: { tagName: 'DIV', isContentEditable: true } })), null);
  assert.equal(designFromShortcut(null), null);
  assert.equal(isEditableTarget(null), false);
  assert.equal(isEditableTarget({ tagName: 'BUTTON' }), false);
});

test('filterRoster: Tumu/Okunmamis/Gruplar/Kisiler', () => {
  const contacts = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const groups = [{ id: 7 }, { id: 8 }];
  const unread = { 'user:2': 3, 'group:8': 1, 'user:3': 0 };
  assert.deepEqual(filterRoster({ contacts, groups, unread, filter: 'all' }), { contacts, groups });
  assert.deepEqual(filterRoster({ contacts, groups, unread, filter: 'unread' }), { contacts: [{ id: 2 }], groups: [{ id: 8 }] });
  assert.deepEqual(filterRoster({ contacts, groups, unread, filter: 'groups' }), { contacts: [], groups });
  assert.deepEqual(filterRoster({ contacts, groups, unread, filter: 'people' }), { contacts, groups: [] });
  // bozuk filtre Tumu'ye, bozuk girdiler bos listeye duser
  assert.deepEqual(filterRoster({ contacts, groups, unread, filter: 'xx' }), { contacts, groups });
  assert.deepEqual(filterRoster({ contacts: null, groups: 'x', unread: null, filter: 'unread' }), { contacts: [], groups: [] });
  assert.deepEqual(filterRoster(), { contacts: [], groups: [] });
  assert.equal(normalizeRosterFilter('people'), 'people');
  assert.equal(normalizeRosterFilter(undefined), 'all');
});

test('unreadBadgeText: 0 rozet yok, 1-99 sayi, 100+ 99+', () => {
  assert.equal(unreadBadgeText(0), '');
  assert.equal(unreadBadgeText(-2), '');
  assert.equal(unreadBadgeText(undefined), '');
  assert.equal(unreadBadgeText('abc'), '');
  assert.equal(unreadBadgeText(1), '1');
  assert.equal(unreadBadgeText(99), '99');
  assert.equal(unreadBadgeText(100), '99+');
  assert.equal(unreadBadgeText(2.7), '2');
});

test('mainView: ayni anda tek bolum (Hesaplar > Klasorler > sohbet)', () => {
  assert.equal(mainView({}), 'chat');
  assert.equal(mainView({ showFolders: true }), 'folders');
  assert.equal(mainView({ showAdmin: true }), 'admin');
  assert.equal(mainView({ showAdmin: true, showFolders: true }), 'admin');
  assert.equal(mainView(), 'chat');
});

test('recentAttachments: en yeni once, sinirli; temizlenen, bilgi satiri ve yabanci adres atlanir', () => {
  const own = (u) => u.startsWith('/uploads/');
  const msgs = [
    { id: 1, file_url: '/uploads/a.pdf' },
    { id: 2, body: 'merhaba' },
    { id: 3, file_url: 'https://evil.example/x' },
    { id: 4, file_url: '/uploads/b.png', file_cleaned_at: '2026-12-01' },
    { id: 5, kind: 'system', file_url: '/uploads/c.txt' },
    { id: 6, file_url: '/uploads/d.docx' },
    null,
    { id: 7, file_url: '/uploads/e.zip' },
  ];
  assert.deepEqual(recentAttachments(msgs, { isOwn: own }).map((m) => m.id), [7, 6, 1]);
  assert.deepEqual(recentAttachments(msgs, { isOwn: own, limit: 2 }).map((m) => m.id), [7, 6]);
  assert.deepEqual(recentAttachments(undefined), []);
  assert.deepEqual(recentAttachments(msgs, { isOwn: () => { throw new Error('x'); } }), []);
});

test('serverLabel: adresten host:port, bozuksa bos', () => {
  assert.equal(serverLabel('https://192.168.1.14:3000'), '192.168.1.14:3000');
  assert.equal(serverLabel('nope'), '');
  assert.equal(serverLabel(null), '');
});

test('chooseDesign/initDesign: uygular, saklar, kopruye yazar, aboneleri haberdar eder; gecersiz secim yok sayilir', async () => {
  const root = { dataset: {} };
  const storage = memoryStorage();
  const sent = [];
  const bridge = { setDesign: async (c) => sent.push(c) };
  const seen = [];
  const stop = subscribeDesign((d) => seen.push(d));
  assert.equal(chooseDesign('ferah', { root, storage, bridge }), 'ferah');
  assert.equal(getDesign(), 'ferah');
  assert.equal(root.dataset.design, 'ferah');
  assert.equal(storage.data['ipchat-design'], 'ferah');
  assert.deepEqual(sent, ['ferah']);
  assert.equal(chooseDesign('bozuk', { root, storage, bridge }), 'ferah');
  assert.deepEqual(sent, ['ferah']);
  // kopru atarsa da secim kalir
  assert.equal(chooseDesign('kompakt', { root, storage, bridge: { setDesign: () => { throw new Error('x'); } } }), 'kompakt');
  assert.equal(chooseDesign('turkuaz', { root, storage, bridge: { setDesign: () => Promise.reject(new Error('x')) } }), 'turkuaz');
  await Promise.resolve();
  assert.deepEqual(seen, ['ferah', 'kompakt', 'turkuaz']);
  stop();
  // acilis: masaustu degeri yerel kaydin onune gecer
  assert.equal(initDesign({ root, storage: memoryStorage({ 'ipchat-design': 'ferah' }), bridge: { themeSync: { design: 'kompakt' } } }), 'kompakt');
  assert.equal(initDesign({ root, storage: memoryStorage({ 'ipchat-design': 'ferah' }), bridge: undefined }), 'ferah');
  assert.equal(initDesign({ root, storage: throwingStorage, bridge: undefined }), 'turkuaz');
  assert.equal(root.dataset.design, 'turkuaz');
});

test('arayuz kaynagi: tasarim secici ve uc yerlesim ChatApp icinde, help.js tasarim icin degismez', () => {
  const src = readFileSync(fileURLToPath(new URL('../src/pages/ChatApp.jsx', import.meta.url)), 'utf8');
  assert.match(src, /<DesignMenu/);
  assert.match(src, /design === 'ferah'/);
  assert.match(src, /design === 'kompakt'/);
  assert.match(src, /design === 'turkuaz'/);
  assert.match(src, /drawer-toggle/);
  const css = readFileSync(fileURLToPath(new URL('../src/style.css', import.meta.url)), 'utf8');
  for (const bp of ['max-width: 1080px', 'max-width: 820px', 'max-width: 680px']) assert.ok(css.includes(bp), bp);
  assert.match(css, /\.message:focus-within > \.msg-actions/);
  assert.match(css, /@media \(hover: none\)/);
});
