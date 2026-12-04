import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLEANED_NOTE,
  REMIND_MS,
  bannerText,
  waitingText,
  proposalFor,
  hasPendingTag,
  upsertProposal,
  shouldShowBanner,
  dismissProposal,
  readDismissals,
  writeDismissals,
  isCleaned,
  markCleaned,
  summaryLines,
  waitingNames,
  orphanText,
  SKIPPED_NOTE,
  noticeForUpdate,
  mergeSnapshot,
} from '../src/lib/cleanup.js';

const P = { id: 3, convKey: 'user:1:2', peerType: 'user', peerId: 2, status: 'open', fileCount: 4, totalBytes: 5 * 1024 * 1024, approvedCount: 1, requiredCount: 3, approvedByMe: false };

test('bannerText: dosya sayısı, boyut ve kural kelimesi kelimesine', () => {
  assert.equal(bannerText(P), '3 aydan eski 4 dosya (5 MB) temizlenecek. Tüm taraflar onaylayınca silinir.');
  assert.equal(bannerText({ ...P, fileCount: 1, totalBytes: 2048 }), '3 aydan eski 1 dosya (2 KB) temizlenecek. Tüm taraflar onaylayınca silinir.');
  assert.match(bannerText({ fileCount: 2 }), /^3 aydan eski 2 dosya temizlenecek/); // boyut yoksa parantez yok
  assert.equal(typeof bannerText(null), 'string');
});

test('waitingText: onayladıysam k/n bekleniyor', () => {
  assert.equal(waitingText({ ...P, approvedByMe: true }), 'Diğer tarafların onayı bekleniyor (1/3)');
  assert.equal(waitingText({ approvedCount: 'x', requiredCount: null }), 'Diğer tarafların onayı bekleniyor (0/0)');
});

test('proposalFor: yalnızca açık teklif ve aktif sohbetin karşısı eşleşir (tür + kimlik)', () => {
  const list = [P, { ...P, id: 4, peerType: 'group', peerId: 2 }, { ...P, id: 5, peerId: 9, status: 'done' }];
  assert.equal(proposalFor(list, { type: 'user', id: 2 }).id, 3);
  assert.equal(proposalFor(list, { type: 'group', id: 2 }).id, 4);
  assert.equal(proposalFor(list, { type: 'user', id: 9 }), null, 'kapalı teklif yok sayılır');
  assert.equal(proposalFor(list, null), null);
  assert.equal(proposalFor(null, { type: 'user', id: 2 }), null);
  assert.equal(proposalFor([null, 3, 'x'], { type: 'user', id: 2 }), null);
});

test('hasPendingTag: açık teklif var ve ben henüz onaylamadım', () => {
  assert.equal(hasPendingTag([P], 'user', 2), true);
  assert.equal(hasPendingTag([{ ...P, approvedByMe: true }], 'user', 2), false);
  assert.equal(hasPendingTag([P], 'group', 2), false);
  assert.equal(hasPendingTag([P], 'user', 7), false);
  assert.equal(hasPendingTag(undefined, 'user', 2), false);
});

test('upsertProposal: açık olan eklenir/güncellenir, kapanan listeden çıkar, bozuk girdi yok sayılır', () => {
  let list = upsertProposal([], P);
  assert.equal(list.length, 1);
  list = upsertProposal(list, { ...P, approvedCount: 2 });
  assert.equal(list.length, 1);
  assert.equal(list[0].approvedCount, 2);
  list = upsertProposal(list, { ...P, id: 8, peerId: 5 });
  assert.equal(list.length, 2);
  list = upsertProposal(list, { ...P, status: 'done' });
  assert.deepEqual(list.map((p) => p.id), [8]);
  assert.equal(upsertProposal(list, null), list);
  assert.equal(upsertProposal(list, { status: 'open' }), list);
  assert.deepEqual(upsertProposal(undefined, P), [P]);
});

test('shouldShowBanner: "Şimdi değil" 7 gün gizler, sonra yeniden hatırlatır; onayladıysam hep görünür (bekleniyor)', () => {
  const T = 1_000_000_000_000;
  assert.equal(shouldShowBanner(P, {}, T), true);
  const d = dismissProposal({}, 3, T);
  assert.equal(shouldShowBanner(P, d, T + 1000), false);
  assert.equal(shouldShowBanner(P, d, T + REMIND_MS - 1), false);
  assert.equal(shouldShowBanner(P, d, T + REMIND_MS), true);
  assert.equal(shouldShowBanner({ ...P, approvedByMe: true }, d, T + 1000), true);
  assert.equal(shouldShowBanner(null, {}, T), false);
  assert.equal(shouldShowBanner({ ...P, status: 'done' }, {}, T), false);
  // bozuk kayıt (gelecek tarih, metin) gizleme sayılmaz ya da güvenli taraf: gösterilir
  assert.equal(shouldShowBanner(P, { 3: 'x' }, T), true);
  assert.equal(shouldShowBanner(P, { 3: T + 10 * REMIND_MS }, T), true);
  assert.equal(REMIND_MS, 7 * 24 * 3600 * 1000);
});

test('readDismissals/writeDismissals: depolama bozuk, kapalı ya da atıyorsa çökmez', () => {
  const store = {};
  const ok = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  assert.deepEqual(readDismissals(ok), {});
  writeDismissals(ok, { 3: 5 });
  assert.deepEqual(readDismissals(ok), { 3: 5 });
  store['ipchat-cleanup-dismissed'] = '{bozuk';
  assert.deepEqual(readDismissals(ok), {});
  store['ipchat-cleanup-dismissed'] = '[1,2]';
  assert.deepEqual(readDismissals(ok), {});
  const throwing = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  assert.deepEqual(readDismissals(throwing), {});
  assert.doesNotThrow(() => writeDismissals(throwing, { 1: 1 }));
  assert.deepEqual(readDismissals(null), {});
  assert.doesNotThrow(() => writeDismissals(null, {}));
});

