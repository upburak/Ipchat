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

test('foldersBoundsFromConfig / withFoldersBounds: kayıt, bozuk değer ve görünür alana çekme', async () => {
  const { foldersBoundsFromConfig, withFoldersBounds, foldersWindowOptions: opts } = await import('../src/folders-window.js');
  assert.deepEqual(foldersBoundsFromConfig({}), { width: 960, height: 620, x: null, y: null });
  assert.deepEqual(foldersBoundsFromConfig({ foldersWindow: { x: 'a', y: 5.4, width: 10, height: 99999 } }), { width: 640, height: 4000, x: null, y: 5 });
  const next = withFoldersBounds({ theme: 'acik', foldersWindow: { x: 1 } }, { x: 10, y: 20, width: 800, height: 500 });
  assert.equal(next.theme, 'acik');
  assert.deepEqual(next.foldersWindow, { x: 10, y: 20, width: 800, height: 500 });
  // kayıtlı konum ekran dışındaysa görünür alana çekilir
  const o = opts('#000', { x: 5000, y: 5000, width: 800, height: 500 }, [{ x: 0, y: 0, width: 1920, height: 1080 }]);
  assert.ok(o.x + o.width <= 1920 && o.y + o.height <= 1080);
  assert.equal(o.width, 800);
});
