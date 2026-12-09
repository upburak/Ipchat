import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRecipients,
  recipientKey,
  forwardNotice,
  forwardFailedNotice,
  forwardLabel,
  moveIndex,
  normalizeQuery,
} from '../src/lib/forward.js';

const contacts = [
  { id: 2, username: 'Ali', online: true },
  { id: 1, username: 'burki', online: false }, // kendisi (sunucu zaten disarida birakir; yine de suzulur)
  { id: 3, username: 'İpek' },
  { id: 4, username: 'Işıl' },
];
const groups = [
  { id: 7, name: '9-A Sınıfı', members: [] },
  { id: 8, name: 'Öğretmenler' },
];

test('buildRecipients: kisiler once, sonra gruplar; kendin haric, aktif sohbet dahil', () => {
  const list = buildRecipients(contacts, groups, 1, '');
  assert.deepEqual(
    list.map((r) => r.key),
    ['user:2', 'user:3', 'user:4', 'group:7', 'group:8'],
  );
  assert.deepEqual(list[0], { key: 'user:2', type: 'user', id: 2, name: 'Ali' });
  assert.deepEqual(list[3], { key: 'group:7', type: 'group', id: 7, name: '9-A Sınıfı' });
});

test('buildRecipients: arama buyuk/kucuk harf duyarsiz ve Turkce (İ/i, I/ı)', () => {
  assert.deepEqual(buildRecipients(contacts, groups, 1, 'ipek').map((r) => r.key), ['user:3']);
  assert.deepEqual(buildRecipients(contacts, groups, 1, 'İPEK').map((r) => r.key), ['user:3']);
  assert.deepEqual(buildRecipients(contacts, groups, 1, 'ışıl').map((r) => r.key), ['user:4']);
  assert.deepEqual(buildRecipients(contacts, groups, 1, 'IŞIL').map((r) => r.key), ['user:4']);
  assert.deepEqual(buildRecipients(contacts, groups, 1, 'öğret').map((r) => r.key), ['group:8']);
  assert.deepEqual(buildRecipients(contacts, groups, 1, 'sınıf').map((r) => r.key), ['group:7']);
});

test('buildRecipients: fazla bosluklar yok sayilir', () => {
  assert.deepEqual(buildRecipients(contacts, groups, 1, '   ali  ').map((r) => r.key), ['user:2']);
  assert.deepEqual(buildRecipients(contacts, groups, 1, '9-a   sınıfı').map((r) => r.key), ['group:7']);
  assert.deepEqual(
    buildRecipients([{ id: 5, username: 'Ayşe   Yılmaz' }], [], 1, 'ayşe yılmaz').map((r) => r.key),
    ['user:5'],
  );
  assert.equal(buildRecipients(contacts, groups, 1, '   ').length, 5);
});

test('buildRecipients: eslesme yoksa bos liste', () => {
  assert.deepEqual(buildRecipients(contacts, groups, 1, 'zzz'), []);
});

test('buildRecipients: bozuk girdide firlatmaz, bozuk ogeleri atlar', () => {
  assert.deepEqual(buildRecipients(null, undefined, 1, ''), []);
  assert.deepEqual(buildRecipients('x', 5, null, null), []);
  const odd = buildRecipients(
    [null, 7, {}, { id: 'a', username: 'x' }, { id: 9, username: 42 }, { id: 10, username: '' }, { id: 11, username: 'Can' }],
    [{ id: null, name: 'g' }, { id: 12 }, { id: 13, name: 'Kulüp' }],
    1,
    {},
  );
  assert.deepEqual(odd.map((r) => r.key), ['user:11', 'group:13']);
  // Ayni anahtar iki kez gelirse bir kez listelenir
  assert.deepEqual(
    buildRecipients([{ id: 2, username: 'Ali' }, { id: 2, username: 'Ali' }], [], 1, '').map((r) => r.key),
    ['user:2'],
  );
  // selfId metin olarak gelse de kendisi suzulur
  assert.deepEqual(buildRecipients([{ id: 1, username: 'burki' }], [], '1', ''), []);
});

test('recipientKey: tur ve no; gecersizde bos', () => {
  assert.equal(recipientKey({ type: 'user', id: 5 }), 'user:5');
  assert.equal(recipientKey({ type: 'group', id: 2 }), 'group:2');
  assert.equal(recipientKey({ type: 'x', id: 2 }), '');
  assert.equal(recipientKey({ type: 'user', id: 1.5 }), '');
  assert.equal(recipientKey(null), '');
  assert.equal(recipientKey(undefined), '');
});

