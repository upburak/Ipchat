import { Router } from 'express';

// 64 küçük harfli hex karakter (32 bayt).
const NONCE_RE = /^[0-9a-f]{64}$/;

import { IDENTITY_VERSION } from '../identity.js';

// Sunucu kimliği ucu: istemci rastgele bir sınama değeri (nonce) yollar, sunucu bunu imzalar.
// İmza sunucunun TLS sertifikası parmak izini de kapsar (kanal bağlama, v:2). Düz HTTP geliştirme
// kipinde (IPCHAT_TLS=0) parmak izi boştur; masaüstü istemcisi böyle bir yanıtı zaten kabul etmez.
export function createIdentityRouter(identity, { tlsFingerprint = '' } = {}) {
  const router = Router();
  router.get('/identity', (req, res) => {
    const { nonce } = req.query;
    if (typeof nonce !== 'string' || !NONCE_RE.test(nonce)) {
      return res.status(400).json({ error: 'Geçersiz sınama değeri' });
    }
    res.json({
      app: 'ipchat',
      v: IDENTITY_VERSION,
      tlsFingerprint,
      publicKey: identity.publicKey,
      fingerprint: identity.fingerprint,
      signature: identity.sign(nonce, tlsFingerprint),
    });
  });
  return router;
}
