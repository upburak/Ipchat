import { test } from 'node:test';
import assert from 'node:assert/strict';
import { desktopUserAgent, UA_TOKEN } from '../src/user-agent.js';
import { isDesktopUserAgent } from '../../server/src/browser-guard.js';

const BASE = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) ipchat-desktop/0.6.9 Chrome/140 Electron/45.3.2 Safari/537.36';

test('belirteç sürümle eklenir ve sunucunun tarayıcı engeli bunu kabul eder', () => {
  const ua = desktopUserAgent(BASE, '0.7.0');
  assert.ok(ua.startsWith(BASE));
  assert.ok(ua.endsWith(' IpchatDesktop/0.7.0'));
  assert.equal(UA_TOKEN, 'IpchatDesktop');
  assert.equal(isDesktopUserAgent(ua), true);
  assert.equal(isDesktopUserAgent(BASE), false);
});

test('ikinci kez uygulanınca belirteç çoğalmaz', () => {
  const once = desktopUserAgent(BASE, '0.7.0');
  assert.equal(desktopUserAgent(once, '0.7.0'), once);
  assert.equal(desktopUserAgent(once, '0.8.0').match(/IpchatDesktop\//g).length, 1);
});

test('boş ya da bozuk taban UA ve sürüm güvenle ele alınır', () => {
  for (const base of [undefined, null, '', 5]) {
    assert.equal(isDesktopUserAgent(desktopUserAgent(base, '0.7.0')), true);
  }
  for (const v of [undefined, null, '', 'a b', '1.0\r\nX: y', 5]) {
    const ua = desktopUserAgent(BASE, v);
    assert.equal(isDesktopUserAgent(ua), true);
    assert.ok(!/[\r\n]/.test(ua));
  }
});
