import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCertTrust, pemFingerprint, ACCEPT, REJECT } from '../src/cert-policy.js';
import { loadOrCreateTls } from '../../server/src/tls.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-cert-'));
const A = loadOrCreateTls(tmp());
const B = loadOrCreateTls(tmp());

// Electron'un setCertificateVerifyProc çağrısını taklit eder: (request, callback) -> sayı.
function ask(trust, hostname, tls) {
  let result;
  trust.verifyProc({ hostname, certificate: { data: tls.cert }, verificationResult: 'net::ERR_CERT_AUTHORITY_INVALID', errorCode: -202 }, (r) => {
    result = r;
  });
  return result;
}

test('sabitler: Electron 0 = kabul, -2 = reddet', () => {
  assert.equal(ACCEPT, 0);
  assert.equal(REJECT, -2);
});

test('pemFingerprint: DER SHA-256 küçük hex; bozuk girdide boş dize', () => {
  assert.equal(pemFingerprint(A.cert), A.fingerprint);
  for (const bad of [undefined, null, '', 'bozuk', 5, {}]) assert.equal(pemFingerprint(bad), '');
});

test('hiçbir şey güvenilmezken her sertifika reddedilir', () => {
  const t = createCertTrust();
  assert.equal(ask(t, '10.0.0.1', A), REJECT);
  assert.equal(ask(t, '127.0.0.1', B), REJECT);
});

test('doğrulanan host ve parmak iziyle sertifika kabul edilir', () => {
  const t = createCertTrust();
  t.trust('https://10.0.0.1:3000', A.fingerprint);
  assert.equal(ask(t, '10.0.0.1', A), ACCEPT);
});

test('aynı host ama BAŞKA sertifika (araya giren) reddedilir', () => {
  const t = createCertTrust();
  t.trust('https://10.0.0.1:3000', A.fingerprint);
  assert.equal(ask(t, '10.0.0.1', B), REJECT);
});

test('aynı sertifika ama başka host reddedilir', () => {
  const t = createCertTrust();
  t.trust('https://10.0.0.1:3000', A.fingerprint);
  assert.equal(ask(t, '10.0.0.2', A), REJECT);
  assert.equal(ask(t, 'evil.example', A), REJECT);
});

test('host karşılaştırması büyük/küçük harf duyarsız, IPv6 köşeli parantezi sorun olmaz', () => {
  const t = createCertTrust();
  t.trust('https://Sunucu-PC.local:3000', A.fingerprint);
  assert.equal(ask(t, 'sunucu-pc.LOCAL', A), ACCEPT);
  t.trust('https://[::1]:3000', A.fingerprint);
  assert.equal(ask(t, '::1', A), ACCEPT);
});

test('yeni güven eskisinin yerini alır (aynı anda tek sunucu)', () => {
  const t = createCertTrust();
  t.trust('https://10.0.0.1:3000', A.fingerprint);
  t.trust('https://10.0.0.2:3000', B.fingerprint);
  assert.equal(ask(t, '10.0.0.1', A), REJECT);
  assert.equal(ask(t, '10.0.0.2', B), ACCEPT);
});

test('clear() güveni siler', () => {
  const t = createCertTrust();
  t.trust('https://10.0.0.1:3000', A.fingerprint);
  t.clear();
  assert.equal(ask(t, '10.0.0.1', A), REJECT);
});

test('geçersiz güven girişleri (http adresi, bozuk parmak izi) hiçbir şeyi kabul ettirmez', () => {
  const t = createCertTrust();
  t.trust('http://10.0.0.1:3000', A.fingerprint);
  assert.equal(ask(t, '10.0.0.1', A), REJECT);
  for (const bad of ['', 'abc', A.fingerprint.toUpperCase(), undefined, null, 5]) {
    t.trust('https://10.0.0.1:3000', bad);
    assert.equal(ask(t, '10.0.0.1', A), REJECT, String(bad));
  }
  t.trust('bu bir adres değil', A.fingerprint);
  assert.equal(ask(t, '10.0.0.1', A), REJECT);
});

test('bozuk ya da eksik istek nesnesi reddedilir ve hata fırlatılmaz', () => {
  const t = createCertTrust();
  t.trust('https://10.0.0.1:3000', A.fingerprint);
  for (const req of [undefined, null, {}, { hostname: '10.0.0.1' }, { hostname: '10.0.0.1', certificate: {} }, { hostname: 5, certificate: { data: A.cert } }, { certificate: { data: A.cert } }]) {
    let r;
    assert.doesNotThrow(() => t.verifyProc(req, (x) => (r = x)));
    assert.equal(r, REJECT, JSON.stringify(req)?.slice(0, 60));
  }
});

test('Chromium kendi doğrulamasını başarılı bulsa bile (verificationResult OK) tanınmayan sertifika reddedilir', () => {
  const t = createCertTrust();
  let r;
  t.verifyProc({ hostname: 'example.com', certificate: { data: A.cert }, verificationResult: 'OK', errorCode: 0 }, (x) => (r = x));
  assert.equal(r, REJECT);
});

test('istek nesnesine erişirken istisna çıkarsa (düşman getter) sonuç REDDETTİR, kabul değil', () => {
  const t = createCertTrust();
  t.trust('https://10.0.0.1:3000', A.fingerprint);
  const hostile = {
    get hostname() {
      throw new Error('patladi');
    },
    certificate: { data: A.cert },
  };
  let r;
  assert.doesNotThrow(() => t.verifyProc(hostile, (x) => (r = x)));
  assert.equal(r, REJECT);
});

