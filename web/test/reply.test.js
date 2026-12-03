import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  UNAVAILABLE_TEXT,
  PREVIEW_MAX,
  canReply,
  replyPreviewText,
  makeReplyTarget,
  replyBarLabel,
  reconcileReply,
  replyIdFor,
  quoteView,
} from '../src/lib/reply.js';

const names = (id, fb) => (id === 2 ? 'Veli' : fb || '');

test('canReply: normal mesaj evet; system, bozuk ve id yok hayır', () => {
  assert.equal(canReply({ id: 5, kind: 'message', body: 'x' }), true);
  assert.equal(canReply({ id: 5, body: 'x' }), true); // eski sunucu kind göndermez
  assert.equal(canReply({ id: 5, kind: 'system', body: 'x' }), false);
  assert.equal(canReply({ body: 'x' }), false);
  assert.equal(canReply({ id: 'a' }), false);
  assert.equal(canReply(null), false);
  assert.equal(canReply('x'), false);
});

test('replyPreviewText: metin 140 kod noktasıyla kesilir, dosyada ad, boşta boş', () => {
  assert.equal(replyPreviewText({ body: 'merhaba' }), 'merhaba');
  const long = replyPreviewText({ body: '😀'.repeat(300) });
  assert.equal([...long].length, PREVIEW_MAX);
  assert.ok(long.endsWith('…'));
  assert.equal(replyPreviewText({ body: '', file_name: 'rapor.pdf' }), 'rapor.pdf');
  assert.equal(replyPreviewText({ body: 'ab\n  cd' }), 'ab cd');
  assert.equal(replyPreviewText({}), '');
  assert.equal(replyPreviewText(null), '');
});

test('makeReplyTarget: kimlik ve sohbet anahtarı taşır; system için null', () => {
  const id = { token: 't', userId: 1 };
  const t = makeReplyTarget({ id: 9, body: 'selam', sender_id: 2 }, { name: 'Veli', self: false, key: 'user:2', identity: id });
  assert.deepEqual(t, { id: 9, name: 'Veli', self: false, text: 'selam', fileName: '', key: 'user:2', identity: id });
  assert.equal(makeReplyTarget({ id: 9, kind: 'system' }, { name: 'x', key: 'k', identity: id }), null);
  const f = makeReplyTarget({ id: 3, file_name: 'a.pdf', file_url: '/uploads/x' }, { name: 'Veli', key: 'k', identity: id });
  assert.equal(f.fileName, 'a.pdf');
  assert.equal(f.text, 'a.pdf');
});

test('replyBarLabel: başkasına ve kendine', () => {
  assert.equal(replyBarLabel({ name: 'Veli', self: false }), 'Veli kişisine yanıt');
  assert.equal(replyBarLabel({ name: 'Ali', self: true }), 'Kendi mesajına yanıt');
  assert.equal(replyBarLabel(null), '');
});

test('reconcileReply: sohbet ya da oturum değişince düşer', () => {
  const id = { token: 't', userId: 1 };
  const t = { id: 9, key: 'user:2', identity: id };
  assert.equal(reconcileReply(t, 'user:2', { token: 't', userId: 1 }), t);
  assert.equal(reconcileReply(t, 'user:3', id), null);
  assert.equal(reconcileReply(t, 'user:2', { token: 'u', userId: 1 }), null);
  assert.equal(reconcileReply(t, 'user:2', { token: 't', userId: 2 }), null);
  assert.equal(reconcileReply(null, 'user:2', id), null);
});

test('replyIdFor: yalnızca ilk dosyaya', () => {
  assert.equal(replyIdFor({ id: 9 }, 1), 9);
  assert.equal(replyIdFor({ id: 9 }, 2), null);
  assert.equal(replyIdFor(null, 1), null);
});

test('quoteView: görünür, görünmez, bozuk, kendi mesajı', () => {
  const ctx = { selfId: 1, nameOf: names };
  assert.equal(quoteView({ id: 1 }, ctx), null);
  assert.equal(quoteView({ id: 1, reply: 'x' }, ctx), null);
  const ok = quoteView({ reply: { id: 4, senderId: 2, senderName: 'v', text: 'selam', fileName: null, unavailable: false } }, ctx);
  assert.deepEqual(ok, { id: 4, unavailable: false, clickable: true, name: 'Veli', text: 'selam', fileName: '', fileType: '' });
  const own = quoteView({ reply: { id: 4, senderId: 1, senderName: 'ali', text: 'x' } }, ctx);
  assert.equal(own.name, 'Sen');
  const gone = quoteView({ reply: { id: 4, unavailable: true } }, ctx);
  assert.deepEqual(gone, { id: 4, unavailable: true, clickable: false, name: '', text: UNAVAILABLE_TEXT, fileName: '', fileType: '' });
  const bad = quoteView({ reply: { text: 'içerik var ama id yok' } }, ctx);
  assert.equal(bad.unavailable, true);
  assert.ok(!JSON.stringify(bad).includes('içerik'));
  const file = quoteView({ reply: { id: 5, senderId: 2, senderName: 'v', text: null, fileName: 'a.pdf', fileType: 'application/pdf' } }, ctx);
  assert.equal(file.fileName, 'a.pdf');
  assert.equal(file.text, '');
  const deleted = quoteView({ reply: { id: 6, senderId: 99, senderName: 'Silinmiş kullanıcı', text: 'x' } }, ctx);
  assert.equal(deleted.name, 'Silinmiş kullanıcı');
});
