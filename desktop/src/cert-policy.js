// Sertifika güveni (saf mantık): masaüstü uygulaması kendinden imzalı sertifikayı yalnızca,
// verifyServer'ın imzalı kimlikle bağladığı parmak iziyle ve yalnızca doğrulanan host için kabul eder
// (Electron session.setCertificateVerifyProc; tasarım 2026-12-03-tls-ve-kanal-baglama §2.2).
// SINIR: Electron'un istek nesnesi portu taşımaz; karşılaştırma host + parmak izidir (port değil).
import crypto from 'node:crypto';

// Electron: 0 = sertifika geçerli, -2 = geçersiz (-3 = Chromium'un kendi sonucunu kullan; BİLEREK kullanılmaz).
export const ACCEPT = 0;
export const REJECT = -2;

const HEX64_RE = /^[0-9a-f]{64}$/;

// PEM'den DER SHA-256 (küçük hex); çözülemezse ''.
export function pemFingerprint(pem) {
  try {
    if (typeof pem !== 'string' || pem === '') return '';
    return crypto.createHash('sha256').update(new crypto.X509Certificate(pem).raw).digest('hex');
  } catch {
    return '';
  }
}

const normalizeHost = (h) => (typeof h === 'string' ? h.replace(/^\[|\]$/g, '').toLowerCase() : '');

export function createCertTrust() {
  // Aynı anda tek sunucu güvenilir: bağlanılan sunucu.
  let trusted = null; // { host, fingerprint }

  return {
    // url: https:// adresi; fingerprint: verifyServer'ın imzalı kimliğe bağladığı sertifika parmak izi.
    trust(url, fingerprint) {
      trusted = null;
      try {
        const u = new URL(url);
        if (u.protocol !== 'https:' || typeof fingerprint !== 'string' || !HEX64_RE.test(fingerprint)) return;
        trusted = { host: normalizeHost(u.hostname), fingerprint };
      } catch {
        /* geçersiz adres: hiçbir şey güvenilmez */
      }
    },
    clear() {
      trusted = null;
    },
    // session.setCertificateVerifyProc(trust.verifyProc)
    verifyProc(request, callback) {
      let result = REJECT;
      try {
        const host = normalizeHost(request?.hostname);
        const fp = pemFingerprint(request?.certificate?.data);
        if (trusted && host !== '' && host === trusted.host && fp !== '' && fp === trusted.fingerprint) result = ACCEPT;
      } catch {
        result = REJECT;
      }
      callback(result);
    },
  };
}
