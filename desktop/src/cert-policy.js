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

// rebind(url) -> verifyServer sonucu ({ state, tlsFingerprint }): verilirse, güvenilen host'un sertifikası
// ÇALIŞMA SIRASINDA değiştiğinde (sunucu yeniden başladı, tls.crt yenilendi) karar reddedilmek yerine
// kimlik yeniden doğrulanana kadar BEKLETİLİR. Neden: Chromium bir sertifika için verilen reddi önbelleğe
// alır ve aynı (sertifika, host) için sonradan kabul etmek uygulama yeniden başlayana kadar işe yaramaz
// (gerçek Electron 45'te ölçüldü; clearCache/clearAuthCache/closeAllConnections yetmedi). Bu yüzden
// geçerli sertifika asla, doğrulanmadan reddedilmemelidir.
export function createCertTrust({ rebind, retryMs = 500, deadlineMs = 15000 } = {}) {
  // Aynı anda tek sunucu güvenilir: bağlanılan sunucu.
  let trusted = null; // { url, host, fingerprint }

  // trusted nesnesi doğrulama sürerken değişirse (clear/trust) sonuç atılır.
  async function reverify(snapshot, fp) {
    const end = Date.now() + deadlineMs;
    for (;;) {
      let r;
      try {
        r = await rebind(snapshot.url);
      } catch {
        r = { state: 'unreachable' }; // geçici sayılır, süre dolana kadar yeniden denenir
      }
      if (trusted !== snapshot) return false;
      if (r?.state === 'known' && r.tlsFingerprint === fp) {
        snapshot.fingerprint = fp;
        return true;
      }
      if (r?.state !== 'unreachable') return false; // kesin ret: kimlik/sertifika uyuşmuyor
      if (Date.now() + retryMs >= end) return false;
      await new Promise((resolve) => setTimeout(resolve, retryMs));
    }
  }

  return {
    // url: https:// adresi; fingerprint: verifyServer'ın imzalı kimliğe bağladığı sertifika parmak izi.
    trust(url, fingerprint) {
      trusted = null;
      try {
        const u = new URL(url);
        if (u.protocol !== 'https:' || typeof fingerprint !== 'string' || !HEX64_RE.test(fingerprint)) return;
        trusted = { url, host: normalizeHost(u.hostname), fingerprint, inflight: new Map() }; // inflight: yeni parmak izi -> söz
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
      let pending = null;
      try {
        const host = normalizeHost(request?.hostname);
        const fp = pemFingerprint(request?.certificate?.data);
        if (trusted && host !== '' && host === trusted.host && fp !== '') {
          if (fp === trusted.fingerprint) result = ACCEPT;
          else if (typeof rebind === 'function') {
            const snapshot = trusted;
            if (!snapshot.inflight.has(fp)) {
              const p = reverify(snapshot, fp).catch(() => false).finally(() => snapshot.inflight.delete(fp));
              snapshot.inflight.set(fp, p);
            }
            pending = snapshot.inflight.get(fp);
          }
        }
      } catch {
        result = REJECT;
        pending = null;
      }
      if (pending) {
        pending.then((ok) => callback(ok ? ACCEPT : REJECT), () => callback(REJECT));
        return;
      }
      callback(result);
    },
  };
}
