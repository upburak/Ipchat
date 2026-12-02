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
