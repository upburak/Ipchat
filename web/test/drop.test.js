import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasFiles, dropTarget, dragDepth, NO_CHAT_NOTE } from '../src/lib/drop.js';

test('NO_CHAT_NOTE birebir', () => {
  assert.equal(NO_CHAT_NOTE, 'Dosya göndermek için önce bir sohbet aç.');
});

test('hasFiles: yalnizca dosya tasiyan surukleme', () => {
  assert.equal(hasFiles({ types: ['Files'] }), true);
  assert.equal(hasFiles({ types: ['text/plain', 'Files'] }), true);
  // DOMStringList benzeri (contains)
  assert.equal(hasFiles({ types: { contains: (t) => t === 'Files', length: 1 } }), true);
  assert.equal(hasFiles({ types: ['text/plain'] }), false);
  assert.equal(hasFiles({ types: [] }), false);
  for (const bad of [null, undefined, {}, { types: null }, 5]) assert.equal(hasFiles(bad), false, JSON.stringify(bad));
});

test('dropTarget: acik sohbet varsa ve Hesaplar kapaliysa sohbet; yoksa none', () => {
  const conv = { type: 'user', id: 2, name: 'Zeynep' };
  assert.equal(dropTarget({ activeConversation: conv, showAdmin: false }), 'chat');
  assert.equal(dropTarget({ activeConversation: conv, showAdmin: true }), 'none');
  assert.equal(dropTarget({ activeConversation: null, showAdmin: false }), 'none');
  assert.equal(dropTarget(null), 'none');
});

test('dragDepth: cocuk ogeler arasinda gezinmek ipucunu kapatmaz (titreme yok)', () => {
  let d = 0;
  d = dragDepth(d, 'dragenter'); // liste
  d = dragDepth(d, 'dragenter'); // kart (cocuk)
  d = dragDepth(d, 'dragleave'); // listeden ayrildi
  assert.equal(d, 1, 'hala pencerede');
  d = dragDepth(d, 'dragenter');
  d = dragDepth(d, 'dragleave');
  d = dragDepth(d, 'dragleave'); // pencereden cikti
  assert.equal(d, 0);
  // eksi olmaz
  assert.equal(dragDepth(0, 'dragleave'), 0);
  // birakma ve sifirlama
  assert.equal(dragDepth(3, 'drop'), 0);
  assert.equal(dragDepth(3, 'reset'), 0);
  // bilinmeyen olay ve bozuk girdi
  assert.equal(dragDepth(2, 'dragover'), 2);
  assert.equal(dragDepth(NaN, 'dragenter'), 1);
  assert.equal(dragDepth(-4, 'dragleave'), 0);
});
