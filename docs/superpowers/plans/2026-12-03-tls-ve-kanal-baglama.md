# TLS, kanal bağlama ve tarayıcı engeli: uygulama planı

Tasarım: `docs/superpowers/specs/2026-12-03-tls-ve-kanal-baglama-design.md`. Kural: her adımda önce başarısız test (`node:test`), sonra en küçük kod, sonra ilgili süit. Her commit'te dosyalar tek tek eklenir.

## Adımlar

1. **Bağımlılık.** `selfsigned@2.4.1` (kesin sürüm) sunucuya ve masaüstüne (`desktop/package.json` sunucu bağımlılıklarını paketleme için yinelediğinden) eklenir; `package-lock.json` yalnızca bu eklemeyle güncellenir. Paketlemede `selfsigned` ve `node-forge`'un girdiği denetlenir.
2. **Sunucu `tls.js`.** `loadOrCreateTls(dir)`: `tls.key`/`tls.crt` yoksa, bozuksa, anahtarla uyuşmuyorsa ya da 30 günden az ömrü kaldıysa sessizce yeniden üretir (RSA 2048, 10 yıl, CN `ipchat`); `fingerprint` = DER SHA-256 hex. Testler: üretim, yeniden okuma (aynı parmak izi), bozuk dosya, uyuşmayan anahtar, süresi yakın, parmak izi biçimi, gerçek `node:https` + Socket.IO (wss) turu.
3. **Kimlik imzası v:2.** İmzalanan metin `ipchat-kimlik-v2:<nonce>:<kimlik parmak izi>:<tlsFingerprint>`; `/api/identity` yanıtı `v: 2` ve `tlsFingerprint` taşır. Testler: imza `tlsFingerprint`'i kapsar (alan değişince doğrulama bozulur), eski v1 imzası masaüstünde reddedilir.
4. **Tarayıcı engeli.** `server/src/browser-guard.js`: `IpchatDesktop/<sürüm>` UA ifadesi yoksa `/api/health` ve `/api/identity` dışında her şey 403 (HTML isteğine Türkçe sayfa); Socket.IO el sıkışması `allowRequest` ile. `IPCHAT_ALLOW_BROWSER=1` kapatır.
5. **Sunucu bağlantısı.** `index.js` varsayılan HTTPS (`IPCHAT_TLS=0` düz HTTP), UDP keşif yanıtına `tls: true`, geliştirme için `src/dev.js` (TLS kapalı + tarayıcıya izin). Testler: gerçek HTTPS sunucusu üzerinde tarayıcı engeli ve Socket.IO.
6. **Masaüstü doğrulayıcı.** `identity.js` v:2 imzayı doğrular; `verify-server.js` `node:https` ile bağlanır, `getPeerCertificate().raw` parmak izini imzalı `tlsFingerprint` ile karşılaştırır. Yeni durumlar: `channel` (parmak izi uyuşmuyor, bağlanılmaz), `insecure` (düz HTTP/eski sunucu). Testler: tanıdık/yeni/değişmiş, **araya giren vekil**, düz HTTP, eski imza biçimi.
7. **Masaüstü diğer parçalar.** `cert-policy.js` (`setCertificateVerifyProc` kararı; yalnızca doğrulanan host + parmak izi kabul), `user-agent.js`, `normalize-url.js` (`https://`; `http://` reddi), `server-host.js` (https), `discovery-client.js` (`tls` alanı), `resolve-server.js`/`connect-policy.js`/`identity-store.js` (`tls.crt` ile yerel sunucu), `connect.html` (iki yeni ekran), `main.js` bağlantısı.
8. **Mutasyon testleri.** Parmak izi karşılaştırması, imza kapsamı, UA denetimi ve `certificateVerifyProc` kararı tek tek bozulup testin kırıldığı görülür.
9. **Gerçek Electron duman testi** (`xvfb-run`): sunucu + uygulama açılır; UA ifadesi sunucuya ulaşır, yalnızca doğrulanan parmak iziyle sertifika kabul edilir. Olmazsa raporda "denenmedi".
10. **Paketleme denetimi, süitler, push.**

## Kapsam dışı

README ve CLAUDE.md bu işte değiştirilmez (belge turu `main`'e alındığında yapılır). `main`'e dokunulmaz.
