import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';
import { isDesktopUserAgent, browserGuard, engineAllowRequest, BLOCK_MESSAGE } from '../src/browser-guard.js';

const DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140 Electron/45.3.2 Safari/537.36 IpchatDesktop/0.7.0';
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36';

test('isDesktopUserAgent: yalnızca IpchatDesktop/<sürüm> ifadesini kabul eder', () => {
  assert.equal(isDesktopUserAgent(DESKTOP_UA), true);
  assert.equal(isDesktopUserAgent('IpchatDesktop/1.2.3'), true);
  assert.equal(isDesktopUserAgent(BROWSER_UA), false);
  assert.equal(isDesktopUserAgent(''), false);
  assert.equal(isDesktopUserAgent(undefined), false);
  assert.equal(isDesktopUserAgent(['IpchatDesktop/1']), false);
  assert.equal(isDesktopUserAgent('IpchatDesktop'), false);
  assert.equal(isDesktopUserAgent('IpchatDesktop/'), false);
  assert.equal(isDesktopUserAgent('XIpchatDesktop/1'), false);
  assert.equal(isDesktopUserAgent('ipchatdesktop/1'), false);
});

async function withApp({ allowBrowser = false } = {}, fn) {
  const app = express();
  app.use(browserGuard({ allowBrowser }));
  app.get('/api/health', (req, res) => res.json({ ok: true, app: 'ipchat' }));
  app.get('/api/identity', (req, res) => res.json({ app: 'ipchat' }));
  app.get('/api/secret', (req, res) => res.json({ gizli: 1 }));
  app.get('/uploads/x', (req, res) => res.send('dosya'));
  app.get('*', (req, res) => res.send('<html>arayüz</html>'));
  const server = http.createServer(app);
  const io = new Server(server, { allowRequest: engineAllowRequest({ allowBrowser }) });
  io.on('connection', (s) => s.on('ping2', (x, ack) => ack('pong')));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    io.close();
    server.close();
    server.closeAllConnections?.();
  }
}

const get = (base, path, headers = {}) => fetch(base + path, { headers });

test('UA yoksa arayüz isteği 403 ve Türkçe HTML sayfa', async () => {
  await withApp({}, async (base) => {
    const res = await get(base, '/', { accept: 'text/html', 'user-agent': BROWSER_UA });
    assert.equal(res.status, 403);
    assert.match(res.headers.get('content-type'), /text\/html/);
    const html = await res.text();
    assert.ok(html.includes(BLOCK_MESSAGE));
    assert.equal(BLOCK_MESSAGE, 'Ipchat yalnızca masaüstü uygulamasından açılır.');
    assert.ok(!html.includes('arayüz</html>'));
  });
});

test('UA yoksa API, yüklemeler ve rastgele yollar 403 (JSON istemcisine JSON hata)', async () => {
  await withApp({}, async (base) => {
    for (const p of ['/api/secret', '/uploads/x', '/herhangi/bir/yol']) {
      const res = await get(base, p, { 'user-agent': BROWSER_UA });
      assert.equal(res.status, 403, p);
    }
    const res = await get(base, '/api/secret', { accept: 'application/json', 'user-agent': BROWSER_UA });
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { error: BLOCK_MESSAGE });
  });
});

test('UA ifadesi varsa istek geçer', async () => {
  await withApp({}, async (base) => {
    for (const p of ['/', '/api/secret', '/uploads/x']) {
      const res = await get(base, p, { 'user-agent': DESKTOP_UA });
      assert.equal(res.status, 200, p);
    }
  });
});

test('/api/health ve /api/identity UA olmadan da açıktır (keşif ve kimlik doğrulama için)', async () => {
  await withApp({}, async (base) => {
    assert.equal((await get(base, '/api/health', { 'user-agent': BROWSER_UA })).status, 200);
    assert.equal((await get(base, '/api/identity?nonce=x', { 'user-agent': BROWSER_UA })).status, 200);
  });
});

test('muafiyet yalnızca tam yol içindir (önek, büyük harf ya da ek yol geçmez)', async () => {
  await withApp({}, async (base) => {
    for (const p of ['/api/health/x', '/api/healthz', '/api/identity/x', '/API/health', '//api/health']) {
      const res = await get(base, p, { 'user-agent': BROWSER_UA });
      assert.equal(res.status, 403, p);
    }
  });
});

test('IPCHAT_ALLOW_BROWSER karşılığı (allowBrowser) engeli kapatır', async () => {
  await withApp({ allowBrowser: true }, async (base) => {
    assert.equal((await get(base, '/api/secret', { 'user-agent': BROWSER_UA })).status, 200);
    assert.equal((await get(base, '/', { 'user-agent': BROWSER_UA })).status, 200);
  });
});

test('Socket.IO el sıkışması: UA yoksa reddedilir, UA varsa bağlanır', async () => {
  await withApp({}, async (base) => {
    const bad = connect(base, { transports: ['polling'], extraHeaders: { 'user-agent': BROWSER_UA }, reconnection: false });
    const err = await new Promise((resolve) => {
      bad.on('connect_error', resolve);
      bad.on('connect', () => resolve(null));
    });
    bad.close();
    assert.ok(err, 'tarayıcı UA ile bağlanmamalı');

    const ok = connect(base, { transports: ['websocket'], extraHeaders: { 'user-agent': DESKTOP_UA }, reconnection: false });
    const reply = await new Promise((resolve, reject) => {
      ok.on('connect_error', reject);
      ok.on('connect', () => ok.emit('ping2', 1, resolve));
    });
    assert.equal(reply, 'pong');
    ok.close();
  });
});

test('Socket.IO websocket yükseltmesi de UA ister', async () => {
  await withApp({}, async (base) => {
    const bad = connect(base, { transports: ['websocket'], extraHeaders: { 'user-agent': BROWSER_UA }, reconnection: false });
    const err = await new Promise((resolve) => {
      bad.on('connect_error', resolve);
      bad.on('connect', () => resolve(null));
    });
    bad.close();
    assert.ok(err);
  });
});

test('Socket.IO: allowBrowser açıkken tarayıcı UA bağlanır', async () => {
  await withApp({ allowBrowser: true }, async (base) => {
    const s = connect(base, { transports: ['websocket'], extraHeaders: { 'user-agent': BROWSER_UA }, reconnection: false });
    const reply = await new Promise((resolve, reject) => {
      s.on('connect_error', reject);
      s.on('connect', () => s.emit('ping2', 1, resolve));
    });
    assert.equal(reply, 'pong');
    s.close();
  });
});
