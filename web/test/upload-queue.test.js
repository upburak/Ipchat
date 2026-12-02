import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  planQueue,
  queueLabel,
  showQueueHint,
  createQueue,
  takeNext,
  cancelQueue,
  notStartedCount,
  notSentNotice,
  rejectedNotice,
  shortName,
  addNotice,
} from '../src/lib/upload-queue.js';
import { checkFile, MAX_UPLOAD_BYTES } from '../src/lib/files.js';

const f = (name, size = 10) => ({ name, size, type: 'application/pdf' });

test('planQueue: secilme sirasi korunur, 25 MB ustu reddedilir', () => {
  const a = f('a.pdf');
  const big = f('buyuk.zip', MAX_UPLOAD_BYTES + 1);
  const b = f('b.docx', MAX_UPLOAD_BYTES); // tam sinir kabul
  const r = planQueue([a, big, b], { checkFile });
  assert.deepEqual(r.accepted, [a, b]);
  assert.deepEqual(r.rejected, [{ name: 'buyuk.zip', error: 'Dosya çok büyük (en çok 25 MB)' }]);
});

test('planQueue: FileList benzeri (length + index) girdi de calisir', () => {
  const a = f('a.pdf');
  const b = f('b.pdf');
  const list = { 0: a, 1: b, length: 2 };
  assert.deepEqual(planQueue(list, { checkFile }).accepted, [a, b]);
});

test('planQueue: bozuk girdide firlatmaz, bos sonuc doner', () => {
  for (const bad of [null, undefined, 5, 'x', {}, [null, 3, 'y']]) {
    const r = planQueue(bad, { checkFile });
    assert.deepEqual(r, { accepted: [], rejected: [] }, JSON.stringify(bad));
  }
  // checkFile yoksa ya da firlatirsa: dosya kabul edilmez, adiyla reddedilir (sessiz yutma yok)
  const throwing = () => { throw new Error('x'); };
  const r = planQueue([f('a.pdf')], { checkFile: throwing });
  assert.deepEqual(r.accepted, []);
  assert.equal(r.rejected.length, 1);
  assert.equal(r.rejected[0].name, 'a.pdf');
  assert.equal(typeof r.rejected[0].error, 'string');
  assert.deepEqual(planQueue([f('a.pdf')]).accepted.length, 1, 'checkFile verilmezse varsayilan denetim');
});

test('queueLabel: 1 tabanli sira, toplam 2 den azsa bos', () => {
  assert.equal(queueLabel(1, 3), '1/3');
  assert.equal(queueLabel(2, 3), '2/3');
  assert.equal(queueLabel(3, 3), '3/3');
  assert.equal(queueLabel(1, 1), '');
  assert.equal(queueLabel(1, 0), '');
  for (const [i, t] of [[0, 3], [4, 3], [1.5, 3], [NaN, 3], ['1', 3], [1, '3'], [null, null]]) {
    assert.equal(queueLabel(i, t), '', `${i}/${t}`);
  }
});

test('showQueueHint: yalnizca bir seferde iki ya da daha cok dosya', () => {
  assert.equal(showQueueHint(2), true);
  assert.equal(showQueueHint(5), true);
  assert.equal(showQueueHint(1), false);
  assert.equal(showQueueHint(0), false);
  assert.equal(showQueueHint(NaN), false);
  assert.equal(showQueueHint('3'), false);
});

test('sira: takeNext sirayla verir, sonra null', () => {
  const a = f('a');
  const b = f('b');
  let q = createQueue([a, b]);
  assert.equal(notStartedCount(q), 2);
  let r = takeNext(q);
  assert.deepEqual(r.item, { file: a, position: 1, total: 2 });
  q = r.queue;
  assert.equal(notStartedCount(q), 1);
  r = takeNext(q);
  assert.deepEqual(r.item, { file: b, position: 2, total: 2 });
  q = r.queue;
  assert.equal(notStartedCount(q), 0);
  r = takeNext(q);
  assert.equal(r.item, null);
  assert.equal(notStartedCount(r.queue), 0);
});

test('sira: saf; onceki durum degismez', () => {
  const q = createQueue([f('a'), f('b')]);
  const snapshot = JSON.stringify(q);
  takeNext(q);
  cancelQueue(q);
  assert.equal(JSON.stringify(q), snapshot);
});

test('sira: iptal sonrasi hicbir dosya baslamaz, baslamamis sayisi korunur', () => {
  let q = createQueue([f('a'), f('b'), f('c')]);
  q = takeNext(q).queue;
  q = cancelQueue(q);
  assert.equal(takeNext(q).item, null);
  assert.equal(notStartedCount(q), 2);
});

