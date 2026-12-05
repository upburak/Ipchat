import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createReminderStore, MAX_ITEMS } from '../src/reminders-store.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-rem-'));
const file = (dir) => path.join(dir, 'reminders.json');

test('dosya yoksa boş başlar; ekleme diske yazılır ve yeniden açınca gelir', () => {
  const dir = tmp();
  const a = createReminderStore({ dir });
  assert.deepEqual(a.list(), []);
  assert.equal(a.recoveredFrom, null);
  const added = a.add({ date: '2026-12-05', time: '09:00', title: ' Süt ' });
  assert.equal(added.title, 'Süt');
  assert.equal(added.done, false);
  assert.equal(added.notifiedAt, null);
  assert.match(added.id, /^[0-9a-f-]{36}$/);
  const b = createReminderStore({ dir });
  assert.deepEqual(b.list(), [added]);
  assert.equal(JSON.parse(fs.readFileSync(file(dir), 'utf8')).version, 1);
});

test('geçersiz ekleme reddedilir ve diske dokunmaz', () => {
  const dir = tmp();
  const s = createReminderStore({ dir });
  assert.throws(() => s.add({ date: 'x', title: 'a' }));
  assert.throws(() => s.add({ date: '2026-12-05', title: '' }));
  assert.equal(fs.existsSync(file(dir)), false);
});

test('yazım atomik: geçici dosya kalmaz, öncekini bozmaz', () => {
  const dir = tmp();
  const s = createReminderStore({ dir });
  s.add({ date: '2026-12-05', title: 'a' });
  s.add({ date: '2026-12-06', title: 'b' });
  assert.deepEqual(fs.readdirSync(dir).sort(), ['reminders.json']);
});

test('tamamlandı işareti, düzenleme ve silme', () => {
  const dir = tmp();
  const s = createReminderStore({ dir });
  const it = s.add({ date: '2026-12-05', title: 'a' });
  s.setDone(it.id, true);
  assert.equal(s.list()[0].done, true);
  s.update(it.id, { title: 'yeni', date: '2026-12-07', time: '10:00' });
  assert.deepEqual({ ...s.list()[0] }, { ...it, done: true, title: 'yeni', date: '2026-12-07', time: '10:00', notifiedAt: null });
  assert.throws(() => s.update(it.id, { date: 'bozuk' }));
  assert.equal(s.list()[0].date, '2026-12-07', 'başarısız güncelleme değiştirmez');
  s.remove(it.id);
  assert.deepEqual(createReminderStore({ dir }).list(), []);
  assert.equal(s.setDone('yok', true), false);
});

test('tarih ya da saat değişince bildirim durumu sıfırlanır; yalnızca "yapıldı" değişimi sıfırlamaz', () => {
  const s = createReminderStore({ dir: tmp() });
  const it = s.add({ date: '2026-12-05', time: '09:00', title: 'a' });
  s.markNotified([it.id], 555);
  s.setDone(it.id, true);
  assert.equal(s.list()[0].notifiedAt, 555);
  s.update(it.id, { time: '10:00' });
  assert.equal(s.list()[0].notifiedAt, null);
});

test('markNotified kalıcıdır', () => {
  const dir = tmp();
  const s = createReminderStore({ dir });
  const it = s.add({ date: '2026-12-05', title: 'a' });
  s.markNotified([it.id], 999);
  assert.equal(createReminderStore({ dir }).list()[0].notifiedAt, 999);
});

test('bozuk dosya üzerine yazılmaz: kenara alınır, boş başlanır, haber verilir', () => {
  const dir = tmp();
  fs.writeFileSync(file(dir), '{ bozuk json');
  const s = createReminderStore({ dir, now: () => 1700000000000 });
  assert.deepEqual(s.list(), []);
  assert.match(s.recoveredFrom, /^reminders\.json\.bozuk-/);
  assert.equal(fs.readFileSync(path.join(dir, s.recoveredFrom), 'utf8'), '{ bozuk json');
  s.add({ date: '2026-12-05', title: 'a' });
  assert.equal(createReminderStore({ dir }).recoveredFrom, null);
});

test('bilinmeyen sürüm ya da yanlış biçim de kenara alınır (veri kaybı yok)', () => {
  for (const content of [JSON.stringify({ version: 2, items: [] }), JSON.stringify([1, 2]), JSON.stringify({ version: 1, items: 'x' })]) {
    const dir = tmp();
    fs.writeFileSync(file(dir), content);
    const s = createReminderStore({ dir });
    assert.ok(s.recoveredFrom, content);
    assert.equal(fs.readFileSync(path.join(dir, s.recoveredFrom), 'utf8'), content);
  }
});

test('yüklerken geçersiz kayıtlar süzülür, geçerliler kalır', () => {
  const dir = tmp();
  const good = { id: 'g1', date: '2026-12-05', time: null, title: 'iyi', done: false, notifiedAt: null };
  fs.writeFileSync(file(dir), JSON.stringify({ version: 1, items: [good, { id: 'b', date: 'x', title: 'k' }, null, { ...good, id: 'g1' }] }));
  const s = createReminderStore({ dir });
  assert.deepEqual(s.list(), [good]);
});

test('en çok MAX_ITEMS kayıt', () => {
  const s = createReminderStore({ dir: tmp() });
  const rows = Array.from({ length: MAX_ITEMS }, (_, i) => ({ date: '2026-12-05', time: null, title: `a${i}`, done: false }));
  assert.equal(s.importRows(rows).added, MAX_ITEMS);
  assert.throws(() => s.add({ date: '2026-12-05', title: 'fazla' }), /en çok/);
});

test('importRows: yinelenenleri atlar, bildirim durumunu sıfır alır, sonuç sayılarını verir', () => {
  const dir = tmp();
  const s = createReminderStore({ dir });
  s.add({ date: '2026-12-05', time: '09:00', title: 'Süt' });
  const out = s.importRows([
    { date: '2026-12-05', time: '09:00', title: 'Süt', done: false },
    { date: '2026-12-05', time: '09:00', title: 'süt', done: false },
    { date: '2026-12-06', time: null, title: 'Yeni', done: true },
    { date: '2026-12-07', time: null, title: 'Yeni', done: false },
    { date: '2026-12-07', time: null, title: 'yeni', done: false },
    { date: 'bozuk', time: null, title: 'Kötü', done: false },
  ]);
  assert.deepEqual(out, { added: 2, duplicates: 3, invalid: 1 });
  assert.equal(s.list().length, 3);
  assert.equal(s.list().find((i) => i.title === 'Yeni').done, true);
  assert.equal(s.list().find((i) => i.title === 'Yeni').notifiedAt, null);
  assert.equal(createReminderStore({ dir }).list().length, 3);
});

test('listForDay ve ay özeti', () => {
  const s = createReminderStore({ dir: tmp() });
  s.add({ date: '2026-12-05', time: '10:00', title: 'b' });
  s.add({ date: '2026-12-05', title: 'a' });
  s.add({ date: '2026-12-06', title: 'c' });
  assert.deepEqual(s.listForDay('2026-12-05').map((i) => i.title), ['b', 'a'], 'saatli önce');
  assert.deepEqual(s.daysWithItems('2026-12'), { '2026-12-05': 2, '2026-12-06': 1 });
});