test('forwardNotice / forwardFailedNotice: ad ve alici, uzun ad kisalir', () => {
  assert.equal(forwardNotice('Ödev.pdf', 'Ali'), 'İletildi: Ödev.pdf → Ali');
  assert.equal(forwardNotice('', ''), 'İletildi: Dosya → alıcı');
  assert.equal(forwardNotice(null, 5), 'İletildi: Dosya → alıcı');
  const long = 'a'.repeat(80) + '.pdf';
  assert.ok(forwardNotice(long, 'Ali').includes('…'));
  assert.equal(forwardFailedNotice('Ödev.pdf', 'Bağlantı koptu, tekrar dene'), 'Ödev.pdf iletilemedi: Bağlantı koptu, tekrar dene');
  assert.equal(forwardFailedNotice(undefined, ''), 'Dosya iletilemedi: İletme tamamlanamadı, tekrar dene.');
});

test('forwardLabel: aria-label', () => {
  assert.equal(forwardLabel('Ödev.pdf'), 'İlet: Ödev.pdf');
  assert.equal(forwardLabel(''), 'İlet: Dosya');
  assert.equal(forwardLabel(null), 'İlet: Dosya');
});

test('normalizeQuery: Turkce kucuk harf, bosluk sadelesir', () => {
  assert.equal(normalizeQuery('  İPEK   Işık '), 'ipek ışık');
  assert.equal(normalizeQuery(null), '');
  assert.equal(normalizeQuery(42), '42');
});

test('moveIndex: ok tuslari listede gezer, kenarda durur, arama kutusundan ilk satira', () => {
  assert.equal(moveIndex(-1, 3, 'ArrowDown'), 0);
  assert.equal(moveIndex(0, 3, 'ArrowDown'), 1);
  assert.equal(moveIndex(2, 3, 'ArrowDown'), 2);
  assert.equal(moveIndex(1, 3, 'ArrowUp'), 0);
  assert.equal(moveIndex(0, 3, 'ArrowUp'), -1); // yukari: arama kutusuna doner
  assert.equal(moveIndex(-1, 3, 'ArrowUp'), -1);
  assert.equal(moveIndex(1, 3, 'Home'), 0);
  assert.equal(moveIndex(0, 3, 'End'), 2);
  assert.equal(moveIndex(0, 0, 'ArrowDown'), -1);
  assert.equal(moveIndex(0, 3, 'Enter'), null); // ilgisiz tus: dokunma
  assert.equal(moveIndex(NaN, 3, 'ArrowDown'), 0);
  assert.equal(moveIndex(9, 3, 'ArrowDown'), 2);
});

test('canForward: yalnizca sunucunun BUGUNKU yukleme bicimi (sunucu baskasini reddeder)', async () => {
  const { canForward } = await import('../src/lib/forward.js');
  assert.equal(canForward('/uploads/0123456789abcdef0123456789abcdef.pdf'), true);
  assert.equal(canForward('/uploads/0123456789abcdef0123456789abcdef'), true);
  // Eski (alfasayisal olmayan uzantili) yukleme: arayuzde kart olur ama sunucu iletmeyi reddeder
  assert.equal(canForward('/uploads/0123456789abcdef0123456789abcdef.d-ocx'), false);
  assert.equal(canForward('/uploads/0123456789abcdef0123456789abcdef.ödev'), false);
  for (const bad of ['https://evil.example/a.pdf', '//evil/a', 'javascript:alert(1)', '/uploads/../x', '', null, 5, {}]) {
    assert.equal(canForward(bad), false, String(bad));
  }
});

test('buildRecipients: gorunen ad kullanilir; giris adi ve unvanla da bulunur', () => {
  const list = buildRecipients(
    [
      { id: 2, username: 'ali', displayName: 'Ali Veli', title: 'Müdür' },
      { id: 3, username: 'zeynep', displayName: null },
    ],
    [],
    1,
    '',
  );
  assert.deepEqual(list, [
    { key: 'user:2', type: 'user', id: 2, name: 'Ali Veli' },
    { key: 'user:3', type: 'user', id: 3, name: 'zeynep' },
  ]);
  assert.deepEqual(buildRecipients([{ id: 2, username: 'ali', displayName: 'Ali Veli' }], [], 1, 'ali veli').map((r) => r.key), ['user:2']);
  assert.deepEqual(buildRecipients([{ id: 2, username: 'ali22', displayName: 'Ali Veli' }], [], 1, 'ali22').map((r) => r.key), ['user:2']);
  assert.deepEqual(buildRecipients([{ id: 2, username: 'ali', displayName: 'Ali', title: 'Müdür' }], [], 1, 'müd').map((r) => r.key), ['user:2']);
});
