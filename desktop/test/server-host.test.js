import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import { fileURLToPath } from 'node:url';
import { startServerProcess, lanUrls } from '../src/server-host.js';
import { IDENTITY_EXIT_CODE } from '../src/identity.js';
import { loadOrCreateIdentity } from '../../server/src/identity.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const entry = path.join(here, '..', '..', 'server', 'src', 'index.js');

const DESKTOP_UA = 'Electron IpchatDesktop/0.7.0';
// Kendinden imzalı sertifikaya karşı HTTPS GET (zincir doğrulanmaz); yanıtı { status, text } döner.
function httpsGet(port, pathname, ua = DESKTOP_UA) {
  return new Promise((resolve, reject) => {
    https
      .get({ host: '127.0.0.1', port, path: pathname, rejectUnauthorized: false, agent: false, headers: { 'user-agent': ua } }, (res) => {
        let text = '';
        res.on('data', (d) => (text += d));
        res.on('end', () => resolve({ status: res.statusCode, text }));
      })
      .on('error', reject);
  });
}

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

test('starts the server with custom data dir and web dist, answers health, then stops', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-data-'));
  const webDist = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-web-'));
  fs.writeFileSync(path.join(webDist, 'index.html'), '<title>ozel-web</title>');
  const port = await freePort();

  const host = await startServerProcess({ execPath: process.execPath, entry, port, dataDir, webDist });
  try {
    const health = JSON.parse((await httpsGet(port, '/api/health')).text);
    assert.equal(health.app, 'ipchat');
    assert.ok(fs.existsSync(path.join(dataDir, 'ipchat.db')), 'veritabani dataDir icinde olusmali');
    assert.ok(fs.existsSync(path.join(dataDir, 'uploads')), 'uploads dataDir icinde olusmali');
    assert.match((await httpsGet(port, '/')).text, /ozel-web/);
  } finally {
    await host.stop();
  }
  await assert.rejects(httpsGet(port, '/api/health'));
});

test('sunucu modu ortamdaki geliştirme bayraklarını taşımaz: HTTPS açık, tarayıcı engeli açık', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-data-'));
  const webDist = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-web-'));
  fs.writeFileSync(path.join(webDist, 'index.html'), '<title>x</title>');
  const port = await freePort();
  const saved = { t: process.env.IPCHAT_TLS, b: process.env.IPCHAT_ALLOW_BROWSER };
  process.env.IPCHAT_TLS = '0';
  process.env.IPCHAT_ALLOW_BROWSER = '1';
  let host;
  try {
    host = await startServerProcess({ execPath: process.execPath, entry, port, dataDir, webDist });
    assert.equal((await httpsGet(port, '/api/health')).status, 200); // TLS=0 taşınsaydı HTTPS cevap vermezdi
    assert.equal((await httpsGet(port, '/', 'Mozilla/5.0 Chrome/140')).status, 403);
  } finally {
    await host?.stop();
    if (saved.t === undefined) delete process.env.IPCHAT_TLS;
    else process.env.IPCHAT_TLS = saved.t;
    if (saved.b === undefined) delete process.env.IPCHAT_ALLOW_BROWSER;
    else process.env.IPCHAT_ALLOW_BROWSER = saved.b;
  }
});

test('rejects when the server never becomes healthy', async () => {
  const port = await freePort();
  await assert.rejects(
    startServerProcess({ execPath: process.execPath, entry: '/yok/index.js', port, dataDir: os.tmpdir(), webDist: os.tmpdir(), timeoutMs: 1500 }),
    /başlatılamadı/
  );
});

test('rejects with the child exit code when the server exits before becoming healthy', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-data-'));
  const source = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-src-'));
  loadOrCreateIdentity(source);
  // Yarım geri yükleme: identity.pub var, identity.key yok -> sunucu kimlik hatasıyla durur.
  fs.copyFileSync(path.join(source, 'identity.pub'), path.join(dataDir, 'identity.pub'));
  const port = await freePort();
  await assert.rejects(
    startServerProcess({ execPath: process.execPath, entry, port, dataDir, webDist: os.tmpdir(), timeoutMs: 8000 }),
    (err) => {
      assert.match(err.message, /başlatılamadı/);
      assert.equal(err.exitCode, IDENTITY_EXIT_CODE);
      return true;
    }
  );
});

test('a start that times out carries no exit code', async () => {
  const port = await freePort();
  const hang = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-hang-')), 'hang.js');
  fs.writeFileSync(hang, 'setTimeout(() => {}, 60000);');
  await assert.rejects(
    startServerProcess({ execPath: process.execPath, entry: hang, port, dataDir: os.tmpdir(), webDist: os.tmpdir(), timeoutMs: 800 }),
    (err) => {
      assert.match(err.message, /başlatılamadı/);
      assert.equal(err.exitCode, undefined);
      return true;
    }
  );
});

test('lanUrls lists external IPv4 addresses with the port', () => {
  const ifaces = {
    en0: [{ family: 'IPv4', internal: false, address: '192.168.1.5', netmask: '255.255.255.0' }],
    lo0: [{ family: 'IPv4', internal: true, address: '127.0.0.1', netmask: '255.0.0.0' }],
    v6: [{ family: 'IPv6', internal: false, address: 'fe80::1', netmask: 'ffff::' }],
  };
  assert.deepEqual(lanUrls(3000, ifaces), ['https://192.168.1.5:3000']);
});

test('the server exits by itself when the parent process disappears', async () => {
  const { spawn } = await import('node:child_process');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-data-'));
  const port = await freePort();
  const fakeParent = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });
  const server = spawn(process.execPath, [entry], {
    env: { ...process.env, PORT: String(port), IPCHAT_DATA_DIR: dataDir, IPCHAT_PARENT_PID: String(fakeParent.pid) },
    stdio: 'ignore',
  });
  try {
    let up = false;
    for (let i = 0; i < 30 && !up; i++) {
      up = await httpsGet(port, '/api/health').then(() => true, () => false);
      if (!up) await new Promise((r) => setTimeout(r, 200));
    }
    assert.ok(up, 'sunucu acilmali');
    fakeParent.kill('SIGKILL');
    const exited = await Promise.race([
      new Promise((r) => server.once('exit', () => r(true))),
      new Promise((r) => setTimeout(() => r(false), 8000)),
    ]);
    assert.equal(exited, true, 'ebeveyn olunce sunucu kendiliginden kapanmali');
  } finally {
    server.kill();
    fakeParent.kill();
  }
});