test('dismissProposal eski kayıtları 30 günden sonra atar (liste şişmez)', () => {
  const T = 1_000_000_000_000;
  const d = dismissProposal({ 1: T - 40 * 86400000, 2: T - 1000 }, 9, T);
  assert.deepEqual(Object.keys(d).sort(), ['2', '9']);
});

test('isCleaned / markCleaned', () => {
  assert.equal(isCleaned({ file_cleaned_at: '2026-12-03 12:00:00' }), true);
  assert.equal(isCleaned({ file_cleaned_at: null }), false);
  assert.equal(isCleaned({}), false);
  assert.equal(isCleaned(null), false);
  const state = { 'user:2': [{ id: 1 }, { id: 2 }], 'group:1': [{ id: 3 }, { id: 4 }] };
  const next = markCleaned(state, [2, 3], 'T');
  assert.equal(next['user:2'][1].file_cleaned_at, 'T');
  assert.equal(next['group:1'][0].file_cleaned_at, 'T');
  assert.equal(next['user:2'][0].file_cleaned_at, undefined);
  assert.equal(next['group:1'][1].file_cleaned_at, undefined);
  assert.equal(state['user:2'][1].file_cleaned_at, undefined, 'eski durum değişmez');
  assert.equal(markCleaned(state, [], 'T'), state);
  assert.equal(markCleaned(state, [99], 'T'), state);
  assert.equal(markCleaned(state, 'x', 'T'), state);
  assert.equal(markCleaned(null, [1], 'T'), null);
  assert.equal(CLEANED_NOTE, 'Dosya temizlendi');
});

test('yönetici özeti metinleri', () => {
  const s = { openCount: 2, reclaimBytes: 3 * 1024 * 1024, uploadsBytes: 10 * 1024 * 1024, orphans: { count: 4, bytes: 2048 } };
  const lines = summaryLines(s);
  assert.deepEqual(lines, [
    ['Bekleyen teklif', '2'],
    ['Geri kazanılacak', '3 MB'],
    ['Yükleme klasörü', '10 MB'],
    ['Sahipsiz dosya', '4 (2 KB)'],
  ]);
  assert.deepEqual(summaryLines(null), []);
  assert.equal(waitingNames([{ id: 1, username: 'ali', displayName: 'Ali Hoca' }, { id: 2, username: 'veli', displayName: null }]), 'Ali Hoca, veli');
  assert.equal(waitingNames(undefined), '');
  assert.equal(orphanText({ count: 0, bytes: 0 }), 'Silinecek sahipsiz dosya yok (yalnızca 7 günden eski ve hiçbir mesajda görünmeyen dosyalar sayılır; daha yeni dosyalar bekletilir).');
  assert.match(orphanText({ count: 2, bytes: 1024 }), /2 dosya \(1 KB\)/);
});

test('noticeForUpdate: yalnızca "skipped" görünümü bilgi üretir (dosya hâlâ kullanımda, silinmedi); diğerleri ve bozuk girdi null', () => {
  const n = noticeForUpdate({ id: 4, status: 'skipped', peerType: 'user', peerId: 9 });
  assert.deepEqual(n, { id: 4, peerType: 'user', peerId: 9, text: SKIPPED_NOTE });
  assert.match(SKIPPED_NOTE, /hâlâ kullanımda, silinmedi/);
  for (const bad of [{ id: 4, status: 'open' }, { id: 4, status: 'done' }, { status: 'skipped' }, null, 'x', undefined, []]) {
    assert.equal(noticeForUpdate(bad), null);
  }
});

test('mergeSnapshot: istek başladıktan sonra gelen daha yeni cleanup:updated, geç gelen eski listeyi ezmez', () => {
  const open = (id, extra = {}) => ({ id, status: 'open', approvedByMe: false, ...extra });
  // 1 numaralı teklif: liste yanıtı "onaylamadım" der, ama yanıt gelmeden "onayladım" güncellemesi işlenmişti.
  const current = [open(1, { approvedByMe: true })];
  const lastById = { 1: 5 };
  const out = mergeSnapshot(current, [open(1), open(2)], lastById, 4);
  assert.equal(out.find((p) => p.id === 1).approvedByMe, true, 'yeni güncelleme korunur');
  assert.ok(out.some((p) => p.id === 2), 'anlık görüntüdeki diğer teklif eklenir');
  // İstekten SONRA kapanan (listeden çıkarılmış) teklif, eski liste yanıtıyla geri gelmez.
  const closed = mergeSnapshot([], [open(3)], { 3: 7 }, 6);
  assert.deepEqual(closed, []);
  // İstekten sonra gelen yeni teklif, listede olmasa bile korunur.
  const added = mergeSnapshot([open(8)], [], { 8: 9 }, 6);
  assert.deepEqual(added.map((p) => p.id), [8]);
  // Güncelleme istekten ÖNCE geldiyse anlık görüntü geçerlidir.
  const stale = mergeSnapshot([open(1, { approvedByMe: true })], [open(1, { approvedByMe: false })], { 1: 3 }, 4);
  assert.equal(stale[0].approvedByMe, false);
  // Bozuk girdi atlanır; kapalı satırlar listeye girmez; sıra numaraya göre.
  const mixed = mergeSnapshot(null, [open(5), { id: 2, status: 'done' }, null, open(3)], {}, 0);
  assert.deepEqual(mixed.map((p) => p.id), [3, 5]);
  assert.deepEqual(mergeSnapshot([], 'x', {}, 0), []);
});
