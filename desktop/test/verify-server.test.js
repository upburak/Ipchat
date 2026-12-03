import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { verifyServer } from '../src/verify-server.js';
import { loadOrCreateIdentity } from '../../server/src/identity.js';
import { loadOrCreateTls } from '../../server/src/tls.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-vs-'));
const NONCE = 'ab'.repeat(32);
const sendJson = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

// Gerçek node:https sunucusu (ephemeral port, kendinden imzalı sertifika). Her test kendi davranışını verir.
async function withTlsServer(tls, handler, fn) {
  const server = https.createServer({ key: tls.key, cert: tls.cert }, handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `https://127.0.0.1:${server.address().port}`;
  try {
    return await fn(url);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

async function withPlainServer(handler, fn) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    return await fn(url);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

// Yeni bir sertifika + kimlik; tests bunu doğru davranan sunucu olarak kullanır.
const makeHonest = () => ({ id: loadOrCreateIdentity(tmp()), tls: loadOrCreateTls(tmp()) });

// Gerçek sunucu modülüyle imzalanmış /api/identity yanıtı üretir.
function identityReply({ id, tls }, nonce) {
  return {
    app: 'ipchat',
    v: 2,
    tlsFingerprint: tls.fingerprint,
    publicKey: id.publicKey,
    fingerprint: id.fingerprint,
    signature: id.sign(nonce, tls.fingerprint),
  };
}

const honestHandler = (h) => (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/api/identity') return sendJson(res, 200, identityReply(h, u.searchParams.get('nonce')));
  if (u.pathname === '/api/health') return sendJson(res, 200, { ok: true, app: 'ipchat' });
  sendJson(res, 404, {});
};

const pinOf = (id) => ({ fingerprint: id.fingerprint, publicKey: id.publicKey });

test('known: sabit kimlik eşleşir; sonuç bağlantının TLS parmak izini taşır', async () => {
  const h = makeHonest();
  await withTlsServer(h.tls, honestHandler(h), async (url) => {
    const r = await verifyServer(url, pinOf(h.id), { nonce: NONCE });
    assert.deepEqual(r, {
      state: 'known',
      identity: { publicKey: h.id.publicKey, fingerprint: h.id.fingerprint },
      tlsFingerprint: h.tls.fingerprint,
    });
  });
});

test('new: hiçbir şey sabit değilken', async () => {
  const h = makeHonest();
  await withTlsServer(h.tls, honestHandler(h), async (url) => {
    const r = await verifyServer(url, undefined, { nonce: NONCE });
    assert.deepEqual(r, {
      state: 'new',
      identity: { publicKey: h.id.publicKey, fingerprint: h.id.fingerprint },
      tlsFingerprint: h.tls.fingerprint,
    });
  });
});

test('nonce verilmezse rastgele üretilir', async () => {
  const h = makeHonest();
  await withTlsServer(h.tls, honestHandler(h), async (url) => {
    assert.equal((await verifyServer(url, undefined)).state, 'new');
  });
});

test('changed: başka bir kimlik sabitliyken', async () => {
  const h = makeHonest();
  const other = loadOrCreateIdentity(tmp());
  await withTlsServer(h.tls, honestHandler(h), async (url) => {
    const r = await verifyServer(url, pinOf(other), { nonce: NONCE });
    assert.equal(r.state, 'changed');
    assert.equal(r.identity.fingerprint, h.id.fingerprint);
    assert.equal(r.tlsFingerprint, h.tls.fingerprint);
  });
});

// Araya giren: kendi sertifikasıyla TLS sonlandırır, kimlik sorusunu gerçek sunucuya OLDUĞU GİBİ iletir.
test('araya giren vekil: gerçek sunucunun geçerli yanıtını kendi sertifikasıyla iletir -> channel', async () => {
  const real = makeHonest();
  const attackerTls = loadOrCreateTls(tmp());
  await withTlsServer(real.tls, honestHandler(real), async (realUrl) => {
    const relay = (req, res) => {
      const fwd = https.get(realUrl + req.url, { rejectUnauthorized: false }, (up) => {
        res.writeHead(up.statusCode, up.headers);
        up.pipe(res);
      });
      fwd.on('error', () => res.destroy());
    };
    await withTlsServer(attackerTls, relay, async (attackerUrl) => {
      // Sabitlenmiş kimlik GERÇEK sunucununki: imza geçerli, yalnızca kanal başka.
      assert.deepEqual(await verifyServer(attackerUrl, pinOf(real.id), { nonce: NONCE }), { state: 'channel' });
      // Sabitleme yokken de (ilk bağlanış) kanal uyuşmazlığı yakalanır.
      assert.deepEqual(await verifyServer(attackerUrl, undefined, { nonce: NONCE }), { state: 'channel' });
    });
  });
});

test('araya giren yanıttaki tlsFingerprint alanını kendi sertifikasına çevirirse imza bozulur -> invalid', async () => {
  const real = makeHonest();
  const attackerTls = loadOrCreateTls(tmp());
  const forged = (req, res) => {
    const u = new URL(req.url, 'http://x');
    const reply = identityReply(real, u.searchParams.get('nonce'));
    sendJson(res, 200, { ...reply, tlsFingerprint: attackerTls.fingerprint });
  };
  await withTlsServer(attackerTls, forged, async (url) => {
    assert.deepEqual(await verifyServer(url, pinOf(real.id), { nonce: NONCE }), { state: 'invalid' });
  });
});

test('eski imza biçimi (v alanı yok, imza v1 metnine) kabul edilmez -> invalid', async () => {
  const h = makeHonest();
  const v1 = (req, res) => {
    const u = new URL(req.url, 'http://x');
    const { v, tlsFingerprint, ...rest } = identityReply(h, u.searchParams.get('nonce'));
    void v;
    void tlsFingerprint;
    sendJson(res, 200, rest);
  };
  await withTlsServer(h.tls, v1, async (url) => {
    assert.deepEqual(await verifyServer(url, undefined, { nonce: NONCE }), { state: 'invalid' });
  });
});

test('düz HTTP konuşan eski Ipchat sunucusu (http:// adresi) -> insecure', async () => {
  await withPlainServer(
    (req, res) => (req.url.startsWith('/api/health') ? sendJson(res, 200, { ok: true, app: 'ipchat' }) : sendJson(res, 404, {})),
    async (url) => {
      assert.deepEqual(await verifyServer(url, undefined, { nonce: NONCE }), { state: 'insecure' });
      assert.deepEqual(await verifyServer(url, { fingerprint: 'a'.repeat(64), publicKey: 'x' }, { nonce: NONCE }), { state: 'insecure' });
    }
  );
});

test('düz HTTP sunucusuna https:// ile gidilince (TLS el sıkışması patlar) -> insecure', async () => {
  await withPlainServer(
    (req, res) => (req.url.startsWith('/api/health') ? sendJson(res, 200, { ok: true, app: 'ipchat' }) : sendJson(res, 404, {})),
    async (url) => {
      const httpsUrl = url.replace('http:', 'https:');
      assert.deepEqual(await verifyServer(httpsUrl, undefined, { nonce: NONCE }), { state: 'insecure' });
    }
  );
});

test('düz HTTP konuşan ama Ipchat olmayan sunucu -> unreachable', async () => {
  await withPlainServer(
    (req, res) => sendJson(res, 200, { ok: true, app: 'baska' }),
    async (url) => {
      assert.deepEqual(await verifyServer(url, undefined, { nonce: NONCE }), { state: 'unreachable' });
      assert.deepEqual(await verifyServer(url.replace('http:', 'https:'), undefined, { nonce: NONCE }), { state: 'unreachable' });
    }
  );
});

test('kimlik ucu 404 veren HTTPS sunucusu (Ipchat değil) -> unreachable', async () => {
  const tls = loadOrCreateTls(tmp());
  await withTlsServer(tls, (req, res) => sendJson(res, 404, {}), async (url) => {
    assert.deepEqual(await verifyServer(url, undefined, { nonce: NONCE }), { state: 'unreachable' });
  });
});

test('başka nonce için imzalanmış yanıt (tekrar saldırısı) -> invalid', async () => {
  const h = makeHonest();
  const stale = identityReply(h, 'cd'.repeat(32));
  await withTlsServer(h.tls, (req, res) => sendJson(res, 200, stale), async (url) => {
    assert.deepEqual(await verifyServer(url, undefined, { nonce: NONCE }), { state: 'invalid' });
  });
});

test('json olmayan gövde -> invalid', async () => {
  const tls = loadOrCreateTls(tmp());
  await withTlsServer(tls, (req, res) => {
    res.writeHead(200);
    res.end('bu json degil');
  }, async (url) => {
    assert.deepEqual(await verifyServer(url, undefined, { nonce: NONCE }), { state: 'invalid' });
  });
});

test('400 -> invalid', async () => {
  const tls = loadOrCreateTls(tmp());
  await withTlsServer(tls, (req, res) => sendJson(res, 400, { error: 'nonce' }), async (url) => {
    assert.deepEqual(await verifyServer(url, undefined, { nonce: NONCE }), { state: 'invalid' });
  });
});

test('diğer durum kodları -> unreachable', async () => {
  const tls = loadOrCreateTls(tmp());
  await withTlsServer(tls, (req, res) => sendJson(res, 500, {}), async (url) => {
    assert.deepEqual(await verifyServer(url, undefined, { nonce: NONCE }), { state: 'unreachable' });
  });
});

test('1 MB gövde -> invalid ve hızlı döner (4 KB sınırı)', async () => {
  let written = 0;
  const tls = loadOrCreateTls(tmp());
  await withTlsServer(tls, (req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    const chunk = Buffer.alloc(16 * 1024, 0x61);
    const pump = () => {
      while (written < 1024 * 1024 && !res.destroyed) {
        written += chunk.length;
        if (!res.write(chunk)) return res.once('drain', pump);
      }
      if (!res.destroyed) res.end();
    };
    pump();
  }, async (url) => {
    const t0 = Date.now();
    assert.deepEqual(await verifyServer(url, undefined, { nonce: NONCE }), { state: 'invalid' });
    assert.ok(Date.now() - t0 < 1500, 'hizli donmeli');
  });
});

test('hiç yanıt vermeyen sunucu zaman aşımında -> unreachable', async () => {
  const tls = loadOrCreateTls(tmp());
  await withTlsServer(tls, () => {}, async (url) => {
    const t0 = Date.now();
    assert.deepEqual(await verifyServer(url, undefined, { nonce: NONCE, timeoutMs: 300 }), { state: 'unreachable' });
    assert.ok(Date.now() - t0 < 1500, 'zaman asimi isledi');
  });
});

test('gövdenin ortasında takılan sunucu zaman aşımında -> unreachable', async () => {
  const tls = loadOrCreateTls(tmp());
  await withTlsServer(tls, (req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.write('{"app":');
  }, async (url) => {
    const t0 = Date.now();
    assert.deepEqual(await verifyServer(url, undefined, { nonce: NONCE, timeoutMs: 300 }), { state: 'unreachable' });
    assert.ok(Date.now() - t0 < 1500, 'zaman asimi isledi');
  });
});

test('bağlantı reddi -> unreachable', async () => {
  const s = http.createServer();
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
  const port = s.address().port;
  await new Promise((resolve) => s.close(resolve));
  assert.deepEqual(await verifyServer(`https://127.0.0.1:${port}`, undefined, { nonce: NONCE }), { state: 'unreachable' });
  assert.deepEqual(await verifyServer(`http://127.0.0.1:${port}`, undefined, { nonce: NONCE }), { state: 'unreachable' });
});

test('düşman bir requestImpl ile asla hata fırlatmaz', async () => {
  const boom = async () => {
    throw new Error('patladi');
  };
  assert.deepEqual(await verifyServer('https://127.0.0.1:1', undefined, { requestImpl: boom }), { state: 'unreachable' });
});

test('geçersiz adres dizgisi -> unreachable (fırlatmaz)', async () => {
  for (const bad of ['', 'not a url', 'ftp://x', undefined, null, 42]) {
    assert.deepEqual(await verifyServer(bad, undefined, { nonce: NONCE }), { state: 'unreachable' }, String(bad));
  }
});

test('sertifika parmak izi eşi görüş: istemci imzalıyla DEĞİL bağlantıdan okuduğuyla karşılaştırır (requestImpl sahtesi)', async () => {
  const h = makeHonest();
  const reply = (nonce) => identityReply(h, nonce);
  const fake = (observed) => async (url) => {
    const nonce = new URL(url).searchParams.get('nonce');
    return { status: 200, body: JSON.stringify(reply(nonce)), peerFingerprint: observed };
  };
  const base = 'https://127.0.0.1:3000';
  assert.equal((await verifyServer(base, undefined, { nonce: NONCE, requestImpl: fake(h.tls.fingerprint) })).state, 'new');
  assert.deepEqual(await verifyServer(base, undefined, { nonce: NONCE, requestImpl: fake('0'.repeat(64)) }), { state: 'channel' });
  // Eş sertifika hiç okunamazsa güvenli yön: bağlanma.
  assert.notEqual((await verifyServer(base, undefined, { nonce: NONCE, requestImpl: fake('') })).state, 'new');
  assert.notEqual((await verifyServer(base, undefined, { nonce: NONCE, requestImpl: fake(undefined) })).state, 'new');
});
