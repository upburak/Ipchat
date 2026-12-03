// index.js'i gerçek süreç olarak çalıştırır: varsayılan HTTPS, tarayıcı engeli, kimlik imzası ve
// geliştirme bayrakları (IPCHAT_TLS=0, IPCHAT_ALLOW_BROWSER=1) uçtan uca denenir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { io as connect } from 'socket.io-client';
import { identityMessage } from '../src/identity.js';

const entry = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'index.js');
const DESKTOP_UA = 'Mozilla/5.0 Electron/45 IpchatDesktop/0.7.0';
const BROWSER_UA = 'Mozilla/5.0 Chrome/140 Safari/537.36';
const NONCE = 'ab'.repeat(32);

const freePort = () =>
  new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

async function withServer(env, fn, prepare) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-https-'));
  const web = fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-web-'));
  fs.writeFileSync(path.join(web, 'index.html'), '<html>ipchat arayüzü</html>');
  prepare?.(dir);
  const port = await freePort();
  const child = spawn(process.execPath, [entry], {
    env: {
      ...process.env,
      PORT: String(port),
      IPCHAT_DATA_DIR: dir,
      IPCHAT_WEB_DIST: web,
      IPCHAT_PARENT_PID: String(process.pid),
      IPCHAT_TLS: '',
      IPCHAT_ALLOW_BROWSER: '',
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('sunucu başlamadı: ' + out)), 20000);
    const tick = setInterval(() => {
      if (out.includes('calisiyor')) {
        clearTimeout(t);
        clearInterval(tick);
        resolve();
      }
    }, 50);
    child.on('exit', (c) => reject(new Error(`sunucu çıktı (${c}): ${out}`)));
  });
  try {
    await fn({ port, dir, out: () => out });
  } finally {
    child.kill();
    await new Promise((r) => child.once('exit', r));
  }
}

// node:https ile istek; sertifika doğrulaması kapalı, eşi gören parmak izini de döner.
function request(proto, port, pathname, headers = {}) {
  const mod = proto === 'https' ? https : http;
  return new Promise((resolve, reject) => {
    const req = mod.get({ host: '127.0.0.1', port, path: pathname, headers, rejectUnauthorized: false }, (res) => {
      // Parmak izi yanıt başlarken okunur: gövde bitince soket artık yoktur.
      const peer = proto === 'https' ? crypto.createHash('sha256').update(res.socket.getPeerCertificate().raw).digest('hex') : null;
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body, peer }));
    });
    req.on('error', reject);
  });
}

test('varsayılan: yalnızca HTTPS; düz HTTP isteği cevap almaz', async () => {
  await withServer({}, async ({ port, dir }) => {
    const h = await request('https', port, '/api/health');
    assert.equal(h.status, 200);
    assert.ok(fs.existsSync(path.join(dir, 'tls.crt')));
    await assert.rejects(request('http', port, '/api/health'));
  });
});

test('/api/identity: v2, imza ve bağlantının gerçekten sunduğu sertifikanın parmak izi tutarlı', async () => {
  await withServer({}, async ({ port }) => {
    const r = await request('https', port, `/api/identity?nonce=${NONCE}`, { 'user-agent': BROWSER_UA });
    assert.equal(r.status, 200);
    const body = JSON.parse(r.body);
    assert.equal(body.v, 2);
    assert.equal(body.tlsFingerprint, r.peer);
    const key = crypto.createPublicKey({ key: Buffer.from(body.publicKey, 'base64'), format: 'der', type: 'spki' });
    const ok = crypto.verify(
      null,
      Buffer.from(identityMessage(NONCE, body.fingerprint, body.tlsFingerprint)),
      key,
      Buffer.from(body.signature, 'base64')
    );
    assert.equal(ok, true);
  });
});

test('tarayıcı engeli: UA yoksa arayüz 403, UA varsa arayüz gelir; health açık', async () => {
  await withServer({}, async ({ port }) => {
    const blocked = await request('https', port, '/', { 'user-agent': BROWSER_UA, accept: 'text/html' });
    assert.equal(blocked.status, 403);
    assert.ok(blocked.body.includes('Ipchat yalnızca masaüstü uygulamasından açılır.'));
    const ok = await request('https', port, '/', { 'user-agent': DESKTOP_UA, accept: 'text/html' });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.includes('ipchat arayüzü'));
    assert.equal((await request('https', port, '/api/health', { 'user-agent': BROWSER_UA })).status, 200);
    assert.equal((await request('https', port, '/api/people', { 'user-agent': BROWSER_UA })).status, 403);
  });
});

test('Socket.IO wss: UA\'sız reddedilir, UA\'lı el sıkışma tamamlanır (kimlik doğrulaması yok, ama Yetkisiz yanıtı gelir)', async () => {
  await withServer({}, async ({ port }) => {
    const bad = connect(`https://127.0.0.1:${port}`, {
      transports: ['websocket'],
      rejectUnauthorized: false,
      extraHeaders: { 'user-agent': BROWSER_UA },
      reconnection: false,
    });
    const badErr = await new Promise((resolve) => {
      bad.on('connect_error', resolve);
      bad.on('connect', () => resolve(null));
    });
    bad.close();
    assert.ok(badErr);
    assert.notEqual(badErr.message, 'Yetkisiz', 'UA engeli, oturum denetiminden ÖNCE devreye girmeli');

    const good = connect(`https://127.0.0.1:${port}`, {
      transports: ['websocket'],
      rejectUnauthorized: false,
      extraHeaders: { 'user-agent': DESKTOP_UA },
      auth: { token: 'yok' },
      reconnection: false,
    });
    const goodErr = await new Promise((resolve) => {
      good.on('connect_error', resolve);
      good.on('connect', () => resolve(null));
    });
    good.close();
    assert.equal(goodErr?.message, 'Yetkisiz');
  });
});

test('IPCHAT_TLS=0 ve IPCHAT_ALLOW_BROWSER=1: düz HTTP, tarayıcı UA\'sı geçer, tlsFingerprint boş', async () => {
  await withServer({ IPCHAT_TLS: '0', IPCHAT_ALLOW_BROWSER: '1' }, async ({ port, dir }) => {
    const r = await request('http', port, '/', { 'user-agent': BROWSER_UA, accept: 'text/html' });
    assert.equal(r.status, 200);
    const id = JSON.parse((await request('http', port, `/api/identity?nonce=${NONCE}`)).body);
    assert.equal(id.tlsFingerprint, '');
    assert.equal(fs.existsSync(path.join(dir, 'tls.crt')), false, 'TLS kapalıyken sertifika üretilmez');
  });
});

test('IPCHAT_TLS=0 tek başına tarayıcı engelini kapatmaz', async () => {
  await withServer({ IPCHAT_TLS: '0' }, async ({ port }) => {
    assert.equal((await request('http', port, '/', { 'user-agent': BROWSER_UA })).status, 403);
  });
});

test('bozuk tls.crt ile açılış: sertifika sessizce yeniden üretilir, sunucu başlar', async () => {
  await withServer(
    {},
    async ({ port, dir }) => {
      const h = await request('https', port, '/api/health');
      assert.equal(h.status, 200);
      assert.ok(fs.readFileSync(path.join(dir, 'tls.crt'), 'utf8').includes('BEGIN CERTIFICATE'));
    },
    (dir) => {
      fs.writeFileSync(path.join(dir, 'tls.crt'), 'bozuk');
      fs.writeFileSync(path.join(dir, 'tls.key'), 'bozuk');
    }
  );
});
