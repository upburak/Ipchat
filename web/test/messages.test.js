import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSystemMessage, appendUnique, mergeHistory } from '../src/lib/messages.js';
import { shouldNotify } from '../src/lib/unread.js';

const sys = { id: 10, kind: 'system', sender_id: 2, recipient_type: 'group', recipient_id: 5, body: 'Ali grubun adını "X" yaptı' };

test('isSystemMessage: yalnizca kind === system; eski sunucu (kind yok) normal', () => {
  assert.equal(isSystemMessage(sys), true);
  assert.equal(isSystemMessage({ id: 1, kind: 'message' }), false);
  assert.equal(isSystemMessage({ id: 1 }), false);
  assert.equal(isSystemMessage(null), false);
});

test('shouldNotify: bilgi satiri hicbir durumda bildirim uretmez', () => {
  assert.equal(shouldNotify({ message: sys, myId: 1, activeKey: null, focused: false }), false);
  assert.equal(shouldNotify({ message: { ...sys, kind: undefined }, myId: 1, activeKey: null, focused: false }), true);
});

test('appendUnique: ayni id ikinci kez eklenmez (ayni dizi doner)', () => {
  const a = [{ id: 1 }, { id: 2 }];
  const b = appendUnique(a, { id: 3 });
  assert.deepEqual(b.map((m) => m.id), [1, 2, 3]);
  assert.equal(appendUnique(b, { id: 2 }), b);
  assert.deepEqual(appendUnique(undefined, { id: 1 }), [{ id: 1 }]);
});

test('mergeHistory: gecmis + gecmisten yeni canli mesajlar, tekrarsiz, siralı', () => {
  const history = [{ id: 4 }, { id: 5 }];
  const live = [{ id: 1 }, { id: 5 }, { id: 6 }]; // 1 eski (gecmiste yok sayilir), 5 tekrar, 6 yeni
  assert.deepEqual(mergeHistory(history, live).map((m) => m.id), [4, 5, 6]);
  assert.deepEqual(mergeHistory([], [{ id: 7 }]).map((m) => m.id), [7]);
  assert.deepEqual(mergeHistory(history, undefined).map((m) => m.id), [4, 5]);
  assert.deepEqual(mergeHistory(null, [{ id: 2 }]).map((m) => m.id), [2]);
});

import { shouldApplyHistory, emptySessionState } from '../src/lib/messages.js';

test('shouldApplyHistory: gecmis yalnizca istegi baslatan oturum hala aciksa uygulanir', () => {
  const a = { token: 't1', userId: 1 };
  assert.equal(shouldApplyHistory(a, { token: 't1', userId: 1 }), true);
  assert.equal(shouldApplyHistory(a, { token: '', userId: null }), false); // cikis yapildi
  assert.equal(shouldApplyHistory(a, { token: 't2', userId: 2 }), false); // baska hesap girdi
  assert.equal(shouldApplyHistory(a, { token: 't9', userId: 1 }), false); // ayni kisi, yeni oturum
  assert.equal(shouldApplyHistory({ token: '', userId: null }, { token: '', userId: null }), false);
  assert.equal(shouldApplyHistory(null, a), false);
});

test('emptySessionState: yeni oturum bos baslar (mesaj, grup, kisi, okunmamis, acik sohbet)', () => {
  const s = emptySessionState();
  assert.deepEqual(s.messages, {});
  assert.deepEqual(s.groups, []);
  assert.deepEqual(s.contacts, []);
  assert.deepEqual(s.presence, {});
  assert.deepEqual(s.unread, {});
  assert.equal(s.activeConversation, null);
  assert.equal(s.uploadInFlight, null);
  assert.equal(s.composerFocusRequest, s.composerFocusHandled);
  // Her cagri yeni nesne (paylasilan dizi/nesne degil)
  assert.notEqual(emptySessionState().messages, s.messages);
});

import { sameSession } from '../src/lib/messages.js';

test('sameSession: ilk liste/sayac yanitlari yalnizca istegi baslatan oturuma uygulanir', () => {
  const a = { token: 'tA', userId: 1 };
  assert.equal(sameSession(a, { token: 'tA', userId: 1 }), true);
  assert.equal(sameSession(a, { token: '', userId: null }), false); // A cikti
  assert.equal(sameSession(a, { token: 'tB', userId: 2 }), false); // B girdi
  assert.equal(sameSession(undefined, a), false);
});

test('emptySessionState: people (kapali/silinmis gonderenler) bos baslar', () => {
  const s = emptySessionState();
  assert.deepEqual(s.people, []);
  assert.notEqual(emptySessionState().people, s.people);
});

test('emptySessionState: temizlik teklifleri bos baslar (baska hesabin teklifi karismaz)', () => {
  const s = emptySessionState();
  assert.deepEqual(s.cleanupProposals, []);
  assert.notEqual(emptySessionState().cleanupProposals, s.cleanupProposals);
});

test('emptySessionState: temizlik sürüm sayacı, son güncelleme tablosu ve bilgi satırı sıfırlanır', () => {
  const s = emptySessionState();
  assert.equal(s.cleanupSeq, 0);
  assert.deepEqual(s.cleanupLast, {});
  assert.equal(s.cleanupNotice, null);
  assert.notEqual(emptySessionState().cleanupLast, s.cleanupLast);
});
