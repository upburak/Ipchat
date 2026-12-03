// Sunucu kimliğini ağdan doğrular: /api/identity'yi nonce ile sorar, imzayı denetler, bağlantının
// GERÇEKTEN sunduğu TLS sertifikasının parmak izini imzalıyla karşılaştırır (kanal bağlama) ve sonucu
// (varsa) sabitlenmiş kimlikle karşılaştırıp sınıflandırır. Tasarım: 2026-12-03-tls-ve-kanal-baglama §2.2.
// Sertifika kendinden imzalı olduğundan zincir doğrulaması KAPALIDIR; güven, imzalı parmak izi eşleşmesinden gelir.
// Yanıt gövdesi düşman girdi sayılır: sınırlı okunur, hiçbir durumda hata fırlatılmaz.
// resolve-server.js'ten içe aktarma yapılmaz (o dosya bunu içe aktaracak: döngü olur).
import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import { makeNonce, verifyIdentityReply } from './identity.js';

// Kimlik yanıtı ~400 bayttır; 4 KB fazlasıyla yeter, aşan gövde akışın ortasında kesilir.
const MAX_BODY_BYTES = 4096;
const DEFAULT_TIMEOUT_MS = 1500;

class TooLargeError extends Error {}

// Varsayılan taşıyıcı: tek GET. { status, body, peerFingerprint } döner (peerFingerprint yalnızca https'te).
// Sertifika hatası fırlatmaz (kendinden imzalı); eşin sertifikasının parmak izini okur.
function defaultRequest(url, { signal }) {
  return new Promise((resolve, reject) => {
    let u;
    try {
      u = new URL(url);
    } catch (err) {
      reject(err);
      return;
    }
    const secure = u.protocol === 'https:';
    if (!secure && u.protocol !== 'http:') {
      reject(new Error('Desteklenmeyen şema'));
      return;
    }
    const mod = secure ? https : http;
    const req = mod.request(
      {
        hostname: u.hostname.replace(/^\[|\]$/g, ''),
        port: u.port || (secure ? 443 : 80),
        path: u.pathname + u.search,
        method: 'GET',
        agent: false, // her doğrulama kendi bağlantısını kurar: eşin sertifikası gerçekten bu bağlantıdan okunur
        rejectUnauthorized: false,
        signal,
      },
      (res) => {
        let peerFingerprint = '';
        if (secure) {
          const raw = res.socket?.getPeerCertificate?.()?.raw;
          if (raw) peerFingerprint = crypto.createHash('sha256').update(raw).digest('hex');
        }
        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > MAX_BODY_BYTES) {
            // Önce reddet: destroy() 'aborted'ı eşzamanlı yayar ve o ilk reddi alırdı.
            reject(new TooLargeError());
            res.destroy();
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8'), peerFingerprint }));
        res.on('error', reject);
        res.on('aborted', () => reject(new Error('kesildi')));
      }
    );
    req.on('error', reject);
    req.end();
  });
}

// TLS el sıkışması "karşı taraf TLS konuşmuyor" diye patladı mı? (düz HTTP sunucusuna https ile gitmek)
const isNotTlsError = (err) =>
  typeof err?.code === 'string' && (err.code === 'EPROTO' || err.code.startsWith('ERR_SSL') || err.code === 'ECONNRESET');

// Düz HTTP üzerinden yalnızca /api/health sorulur: Ipchat ise "şifresiz eski sürüm" sayılır, başkaysa ulaşılamaz.
async function probeInsecure(httpBase, request, signal) {
  try {
    const res = await request(`${httpBase}/api/health`, { signal });
    if (res?.status !== 200 || typeof res.body !== 'string' || res.body.length > MAX_BODY_BYTES) return { state: 'unreachable' };
    const data = JSON.parse(res.body);
    return data !== null && typeof data === 'object' && data.app === 'ipchat' ? { state: 'insecure' } : { state: 'unreachable' };
  } catch {
    return { state: 'unreachable' };
  }
}

async function run(url, pinned, { request, nonce, signal }) {
  const base = String(url).replace(/\/+$/, '');
  let u;
  try {
    u = new URL(base);
  } catch {
    return { state: 'unreachable' };
  }
  if (u.protocol === 'http:') return probeInsecure(base, request, signal);
  if (u.protocol !== 'https:') return { state: 'unreachable' };

  let res;
  try {
    res = await request(`${base}/api/identity?nonce=${encodeURIComponent(nonce)}`, { signal });
  } catch (err) {
    // Aşırı büyük gövde geçersizdir; TLS konuşmayan eski sunucu şifresiz sayılır; gerisi ulaşılamaz.
    if (err instanceof TooLargeError) return { state: 'invalid' };
    if (isNotTlsError(err)) return probeInsecure(`http://${u.host}`, request, signal);
    throw err;
  }

  if (res?.status === 400) return { state: 'invalid' };
  if (res?.status !== 200) return { state: 'unreachable' };
  if (typeof res.body !== 'string' || res.body.length > MAX_BODY_BYTES) return { state: 'invalid' };

  let reply;
  try {
    reply = JSON.parse(res.body);
  } catch {
    return { state: 'invalid' };
  }

  const verified = verifyIdentityReply(reply, nonce, res.peerFingerprint);
  if (!verified.ok) return verified.reason === 'channel' ? { state: 'channel' } : { state: 'invalid' };

  const identity = { publicKey: verified.publicKey, fingerprint: verified.fingerprint };
  const tlsFingerprint = verified.tlsFingerprint;
  if (!pinned) return { state: 'new', identity, tlsFingerprint };
  return { state: pinned.fingerprint === identity.fingerprint ? 'known' : 'changed', identity, tlsFingerprint };
}

export async function verifyServer(url, pinned, opts = {}) {
  const request = opts.requestImpl ?? defaultRequest;
  const nonce = opts.nonce ?? makeNonce();
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  // Tüm istek (kimlik + olası health sorgusu + gövde okuma) tek bir süre sınırına bağlıdır.
  const controller = new AbortController();
  let timer;
  const timedOut = new Promise((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ state: 'unreachable' });
    }, timeoutMs);
  });

  try {
    const work = run(url, pinned, { request, nonce, signal: controller.signal }).catch(() => ({
      state: 'unreachable',
    }));
    return await Promise.race([work, timedOut]);
  } catch {
    return { state: 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}
