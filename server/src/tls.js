// Sunucu TLS sertifikası: kendinden imzalı, ilk açılışta üretilir (server-data/tls.key + tls.crt).
// Sertifika kimliğin parçası DEĞİLDİR (kimlik identity.key'dir): yok, bozuk, anahtarıyla uyuşmuyor ya da
// süresi yakınsa sessizce yeniden üretilir. İstemci her bağlanışta sertifikayı imzalı kimliğe bağlayarak
// yeniden doğrular (tasarım 2026-12-03-tls-ve-kanal-baglama §2.1, §2.2).
// Yalnızca node:* ve selfsigned içe aktarılır (db.js yok).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import selfsigned from 'selfsigned';

export const TLS_KEY_FILE = 'tls.key';
export const TLS_CERT_FILE = 'tls.crt';
// Sertifika dosyaları hazırlanamayınca (ör. disk dolu, klasöre yazılamıyor) sunucu bu kodla çıkar (79; kimlik
// hatasındaki 78'den ayrı). Masaüstü bunu "port meşgul"den ayırıp açıklama gösterir.
export const TLS_EXIT_CODE = 79;
// Sertifika ömrü bu kadar günden azsa yenilenir.
export const MIN_REMAINING_DAYS = 30;
const VALID_DAYS = 3650;
const DAY_MS = 24 * 3600 * 1000;

// Parmak izi: sertifikanın DER baytlarının SHA-256'sı, küçük harfli hex.
export function certFingerprint(certPem) {
  return crypto.createHash('sha256').update(new crypto.X509Certificate(certPem).raw).digest('hex');
}

// Diskteki çifti okur; kullanılabilir değilse null.
function readUsable(dir, now) {
  try {
    const key = fs.readFileSync(path.join(dir, TLS_KEY_FILE), 'utf8');
    const cert = fs.readFileSync(path.join(dir, TLS_CERT_FILE), 'utf8');
    const x509 = new crypto.X509Certificate(cert);
    if (!x509.checkPrivateKey(crypto.createPrivateKey(key))) return null;
    const remaining = new Date(x509.validTo).getTime() - now().getTime();
    if (!(remaining > MIN_REMAINING_DAYS * DAY_MS)) return null;
    if (new Date(x509.validFrom).getTime() > now().getTime() + DAY_MS) return null;
    return { key, cert, fingerprint: certFingerprint(cert) };
  } catch {
    return null;
  }
}

function writeAtomic(file, data, mode) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data, { mode });
  fs.renameSync(tmp, file);
}

function generate() {
  // Anahtarı node:crypto üretir (forge'un saf JS üretimi saniyelerce sürer); selfsigned yalnızca imzalar.
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'pkcs1', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  });
  const pems = selfsigned.generate([{ name: 'commonName', value: 'ipchat' }], {
    days: VALID_DAYS,
    keySize: 2048,
    algorithm: 'sha256',
    keyPair: { privateKey, publicKey },
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
      { name: 'extKeyUsage', serverAuth: true },
      {
        name: 'subjectAltName',
        altNames: [
          { type: 2, value: 'localhost' },
          { type: 7, ip: '127.0.0.1' },
        ],
      },
    ],
  });
  return { key: pems.private, cert: pems.cert };
}

export function loadOrCreateTls(dir, { now = () => new Date() } = {}) {
  const existing = readUsable(dir, now);
  if (existing) return { ...existing, regenerated: false };

  fs.mkdirSync(dir, { recursive: true });
  const { key, cert } = generate();
  // Önce anahtar, sonra sertifika: arada çökülürse bir sonraki açılış uyuşmazlığı görüp yeniden üretir.
  writeAtomic(path.join(dir, TLS_KEY_FILE), key, 0o600);
  writeAtomic(path.join(dir, TLS_CERT_FILE), cert, 0o644);
  return { key, cert, fingerprint: certFingerprint(cert), regenerated: true };
}
