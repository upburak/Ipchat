import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foldersWindowOptions, foldersWindowUrl } from '../src/folders-window.js';

test('foldersWindowUrl: sunucu adresine ?view=folders ekler, geçersizde null', () => {
  assert.equal(foldersWindowUrl('https://192.168.1.5:3000'), 'https://192.168.1.5:3000/?view=folders');
  assert.equal(foldersWindowUrl('https://192.168.1.5:3000/'), 'https://192.168.1.5:3000/?view=folders');
  assert.equal(foldersWindowUrl(null), null);
  assert.equal(foldersWindowUrl('javascript:alert(1)'), null);
  assert.equal(foldersWindowUrl('dosya yolu'), null);
});

test('foldersWindowOptions: yeniden boyutlanır, görev çubuğunda görünür, ilk boyanış rengi verilir', () => {
  const o = foldersWindowOptions('#0a1018');
  assert.equal(o.resizable, true);
  assert.equal(o.skipTaskbar, undefined);
  assert.equal(o.show, false);
  assert.equal(o.backgroundColor, '#0a1018');
  assert.ok(o.minWidth >= 600 && o.width >= o.minWidth);
  assert.equal(o.title, 'Ipchat Klasörler');
});

test('cleanFoldersSession: geçerli oturumu temizleyip döndürür, bozuk her şeyi reddeder', async () => {
  const { cleanFoldersSession } = await import('../src/folders-window.js');
  const ok = cleanFoldersSession({ token: 'abc', user: { id: 3, username: 'ali', isAdmin: true, displayName: 'Ali', extra: 'x' } });
  assert.deepEqual(ok, { token: 'abc', user: { id: 3, username: 'ali', isAdmin: true, displayName: 'Ali', title: null, avatarUrl: null } });
  for (const bad of [null, 'x', {}, { token: '', user: { id: 1, username: 'a' } }, { token: 'a'.repeat(513), user: { id: 1, username: 'a' } }, { token: 'a', user: { id: 0, username: 'a' } }, { token: 'a', user: { id: 1, username: '' } }, { token: 'a' }]) {
    assert.equal(cleanFoldersSession(bad), null);
  }
});
