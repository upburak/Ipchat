import { test } from 'node:test';
import assert from 'node:assert/strict';

// Depolama tumuyle kapaliyken (gizli pencere, engellenmis site verisi) uygulama acilmali:
// store.js modul yuklenirken ve yazarken localStorage atarsa bile hata firlatmaz.
test('store.js: localStorage her cagrida atsa da modul yuklenir, varsayilanlar bos, yazma atmaz', async () => {
  const boom = () => { throw new Error('SecurityError'); };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: boom });
  const { useStore } = await import('../src/state/store.js');
  const s = useStore.getState();
  assert.equal(s.serverUrl, '');
  assert.equal(s.deviceToken, '');
  assert.equal(s.rememberedUsername, '');
  useStore.getState().setServerUrl('http://x:3000');
  assert.equal(useStore.getState().serverUrl, 'http://x:3000', 'bellek durumu yine de guncellenir');
  useStore.getState().setDeviceToken('t', 'ali');
  assert.equal(useStore.getState().deviceToken, 't');
  useStore.getState().clearDevice();
  assert.equal(useStore.getState().deviceToken, '');
});

test('store.js: depolama varsa degerleri okur ve yazar (normal yol bozulmaz)', async () => {
  const data = {};
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } },
  });
  const mod = await import('../src/state/store.js?normal');
  mod.useStore.getState().setServerUrl('http://y:3000');
  assert.equal(data['ipchat.serverUrl'], 'http://y:3000');
});
