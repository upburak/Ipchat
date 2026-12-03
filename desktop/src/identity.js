// Sunucu kimliği doğrulayıcı (saf mantık): nonce üretir, parmak izi hesaplar,
// sunucunun /api/identity yanıtını doğrular. Yalnızca node:crypto kullanır.
// Yanıttaki her alan düşman girdi sayılır: hiçbir işlev hata fırlatmaz.
import crypto from 'node:crypto';

// Sunucudaki (server/src/identity.js) önekle birebir aynı olmalı. v2: imza TLS parmak izini de kapsar.
export const IDENTITY_PREFIX = 'ipchat-kimlik-v2:';
export const IDENTITY_VERSION = 2;

// İmzalanan metin; sunucudaki identityMessage ile birebir aynı (test denetler).
export function identityMessage(nonce, fingerprint, tlsFingerprint) {
  return `${IDENTITY_PREFIX}${nonce}:${fingerprint}:${tlsFingerprint}`;
}

// Sunucu süreci kimlik dosyasını okuyamayınca bu kodla çıkar; server/src/identity.js ile aynı olmalı
// (test denetler). Masaüstü sunucu kodunu çalışırken içe aktarmaz, sayıyı kendisi tutar.
export const IDENTITY_EXIT_CODE = 78;
// Sunucu sertifika dosyalarını (tls.key/tls.crt) hazırlayamayınca bu kodla çıkar; server/src/tls.js ile aynı (test denetler).
export const TLS_EXIT_CODE = 79;

// Anahtar ve imza için üst sınır: Ed25519 SPKI ~60, imza ~88 karakterdir.
const MAX_FIELD_LENGTH = 200;
const NONCE_RE = /^[0-9a-f]{64}$/;
const HEX64_RE = /^[0-9a-f]{64}$/;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

// 32 rastgele bayt -> 64 küçük harfli hex.
export function makeNonce() {
  return crypto.randomBytes(32).toString('hex');
}

// Parmak izi: SPKI DER baytlarının SHA-256'sı, küçük harfli hex (sunucuyla aynı).
// String olmayan girdi için hata fırlatmaz, boş string döner.
export function fingerprintOf(publicKeyB64) {
  try {
    if (typeof publicKeyB64 !== 'string') return '';
    return crypto.createHash('sha256').update(Buffer.from(publicKeyB64, 'base64')).digest('hex');
  } catch {
    return '';
  }
}

// Ekranda gösterilen kısa biçim: ilk 12 hex, büyük harf, 4'lü gruplar (A1B2-C3D4-E5F6).
export function shortFingerprint(fp) {
  try {
    if (typeof fp !== 'string') return '';
    const head = fp.slice(0, 12).toUpperCase();
    return head.match(/.{1,4}/g)?.join('-') ?? '';
  } catch {
    return '';
  }
}

const isBoundedString = (v) => typeof v === 'string' && v.length > 0 && v.length <= MAX_FIELD_LENGTH;

// observedTlsFingerprint: bu yanıtı getiren TLS bağlantısında sunucunun GERÇEKTEN sunduğu sertifikanın
// parmak izi (küçük hex). Yanıt, sunucunun imzaladığı tlsFingerprint ile bunun aynı olduğunu kanıtlamalıdır;
// imza geçerli ama sertifika başkasınınsa (soruyu gerçek sunucuya ileten araya giren) { ok:false, reason:'channel' }.
export function verifyIdentityReply(reply, nonce, observedTlsFingerprint) {
  try {
    if (typeof nonce !== 'string' || !NONCE_RE.test(nonce)) return { ok: false };
    if (typeof observedTlsFingerprint !== 'string' || !HEX64_RE.test(observedTlsFingerprint)) return { ok: false };
    if (reply === null || typeof reply !== 'object' || Array.isArray(reply)) return { ok: false };
    if (reply.app !== 'ipchat') return { ok: false };
    if (reply.v !== IDENTITY_VERSION) return { ok: false };

    const { publicKey, signature, fingerprint, tlsFingerprint } = reply;
    // Ayrıştırmadan önce tür ve uzunluk denetimi.
    if (!isBoundedString(publicKey) || !isBoundedString(signature)) return { ok: false };
    if (!BASE64_RE.test(publicKey) || !BASE64_RE.test(signature)) return { ok: false };
    if (typeof tlsFingerprint !== 'string' || !HEX64_RE.test(tlsFingerprint)) return { ok: false };

    const key = crypto.createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' });
    if (key.asymmetricKeyType !== 'ed25519') return { ok: false };

    const computed = fingerprintOf(publicKey);
    // Yanıt kendi parmak izini bildiriyorsa, anahtardan hesaplananla aynı olmalı.
    if (fingerprint !== undefined && fingerprint !== computed) return { ok: false };

    const valid = crypto.verify(
      null,
      Buffer.from(identityMessage(nonce, computed, tlsFingerprint)),
      key,
      Buffer.from(signature, 'base64')
    );
    if (valid !== true) return { ok: false };

    // İmza, sunucunun bu sertifika için konuştuğunu söylüyor; bağlantı başka sertifika sunuyorsa aracı vardır.
    if (tlsFingerprint !== observedTlsFingerprint) return { ok: false, reason: 'channel' };

    return { ok: true, publicKey, fingerprint: computed, tlsFingerprint };
  } catch {
    return { ok: false };
  }
}