// --- Çalışma sırasında sertifika yenilenmesi (Chromium reddi önbelleğe alır: ret ASLA verilmemeli) ---
// Güvenilen host yeni bir sertifika sunarsa karar, kimlik yeniden doğrulanana kadar BEKLETİLİR.
function askAsync(trust, hostname, tls) {
  return new Promise((resolve) => {
    trust.verifyProc({ hostname, certificate: { data: tls.cert }, verificationResult: 'net::ERR_CERT_AUTHORITY_INVALID', errorCode: -202 }, resolve);
  });
}
const known = (tls) => ({ state: 'known', tlsFingerprint: tls.fingerprint });

test('sertifika yenilendi: kimlik yeniden doğrulanırsa (known + yeni parmak izi) kabul edilir ve güven güncellenir', async () => {
  const calls = [];
  const t = createCertTrust({ rebind: async (url) => (calls.push(url), known(B)) });
  t.trust('https://10.0.0.1:3000', A.fingerprint);
  assert.equal(await askAsync(t, '10.0.0.1', B), ACCEPT);
  assert.deepEqual(calls, ['https://10.0.0.1:3000']);
  // güven yeni parmak izine geçti: ikinci istek yeniden doğrulama gerektirmeden kabul, eskisi artık eşleşmez
  assert.equal(ask(t, '10.0.0.1', B), ACCEPT);
});

test('yeniden doğrulama başka parmak izi bildirirse (araya giren) reddedilir; güven değişmez', async () => {
  const C = loadOrCreateTls(tmp());
  const t = createCertTrust({ rebind: async () => known(A) });
  t.trust('https://10.0.0.1:3000', A.fingerprint);
  assert.equal(await askAsync(t, '10.0.0.1', C), REJECT);
  assert.equal(ask(t, '10.0.0.1', A), ACCEPT);
});

test('yeniden doğrulama known dışı sonuç verirse (changed/invalid/channel/new) hemen reddedilir', async () => {
  for (const state of ['changed', 'invalid', 'channel', 'new', 'insecure', 'garip']) {
    let n = 0;
    const t = createCertTrust({ rebind: async () => (n++, { state, tlsFingerprint: B.fingerprint }) });
    t.trust('https://10.0.0.1:3000', A.fingerprint);
    assert.equal(await askAsync(t, '10.0.0.1', B), REJECT, state);
    assert.equal(n, 1, state);
  }
});

test('sunucu geçici ulaşılamazsa (unreachable) reddetmeden yeniden dener; sonra bağlanırsa kabul edilir', async () => {
  let n = 0;
  const t = createCertTrust({ rebind: async () => (++n < 3 ? { state: 'unreachable' } : known(B)), retryMs: 1, deadlineMs: 2000 });
  t.trust('https://10.0.0.1:3000', A.fingerprint);
  assert.equal(await askAsync(t, '10.0.0.1', B), ACCEPT);
  assert.equal(n, 3);
});

test('sürekli ulaşılamazsa süre sonunda reddedilir', async () => {
  const t = createCertTrust({ rebind: async () => ({ state: 'unreachable' }), retryMs: 1, deadlineMs: 30 });
  t.trust('https://10.0.0.1:3000', A.fingerprint);
  assert.equal(await askAsync(t, '10.0.0.1', B), REJECT);
});

test('yeniden doğrulama sürerken güven kaldırılır/değişirse sonuç REDDETTİR', async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  const t = createCertTrust({ rebind: async () => (await gate, known(B)) });
  t.trust('https://10.0.0.1:3000', A.fingerprint);
  const p = askAsync(t, '10.0.0.1', B);
  t.clear();
  release();
  assert.equal(await p, REJECT);
});

test('rebind fırlatırsa reddedilir; başka host için rebind çağrılmaz', async () => {
  let n = 0;
  const t = createCertTrust({ rebind: async () => (n++, Promise.reject(new Error('x'))), retryMs: 1, deadlineMs: 20 });
  t.trust('https://10.0.0.1:3000', A.fingerprint);
  assert.equal(await askAsync(t, '10.0.0.1', B), REJECT);
  const before = n;
  assert.equal(await askAsync(t, '10.0.0.9', B), REJECT);
  assert.equal(n, before);
});

test('aynı yeni sertifika için eşzamanlı istekler tek yeniden doğrulamayı paylaşır', async () => {
  let n = 0;
  const t = createCertTrust({ rebind: async () => (n++, known(B)) });
  t.trust('https://10.0.0.1:3000', A.fingerprint);
  const r = await Promise.all([askAsync(t, '10.0.0.1', B), askAsync(t, '10.0.0.1', B), askAsync(t, '10.0.0.1', B)]);
  assert.deepEqual(r, [ACCEPT, ACCEPT, ACCEPT]);
  assert.equal(n, 1);
});

test('rebind verilmemişse (eski davranış) uyuşmayan sertifika eşzamanlı olarak reddedilir', () => {
  const t = createCertTrust();
  t.trust('https://10.0.0.1:3000', A.fingerprint);
  assert.equal(ask(t, '10.0.0.1', B), REJECT);
});
