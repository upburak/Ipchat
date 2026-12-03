import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canSearch,
  conversationParams,
  highlightParts,
  isLoaded,
  mergeResults,
  normalizeResponse,
  queryTokens,
  shouldApplyAround,
  shouldApplySearch,
  statusText,
  snippet,
} from '../src/lib/search.js';

const id = (token, userId) => ({ token, userId });

test('canSearch: kirpilmis 2..100 karakter', () => {
  assert.equal(canSearch('a'), false);
  assert.equal(canSearch(' a '), false);
  assert.equal(canSearch('ab'), true);
  assert.equal(canSearch('x'.repeat(100)), true);
  assert.equal(canSearch('x'.repeat(101)), false);
  assert.equal(canSearch(null), false);
  assert.equal(canSearch(42), false);
});

test('queryTokens katlar ve boler', () => {
  assert.deepEqual(queryTokens('  IŞIK  Ağaç '), ['isik', 'agac']);
  assert.deepEqual(queryTokens(undefined), []);
});

test('highlightParts: Turkce duyarli, ozgun harfler korunur', () => {
  const parts = highlightParts('Kapıdaki IŞIK yanıyor', 'isik');
  assert.deepEqual(parts, [
    { text: 'Kapıdaki ', match: false },
    { text: 'IŞIK', match: true },
    { text: ' yanıyor', match: false },
  ]);
  assert.equal(parts.map((p) => p.text).join(''), 'Kapıdaki IŞIK yanıyor');
});

test('highlightParts: birden cok sozcuk, ust uste binenler birlesir, eslesme yoksa tek parca', () => {
  assert.deepEqual(highlightParts('yarin sinav var', 'var sinav'), [
    { text: 'yarin ', match: false },
    { text: 'sinav', match: true },
    { text: ' ', match: false },
    { text: 'var', match: true },
  ]);
  assert.deepEqual(highlightParts('abc', 'zz'), [{ text: 'abc', match: false }]);
  assert.deepEqual(highlightParts('aaa', 'aa'), [{ text: 'aaa', match: true }]);
  assert.deepEqual(highlightParts('', 'ab'), []);
  assert.deepEqual(highlightParts(null, 'ab'), []);
  assert.deepEqual(highlightParts('abc', ''), [{ text: 'abc', match: false }]);
});

test('highlightParts: İ ve emoji ozgun metni bozmaz', () => {
  const parts = highlightParts('İstanbul 😀 ışık', 'istanbul');
  assert.equal(parts[0].text, 'İstanbul');
  assert.equal(parts[0].match, true);
  assert.equal(parts.map((p) => p.text).join(''), 'İstanbul 😀 ışık');
});

test('snippet: kisa metin aynen, uzun metinde eslesme cevresi', () => {
  assert.equal(snippet('kısa metin', 'metin'), 'kısa metin');
  const long = `${'a '.repeat(100)}HEDEF ${'b '.repeat(100)}`;
  const s = snippet(long, 'hedef', 40);
  assert.ok(s.includes('HEDEF'));
  assert.ok(s.startsWith('…') && s.endsWith('…'));
  assert.ok(Array.from(s).length <= 42);
  assert.equal(snippet(null, 'x'), '');
});

test('mergeResults: ayni id tekrar etmez, sira korunur', () => {
  const a = [{ id: 9 }, { id: 7 }];
  const out = mergeResults(a, [{ id: 7 }, { id: 5 }, null, { id: 3 }]);
  assert.deepEqual(out.map((m) => m.id), [9, 7, 5, 3]);
  assert.deepEqual(mergeResults(undefined, [{ id: 1 }]).map((m) => m.id), [1]);
  assert.deepEqual(mergeResults([{ id: 1 }], 'bozuk').map((m) => m.id), [1]);
});

test('normalizeResponse: bozuk yanit bos deger olur', () => {
  assert.deepEqual(normalizeResponse(null), { results: [], truncated: false, nextBefore: null });
  assert.deepEqual(normalizeResponse([{ id: 1 }]), { results: [], truncated: false, nextBefore: null });
  assert.deepEqual(normalizeResponse({ results: [{ id: 1 }, null], truncated: true, nextBefore: 5 }), {
    results: [{ id: 1 }],
    truncated: true,
    nextBefore: 5,
  });
  assert.equal(normalizeResponse({ results: [], nextBefore: '5' }).nextBefore, null);
});

test('conversationParams', () => {
  assert.deepEqual(conversationParams({ type: 'user', id: 3 }), { withUser: 3 });
  assert.deepEqual(conversationParams({ type: 'group', id: 4 }), { withGroup: 4 });
  assert.equal(conversationParams(null), null);
});

test('shouldApplySearch: oturum, sohbet ve sira ayni olmali', () => {
  const start = { identity: id('t1', 1), key: 'user:2', seq: 3 };
  assert.equal(shouldApplySearch(start, { ...start }), true);
  assert.equal(shouldApplySearch(start, { ...start, key: 'user:5' }), false);
  assert.equal(shouldApplySearch(start, { ...start, seq: 4 }), false);
  assert.equal(shouldApplySearch(start, { ...start, identity: id('t2', 1) }), false);
  assert.equal(shouldApplySearch(start, { ...start, identity: id('t1', 9) }), false);
  assert.equal(shouldApplySearch(start, null), false);
  assert.equal(shouldApplySearch(null, start), false);
});

test('isLoaded', () => {
  assert.equal(isLoaded([{ id: 1 }, { id: 2 }], 2), true);
  assert.equal(isLoaded([{ id: 1 }], 5), false);
  assert.equal(isLoaded(undefined, 1), false);
});

test('highlightParts: birlestirici isaret tabanindan ayrilmaz (NFD)', () => {
  const nfd = 'cafe\u0301 bar';
  const parts = highlightParts(nfd, 'cafe');
  assert.deepEqual(parts, [
    { text: 'cafe\u0301', match: true },
    { text: ' bar', match: false },
  ]);
  for (const p of parts) assert.doesNotMatch(p.text, /^\p{M}/u); // hicbir parca isaretle baslamaz
  assert.deepEqual(highlightParts('a\u0308b', 'b'), [
    { text: 'a\u0308', match: false },
    { text: 'b', match: true },
  ]);
});

test('shouldApplyAround: bilesen, istek sirasi ve oturum', () => {
  const base = { mounted: true, startSeq: 4, currentSeq: 4, startIdentity: id('t1', 1), currentIdentity: id('t1', 1) };
  assert.equal(shouldApplyAround(base), true);
  assert.equal(shouldApplyAround({ ...base, currentSeq: 5 }), false); // yuklu sonuca tiklandi / sohbet degisti
  assert.equal(shouldApplyAround({ ...base, mounted: false }), false);
  assert.equal(shouldApplyAround({ ...base, currentIdentity: id('t2', 1) }), false);
});

test('statusText: durum ve sonuc sayisi', () => {
  assert.equal(statusText({ state: 'idle', count: 0 }), '');
  assert.equal(statusText({ state: 'loading', count: 0 }), 'Aranıyor…');
  assert.equal(statusText({ state: 'done', count: 0, truncated: false }), 'Eşleşen mesaj yok.');
  assert.match(statusText({ state: 'done', count: 0, truncated: true }), /Daha eskilere/);
  assert.equal(statusText({ state: 'done', count: 3, hasMore: false }), '3 sonuç');
  assert.equal(statusText({ state: 'done', count: 20, hasMore: true }), '20+ sonuç');
});
