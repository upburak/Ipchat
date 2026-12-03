import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';
import { loadOrCreateTls, certFingerprint, TLS_KEY_FILE, TLS_CERT_FILE } from '../src/tls.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-tls-'));
const HEX64 = /^[0-9a-f]{64}$/;
const DAY = 24 * 3600 * 1000;

test('ilk açılışta anahtar ve sertifika üretilir; parmak izi DER SHA-256 küçük hex', () => {
  const dir = tmp();
  const t = loadOrCreateTls(dir);
  assert.ok(fs.existsSync(path.join(dir, TLS_KEY_FILE)));
  assert.ok(fs.existsSync(path.join(dir, TLS_CERT_FILE)));
  assert.match(t.fingerprint, HEX64);
  const x509 = new crypto.X509Certificate(t.cert);
  assert.equal(t.fingerprint, crypto.createHash('sha256').update(x509.raw).digest('hex'));
  assert.equal(certFingerprint(t.cert), t.fingerprint);
  assert.match(x509.subject, /CN=ipchat/);
  assert.equal(x509.checkPrivateKey(crypto.createPrivateKey(t.key)), true);
  assert.equal(t.regenerated, true);
});

test('sertifika 10 yıl geçerli ve RSA 2048', () => {
  const t = loadOrCreateTls(tmp());
  const x509 = new crypto.X509Certificate(t.cert);
  const years = (new Date(x509.validTo) - new Date(x509.validFrom)) / (365.25 * DAY);
  assert.ok(years > 9.9 && years < 10.1, `süre ${years}`);
  assert.equal(x509.publicKey.asymmetricKeyType, 'rsa');
  assert.equal(x509.publicKey.asymmetricKeyDetails.modulusLength, 2048);
});

test('ikinci açılışta aynı sertifika okunur (yeniden üretilmez)', () => {
  const dir = tmp();
  const a = loadOrCreateTls(dir);
  const b = loadOrCreateTls(dir);
  assert.equal(b.fingerprint, a.fingerprint);
  assert.equal(b.regenerated, false);
});

test('bozuk sertifika dosyasında sessizce yeniden üretilir', () => {
  const dir = tmp();
  const a = loadOrCreateTls(dir);
  fs.writeFileSync(path.join(dir, TLS_CERT_FILE), 'bozuk');
  const b = loadOrCreateTls(dir);
  assert.notEqual(b.fingerprint, a.fingerprint);
  assert.equal(b.regenerated, true);
  assert.equal(loadOrCreateTls(dir).fingerprint, b.fingerprint);
});

test('eksik anahtar dosyasında yeniden üretilir', () => {
  const dir = tmp();
  const a = loadOrCreateTls(dir);
  fs.rmSync(path.join(dir, TLS_KEY_FILE));
  const b = loadOrCreateTls(dir);
  assert.notEqual(b.fingerprint, a.fingerprint);
});

test('anahtar sertifikayla uyuşmuyorsa yeniden üretilir', () => {
  const dirA = tmp();
  const dirB = tmp();
  const a = loadOrCreateTls(dirA);
  loadOrCreateTls(dirB);
  fs.copyFileSync(path.join(dirB, TLS_KEY_FILE), path.join(dirA, TLS_KEY_FILE));
  const c = loadOrCreateTls(dirA);
  assert.notEqual(c.fingerprint, a.fingerprint);
  assert.equal(new crypto.X509Certificate(c.cert).checkPrivateKey(crypto.createPrivateKey(c.key)), true);
});

test('süresi yakın (30 günden az) sertifika yeniden üretilir', () => {
  const dir = tmp();
  const a = loadOrCreateTls(dir);
  const validTo = new Date(new crypto.X509Certificate(a.cert).validTo).getTime();
  const b = loadOrCreateTls(dir, { now: () => new Date(validTo - 5 * DAY) });
  assert.notEqual(b.fingerprint, a.fingerprint);
  assert.equal(b.regenerated, true);
});

test('sınır: 31 gün kala korunur, 29 gün kala yeniden üretilir', () => {
  const dir = tmp();
  const a = loadOrCreateTls(dir);
  const validTo = new Date(new crypto.X509Certificate(a.cert).validTo).getTime();
  assert.equal(loadOrCreateTls(dir, { now: () => new Date(validTo - 31 * DAY) }).fingerprint, a.fingerprint);
  assert.notEqual(loadOrCreateTls(dir, { now: () => new Date(validTo - 29 * DAY) }).fingerprint, a.fingerprint);
});

test('anahtar dosyası yalnızca sahibine yazılır (0600; Windows dışı)', { skip: process.platform === 'win32' }, () => {
  const dir = tmp();
  loadOrCreateTls(dir);
  assert.equal(fs.statSync(path.join(dir, TLS_KEY_FILE)).mode & 0o077, 0);
});

test('üretilen sertifika gerçek HTTPS + Socket.IO (wss) turunu taşır; istemci parmak izini okur', async () => {
  const t = loadOrCreateTls(tmp());
  const server = https.createServer({ key: t.key, cert: t.cert }, (req, res) => res.end('selam'));
  const io = new Server(server);
  io.on('connection', (s) => s.on('ping2', (x, ack) => ack(`pong:${x}`)));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const seen = await new Promise((resolve, reject) => {
      https
        .get({ host: '127.0.0.1', port, rejectUnauthorized: false }, (res) => {
          const fp = crypto.createHash('sha256').update(res.socket.getPeerCertificate().raw).digest('hex');
          res.resume();
          res.on('end', () => resolve(fp));
        })
        .on('error', reject);
    });
    assert.equal(seen, t.fingerprint);

    const s = connect(`https://127.0.0.1:${port}`, { transports: ['websocket'], rejectUnauthorized: false });
    const reply = await new Promise((resolve, reject) => {
      s.on('connect_error', reject);
      s.on('connect', () => s.emit('ping2', 7, resolve));
    });
    assert.equal(reply, 'pong:7');
    s.disconnect();
  } finally {
    io.close();
    server.close();
  }
});

// Sertifika dosyaları yazılamazsa sunucu açıklayıcı mesajla ve ayrı çıkış koduyla durur
// (masaüstü bunu "port meşgul"den ayırır; kimlik hatasındaki 78 mantığıyla aynı).
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TLS_EXIT_CODE } from '../src/tls.js';

test('TLS çıkış kodu belgelenmiş 79 ve kimlik koduyla (78) çakışmaz', () => {
  assert.equal(TLS_EXIT_CODE, 79);
});

test('sertifika dosyası yazılamazsa sunucu TLS_EXIT_CODE ile ve açıklayıcı mesajla çıkar', async () => {
  const dir = tmp();
  // Yazılamayan hedef: tls.crt yerinde klasör var (root olarak çalışılsa da rename EISDIR verir).
  fs.mkdirSync(path.join(dir, TLS_CERT_FILE));
  const entry = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'index.js');
  const { code, stderr } = await new Promise((resolve) => {
    let stderr = '';
    const child = spawn(process.execPath, [entry], {
      env: { ...process.env, PORT: '0', IPCHAT_DATA_DIR: dir, IPCHAT_DB_PATH: '', IPCHAT_TLS: '' },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    child.stderr.on('data', (d) => (stderr += d));
    const timer = setTimeout(() => (child.kill(), resolve({ code: 'timeout', stderr })), 8000);
    child.on('exit', (c) => (clearTimeout(timer), resolve({ code: c, stderr })));
  });
  assert.equal(code, TLS_EXIT_CODE, stderr);
  assert.match(stderr, /sertifika/i);
});
