import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  STATUS_KEYS,
  STATUS_LABELS,
  STATUS_ICONS,
  STATUS_TEXT_MAX,
  cleanStatusText,
  normalizeStatus,
  visibleStatus,
  applyUserStatus,
} from '../src/lib/status.js';
import { emptySessionState } from '../src/lib/messages.js';

test('durum anahtarlari ve Turkce etiketler sozlesmedeki sirada', () => {
  assert.deepEqual(STATUS_KEYS, ['cevrimici', 'okulda', 'derste', 'toplantida', 'disarida', 'mesgul']);
  assert.deepEqual(
    STATUS_KEYS.map((k) => STATUS_LABELS[k]),
    ['Çevrimiçi', 'Okulda', 'Derste', 'Toplantıda', 'Dışarıda', 'Meşgul'],
  );
});

test('her durumun ayri bir simgesi var (yalniz renge dayanmaz)', () => {
  const shapes = STATUS_KEYS.map((k) => STATUS_ICONS[k]);
  assert.ok(shapes.every((d) => typeof d === 'string' && d.length > 5));
  assert.equal(new Set(shapes).size, STATUS_KEYS.length);
});

test('cleanStatusText: denetim karakterleri atilir, kirpilir, en cok 40 kod noktasi', () => {
  assert.equal(cleanStatusText("  14:00​\n'te döneri  "), "14:00'te döneri");
  assert.equal(cleanStatusText(null), '');
  assert.equal(cleanStatusText(5), '');
  assert.equal(STATUS_TEXT_MAX, 40);
  assert.equal([...cleanStatusText('😀'.repeat(50))].length, 40);
  assert.equal(cleanStatusText('a'.repeat(39) + ' bbb'), 'a'.repeat(39));
});

test('normalizeStatus: bilinmeyen anahtar cevrimiciye duser, bozuk veri bos', () => {
  assert.deepEqual(normalizeStatus({ statusKey: 'okulda', statusText: ' x ' }), { key: 'okulda', text: 'x' });
  assert.deepEqual(normalizeStatus({ statusKey: 'uyuyor', statusText: 'y' }), { key: 'cevrimici', text: 'y' });
  assert.deepEqual(normalizeStatus({}), { key: 'cevrimici', text: '' });
  assert.deepEqual(normalizeStatus(null), { key: 'cevrimici', text: '' });
  assert.deepEqual(normalizeStatus({ statusKey: {}, statusText: [] }), { key: 'cevrimici', text: '' });
});

test('visibleStatus: cevrimdisiysa gorunmez; yazisiz varsayilan da gorunmez', () => {
  assert.equal(visibleStatus({ online: false, statusKey: 'derste', statusText: 'x' }), null);
  assert.equal(visibleStatus({ online: true }), null);
  assert.equal(visibleStatus({ online: true, statusKey: 'cevrimici', statusText: '' }), null);
  assert.equal(visibleStatus(null), null);
  assert.deepEqual(visibleStatus({ online: true, statusKey: 'derste', statusText: '' }), {
    key: 'derste',
    label: 'Derste',
    text: '',
    shown: 'Derste',
    title: 'Derste',
  });
  const w = visibleStatus({ online: true, statusKey: 'toplantida', statusText: "14:00'te dönerim" });
  assert.equal(w.shown, "14:00'te dönerim");
  assert.equal(w.title, "Toplantıda: 14:00'te dönerim");
  assert.equal(visibleStatus({ online: true, statusKey: 'cevrimici', statusText: 'merhaba' }).shown, 'merhaba');
});

test('applyUserStatus: yalnizca ilgili kisi guncellenir, gecersiz olay yok sayilir', () => {
  const contacts = [{ id: 1, username: 'a' }, { id: 2, username: 'b' }];
  const next = applyUserStatus(contacts, { userId: 2, statusKey: 'mesgul', statusText: 'sınav' });
  assert.equal(next[0], contacts[0]);
  assert.equal(next[1].statusKey, 'mesgul');
  assert.equal(next[1].statusText, 'sınav');
  assert.equal(applyUserStatus(contacts, { userId: 9, statusKey: 'okulda' }), contacts);
  assert.equal(applyUserStatus(contacts, null), contacts);
  assert.equal(applyUserStatus(contacts, { userId: 'x' }), contacts);
});

test('oturum sifirlaninca kendi durumum da sifirlanir', () => {
  assert.equal(emptySessionState().myStatus, null);
});

test('ChatApp user:status olayini dinler ve Durum menusunu tasir', () => {
  const src = readFileSync(new URL('../src/pages/ChatApp.jsx', import.meta.url), 'utf8');
  assert.match(src, /socket\.on\('user:status'/);
  assert.match(src, /<StatusMenu/);
});
