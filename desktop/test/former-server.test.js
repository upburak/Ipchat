import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFormerServerEntries, shouldOfferFormerServer, formerServerPrompt, answeredConfig } from '../src/former-server.js';

test('identity.pub ya da ipchat.db varsa eski sunucu sayılır', () => {
  assert.equal(isFormerServerEntries(['identity.pub']), true);
  assert.equal(isFormerServerEntries(['uploads', 'ipchat.db']), true);
});

test('boş, okunamayan ya da ilgisiz klasör eski sunucu sayılmaz', () => {
  assert.equal(isFormerServerEntries([]), false);
  assert.equal(isFormerServerEntries(null), false);
  assert.equal(isFormerServerEntries(['uploads', 'baska.txt']), false);
});

test('iz varsa, sunucu modu kapalıysa ve daha önce yanıtlanmadıysa sorulur', () => {
  assert.equal(shouldOfferFormerServer({}, ['identity.pub']), true);
});

test('sunucu modu açıksa, yanıtlanmışsa ya da iz yoksa sorulmaz', () => {
  assert.equal(shouldOfferFormerServer({ serverMode: true }, ['identity.pub']), false);
  assert.equal(shouldOfferFormerServer({ formerServerAnswered: true }, ['identity.pub']), false);
  assert.equal(shouldOfferFormerServer({}, null), false);
  assert.equal(shouldOfferFormerServer(undefined, ['identity.pub']), true);
});

test('pencere: iki düğme, varsayılan ve Esc İstemci, klasör yolu metinde', () => {
  const p = formerServerPrompt('/x/server-data');
  assert.deepEqual(p.buttons, ['Sunucu olarak aç', 'İstemci olarak devam et']);
  assert.equal(p.defaultId, 1);
  assert.equal(p.cancelId, 1);
  assert.match(p.message, /daha önce sunucuydu/);
  assert.match(p.detail, /\/x\/server-data/);
});

test('answeredConfig girdiyi değiştirmeden işaret ekler', () => {
  const cfg = { theme: 'koyu' };
  assert.deepEqual(answeredConfig(cfg), { theme: 'koyu', formerServerAnswered: true });
  assert.deepEqual(cfg, { theme: 'koyu' });
});
