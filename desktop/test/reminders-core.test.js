import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidDate, isValidTime, sanitizeTitle, normalizeEntry, localMs, dueReminders, markNotified,
  MAX_TITLE, UNTIMED_START_HOUR, UNTIMED_REPEAT_MS,
} from '../src/reminders-core.js';

const at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const item = (over) => ({ id: 'x', date: '2026-12-05', time: null, title: 'iş', done: false, notifiedAt: null, ...over });

test('isValidDate katı: gerçek takvim günü ister', () => {
  assert.ok(isValidDate('2026-12-05'));
  assert.ok(isValidDate('2028-02-29'));
  for (const bad of ['2026-02-30', '2026-13-01', '2026-00-10', '26-12-05', '2026-1-5', '', null, 5, '2026-12-05 ']) {
    assert.equal(isValidDate(bad), false, String(bad));
  }
});

test('isValidTime: HH:MM, 00:00-23:59', () => {
  assert.ok(isValidTime('00:00') && isValidTime('23:59') && isValidTime('09:05'));
  for (const bad of ['24:00', '12:60', '9:05', '12:5', '', null, '12:00:00']) assert.equal(isValidTime(bad), false, String(bad));
});

test('sanitizeTitle: denetim/biçim karakterleri atılır, boşluk toplanır, en çok MAX_TITLE kod noktası', () => {
  assert.equal(sanitizeTitle('  Süt\talmak\n\nunutma  '), 'Süt almak unutma');
  assert.equal(sanitizeTitle('a‮b‍c\u0000d'), 'abcd');
  assert.equal(sanitizeTitle('x'.repeat(MAX_TITLE + 50)).length, MAX_TITLE);
  assert.equal([...sanitizeTitle('😀'.repeat(MAX_TITLE + 5))].length, MAX_TITLE);
  assert.equal(sanitizeTitle('   \n\t '), '');
  assert.equal(sanitizeTitle(42), '');
});

test('normalizeEntry: geçerli girdiyi düzeltir, geçersizi Türkçe hatayla reddeder', () => {
  assert.deepEqual(normalizeEntry({ date: '2026-12-05', time: '', title: ' Toplantı ' }), { date: '2026-12-05', time: null, title: 'Toplantı' });
  assert.deepEqual(normalizeEntry({ date: '2026-12-05', time: '14:30', title: 'a' }), { date: '2026-12-05', time: '14:30', title: 'a' });
  assert.throws(() => normalizeEntry({ date: '2026-02-30', title: 'a' }), /tarih/i);
  assert.throws(() => normalizeEntry({ date: '2026-12-05', time: '25:00', title: 'a' }), /saat/i);
  assert.throws(() => normalizeEntry({ date: '2026-12-05', title: '  ' }), /başlık|boş/i);
});

test('dueReminders: saatli iş saati gelince bir kez çıkar, bildirilince çıkmaz', () => {
  const it = item({ time: '14:30' });
  assert.deepEqual(dueReminders([it], at(2026, 12, 5, 14, 29)).timed, []);
  assert.equal(dueReminders([it], at(2026, 12, 5, 14, 30)).timed.length, 1);
  assert.equal(dueReminders([it], at(2026, 12, 6, 9, 0)).timed.length, 1);
  assert.deepEqual(dueReminders([{ ...it, notifiedAt: at(2026, 12, 5, 14, 30) }], at(2026, 12, 6)).timed, []);
});

test('dueReminders: yapıldı işaretli iş hiç çıkmaz', () => {
  const now = at(2026, 12, 7, 12);
  const r = dueReminders([item({ time: '10:00', done: true }), item({ id: 'y', done: true })], now);
  assert.deepEqual(r, { timed: [], untimed: [], missed: [] });
});

test('dueReminders: saatsiz iş günü gelince 09:00\'da başlar', () => {
  const it = item();
  assert.deepEqual(dueReminders([it], at(2026, 12, 5, UNTIMED_START_HOUR - 1, 59)).untimed, []);
  assert.equal(dueReminders([it], at(2026, 12, 5, UNTIMED_START_HOUR, 0)).untimed.length, 1);
  assert.deepEqual(dueReminders([item({ date: '2026-12-06' })], at(2026, 12, 5, 15)).untimed, []);
});

test('dueReminders: saatsiz iş her saatte bir tekrar eder, günü geçse de sürer', () => {
  const first = at(2026, 12, 5, 9, 0);
  const it = item({ notifiedAt: first });
  assert.deepEqual(dueReminders([it], first + UNTIMED_REPEAT_MS - 1).untimed, []);
  assert.equal(dueReminders([it], first + UNTIMED_REPEAT_MS).untimed.length, 1);
  assert.equal(dueReminders([it], at(2026, 12, 9, 11)).untimed.length, 1, 'günler sonra hâlâ bildirilir');
});

test('dueReminders: açılışta geçmişte kalan saatli işler tek "kaçırılan" listesine girer', () => {
  const items = [item({ id: 'a', time: '08:00' }), item({ id: 'b', time: '09:00' }), item({ id: 'c', time: '23:00' })];
  const r = dueReminders(items, at(2026, 12, 5, 12), { startup: true });
  assert.deepEqual(r.missed.map((i) => i.id), ['a', 'b']);
  assert.deepEqual(r.timed, []);
});

test('dueReminders: saat atlaması (uyku sonrası) ve girdiyi bozmama', () => {
  const items = [item({ time: '10:00' })];
  const copy = JSON.parse(JSON.stringify(items));
  assert.equal(dueReminders(items, at(2026, 12, 5, 18)).timed.length, 1);
  assert.equal(dueReminders(items, at(2026, 12, 5, 9)).timed.length, 0, 'saat geri alınırsa çıkmaz');
  assert.deepEqual(items, copy);
});

test('dueReminders: saati geçersiz/bozuk kayıtlar atlanır, çökmez', () => {
  const bad = [item({ date: 'bozuk' }), item({ time: '99:99' }), null, {}];
  assert.deepEqual(dueReminders(bad, at(2026, 12, 5, 12)), { timed: [], untimed: [], missed: [] });
});

test('markNotified: yalnızca verilen kimlikleri işaretler, yeni dizi döner', () => {
  const items = [item({ id: 'a' }), item({ id: 'b' })];
  const out = markNotified(items, ['a'], 123);
  assert.equal(out[0].notifiedAt, 123);
  assert.equal(out[1].notifiedAt, null);
  assert.equal(items[0].notifiedAt, null);
});

test('localMs yerel saati kullanır', () => {
  assert.equal(localMs('2026-12-05', '14:30'), at(2026, 12, 5, 14, 30));
});