test('sira: bozuk girdide firlatmaz', () => {
  for (const bad of [null, undefined, 5, {}, { files: 'x', next: 'y' }]) {
    assert.equal(takeNext(bad).item, null, JSON.stringify(bad));
    assert.equal(notStartedCount(bad), 0, JSON.stringify(bad));
    assert.doesNotThrow(() => cancelQueue(bad));
  }
  assert.equal(notStartedCount(createQueue(null)), 0);
});

test('notSentNotice: sayi ile birebir metin; 1 den azsa bos', () => {
  assert.equal(notSentNotice(1), '1 dosya gönderilmedi (sohbetten çıkıldı).');
  assert.equal(notSentNotice(3), '3 dosya gönderilmedi (sohbetten çıkıldı).');
  assert.equal(notSentNotice(0), '');
  assert.equal(notSentNotice(-2), '');
  assert.equal(notSentNotice(NaN), '');
  assert.equal(notSentNotice('2'), '');
});

test('shortName: 60 karakterden uzun ad kisalir, bos ad Dosya olur', () => {
  assert.equal(shortName('a.pdf'), 'a.pdf');
  const long = 'x'.repeat(80);
  assert.equal(shortName(long), `${'x'.repeat(57)}…`);
  assert.equal(shortName(''), 'Dosya');
  assert.equal(shortName(null), 'Dosya');
});

test('rejectedNotice: adlarla tek satir; bos listede bos', () => {
  const err = 'Dosya çok büyük (en çok 25 MB)';
  assert.equal(rejectedNotice([{ name: 'buyuk.zip', error: err }]), `buyuk.zip gönderilemedi: ${err}`);
  assert.equal(
    rejectedNotice([{ name: 'a.zip', error: err }, { name: 'b.mp4', error: err }]),
    `a.zip, b.mp4 gönderilemedi: ${err}`,
  );
  // farkli hatalar: her biri kendi hatasiyla
  assert.equal(
    rejectedNotice([{ name: 'a.zip', error: 'X' }, { name: 'b.mp4', error: 'Y' }]),
    'a.zip gönderilemedi: X; b.mp4 gönderilemedi: Y',
  );
  assert.equal(rejectedNotice([]), '');
  assert.equal(rejectedNotice(null), '');
});

test('rejectedNotice: en cok 3 ad, kalani "ve N dosya daha"', () => {
  const err = 'Dosya çok büyük (en çok 25 MB)';
  const r = (n) => ({ name: n, error: err });
  assert.equal(
    rejectedNotice([r('a'), r('b'), r('c')]),
    `a, b, c gönderilemedi: ${err}`,
  );
  assert.equal(
    rejectedNotice([r('a'), r('b'), r('c'), r('d'), r('e')]),
    `a, b, c ve 2 dosya daha gönderilemedi: ${err}`,
  );
  assert.equal(
    rejectedNotice([{ name: 'a', error: 'X' }, { name: 'b', error: 'Y' }, { name: 'c', error: 'X' }, { name: 'd', error: 'Y' }]),
    'a gönderilemedi: X; b gönderilemedi: Y; c gönderilemedi: X; ve 1 dosya daha gönderilemedi',
  );
});

test('notSentNotice: neden baglanti koptu', () => {
  assert.equal(notSentNotice(2, 'connection'), '2 dosya gönderilmedi (bağlantı koptu).');
  assert.equal(notSentNotice(1, 'left'), '1 dosya gönderilmedi (sohbetten çıkıldı).');
  assert.equal(notSentNotice(1, 'baska'), '1 dosya gönderilmedi (sohbetten çıkıldı).');
  assert.equal(notSentNotice(0, 'connection'), '');
});

test('addNotice: ayni tur+metin ust uste dizilmez (eskisi kalkar, yenisi sona), en cok max', () => {
  const a = { id: 1, type: 'info', text: 'A' };
  const b = { id: 2, type: 'error', text: 'B' };
  assert.deepEqual(addNotice([a, b], { id: 3, type: 'info', text: 'A' }, 3), [b, { id: 3, type: 'info', text: 'A' }]);
  // ayni metin farkli tur: ikisi de kalir
  assert.deepEqual(addNotice([a], { id: 4, type: 'error', text: 'A' }, 3).map((n) => n.id), [1, 4]);
  // sinir
  const many = [1, 2, 3].map((id) => ({ id, type: 'info', text: String(id) }));
  assert.deepEqual(addNotice(many, { id: 9, type: 'info', text: 'x' }, 3).map((n) => n.id), [2, 3, 9]);
  // bozuk girdi
  assert.deepEqual(addNotice(null, b, 3), [b]);
  assert.deepEqual(addNotice([a], null, 3), [a]);
  assert.deepEqual(addNotice([a], { id: 5, type: 'info', text: '' }, 3), [a]);
});
