// Ajan bağlantısı için sertifika sabitleme: kendinden imzalı sertifika yalnızca beklenen SHA-256 parmak iziyle kabul edilir.
// Parmak izi, ana sürecin verifyServer ile imzalı kimliğe bağladığı değerdir (cert-policy ile aynı kaynak).
// Kontrol TLS el sıkışması biter bitmez, HTTP isteği (ve oturum belirteci) yazılmadan yapılır.
import crypto from 'node:crypto';
import https from 'node:https';

export function createPinnedAgent(getFingerprint) {
  class PinnedAgent extends https.Agent {
    createConnection(options, cb) {
      const sock = super.createConnection({ ...options, rejectUnauthorized: false }, cb);
      sock.once('secureConnect', () => {
        const raw = sock.getPeerCertificate()?.raw;
        const got = raw ? crypto.createHash('sha256').update(raw).digest('hex') : '';
        const want = getFingerprint();
        if (!want || got !== want) sock.destroy(new Error('Sunucu sertifikası beklenenle eşleşmedi'));
      });
      return sock;
    }
  }
  return new PinnedAgent();
}
