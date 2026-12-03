# Trafiğin şifrelenmesi (TLS), kanal bağlama ve tarayıcı girişinin engellenmesi (tasarım)

**Durum (3 Aralık 2026 sonu): kodlandı ve bağımsız incelemeden geçti (0.7.0); gerçek bilgisayarda DENENMEDİ.** Önceki durum: kullanıcı Seçenek A'yı seçti (3 Aralık 2026: "a seçeneği ile devam edelim; tarayıcıdan girişi engellemek kolaysa engelle; tehdit modeli işi düzgün yapmak, açık sorun olmasın") ve sonra "olabildiğince az onay iste, işi bitir" dedi. Aşağıdaki ayrıntılar uygulayıcı kararıdır. Kodlanmadı.

## 1. Amaç ve tehdit modeli
LAN'daki başka bir bilgisayarın (a) trafiği okumasını, (b) gerçek sunucuya soruyu iletip kendi giriş sayfasını göstermesini (0.6.0 "canlı aktarma" sınırı), (c) kullanıcıların uygulama yerine tarayıcıdan girmesini engellemek. Saldırgan ağdaki pasif/aktif bir bilgisayardır; sunucu bilgisayarının kendisini ele geçiren saldırgan kapsam dışıdır. "İşi düzgün yapmak" düzeyinde: açık bırakılan sorun listelenir.

## 2. Tasarım
### 2.1 Sunucu: TLS
- Sunucu **yalnızca HTTPS** dinler (aynı port 3000; güvenlik duvarı kuralları değişmez). Socket.IO aynı sunucu üzerindedir (wss).
- Sertifika kendinden imzalıdır, ilk açılışta üretilir: `server-data/tls.key`, `server-data/tls.crt` (RSA 2048, 10 yıl, CN `ipchat`). **Sertifika kimliğin parçası değildir**: yok/bozuk/süresi yakınsa sessizce yeniden üretilir (kimlik `identity.key` ile ayrıdır; istemci her bağlanışta sertifikayı kimliğe bağlayarak yeniden doğrular, §2.2). Üretim için `selfsigned` paketi (sunucu bağımlılığı, kesin sürüm 2.4.1).
- Sertifika parmak izi = DER'in SHA-256'sı (küçük harf hex).
- Geliştirme/test: `IPCHAT_TLS=0` ortam değişkeni düz HTTP'ye döner (`npm run dev` ve sunucu testleri bunu kullanır). Üretimde (masaüstü uygulaması) varsayılan TLS açıktır.

### 2.2 Kanal bağlama (imzalı parmak izi)
- `GET /api/identity?nonce=` yanıtı ve imzalanan metin **sertifika parmak izini de kapsar**: imzalanan = nonce + açık anahtar parmak izi + `tlsFingerprint`. Yanıtta `tlsFingerprint` alanı vardır. İmza biçimi sürümlenir (`v:2`); eski biçim kabul edilmez.
- İstemci (masaüstü ana süreci) `/api/identity`'ye TLS ile bağlanır (sertifika doğrulaması kapalı, çünkü kendinden imzalı), **bağlantının gerçekten sunduğu sertifikanın parmak izini** (`socket.getPeerCertificate`) okur ve imzalı `tlsFingerprint` ile karşılaştırır; imza sabitlenmiş (ya da ilk kez görülen) kimlik anahtarıyla doğrulanır. Eşleşmezse bağlanmaz. Bu, gerçek sunucuya soruyu **ileten** bir aracının kendi sertifikasıyla araya girmesini kapatır (araç, gerçek sunucunun imzasını başka sertifika için yeniden üretemez).
- Doğrulanan parmak izi o bağlantı oturumu için bellekte tutulur; Electron `session.setCertificateVerifyProc` yalnızca **o host:port için ve yalnızca o parmak iziyle** sertifikayı kabul eder, başka her sertifikayı reddeder (yeniden bağlanma ve Socket.IO dahil, aynı oturumdur). Sertifika yenilenirse ya da sunucu yeniden başlarsa istemci yeniden doğrular (mevcut 10 sn yeniden deneme / `did-fail-load` yolu).
- Sunucu modunda (kendi sunucusu): parmak izi doğrudan `server-data/tls.crt`'den okunur, kimlik `identity.pub`'dan (mevcut sorusuz doğrulama kuralı) ve ek olarak ağ üzerinden aynı imza denetimi yapılır.
- Kimlik yokken ilk bağlanış (TOFU, 0.6.0 kuralı) aynen kalır; fark yalnızca kanalın da bağlanmasıdır.

### 2.3 Düz HTTP sunucular
Yeni istemci, **düz HTTP** konuşan sunucuya (0.6.x ve eski) bağlanmaz: "Bu sunucu şifresiz (eski sürüm). Sunucu bilgisayarını da güncelle." ekranı (mevcut "eski sunucu" ayrımı genişletilir). Keşif (UDP) yanıtına `tls: true` eklenir; eski sunucular yanıtta yoktur. Tüm bilgisayarlar birlikte güncellenmelidir (README/Release notu).

### 2.4 Tarayıcıdan girişin engellenmesi
- Masaüstü uygulaması bütün isteklerine (oturum `userAgent`) `IpchatDesktop/<sürüm>` ifadesini ekler. Sunucu, `/api/health` ve `/api/identity` dışındaki **tüm** istekleri (web arayüzü, `/api/*`, `/uploads`, Socket.IO el sıkışması) bu ifade yoksa **403** ile reddeder; HTML istekleri için Türkçe bir sayfa gösterir: "Ipchat yalnızca masaüstü uygulamasından açılır." Geliştirme: `IPCHAT_ALLOW_BROWSER=1` ile kapanır (`npm run dev` ve testler).
- **Bu bir güvenlik sınırı değildir** (UA taklit edilebilir); amaç kullanıcıların yanlışlıkla tarayıcıdan girmesini önlemek. Gerçek koruma TLS + kanal bağlamadır. Ayrıca tarayıcı zaten kendinden imzalı sertifika uyarısı gösterir. README bunu açıkça yazar.

### 2.5 İstemci değişiklikleri
- `normalize-url.js`: şema yazılmadıysa `https://`; `http://` yazılırsa reddet (açıklayıcı mesaj). `server-host.js`, keşif, `LOCAL_URL`, `will-navigate`/`setWindowOpenHandler` korumaları `https` ile uyumlu; dış bağlantılar yine `shell.openExternal`.
- `connect.html` kimlik ekranları: yeni durumlar (sertifika/kanal uyuşmazlığı: "Bu sunucunun şifreleme anahtarı kimliğiyle uyuşmuyor; araya biri girmiş olabilir. Bağlanma." varsayılan Vazgeç; şifresiz eski sunucu). Tüm metinler Türkçe, `connect.html`/`welcome.html` tema kopyası kuralı değişmez.
- Çevrimiçi kanıt: pencere sertifika hatası sayfası hiç gösterilmez (reddedilen bağlantı `did-fail-load` ile bağlantı ekranına düşer, mevcut yol).

## 3. Testler (önce başarısız test)
- Sunucu: sertifika üretimi/yeniden okuma/bozuk dosyada yeniden üretim, parmak izi biçimi, gerçek HTTPS (`node:https`) + Socket.IO (wss) turu, `/api/identity` imzasının `tlsFingerprint`'i kapsadığı (parmak izi değiştirilmiş yanıt imzayı bozar), tarayıcı engeli (UA yok → 403 HTML sayfa, UA var → geçer, `/api/health` ve `/api/identity` muaf, Socket.IO el sıkışması, `IPCHAT_ALLOW_BROWSER=1`), `IPCHAT_TLS=0`.
- Masaüstü: doğrulayıcı gerçek TLS sunucusuna karşı: tanıdık/yeni/değişmiş kimlik, **araya giren aracı** (gerçek sunucuya `/api/identity` sorusunu ileten ama kendi sertifikasıyla TLS sonlandıran vekil → parmak izi uyuşmazlığı → reddedilir), düz HTTP sunucu reddi, eski imza biçimi reddi, `normalize-url`, keşifte `tls` alanı.
- Elektron: mümkünse xvfb altında gerçek Electron duman testi (sunucu + uygulama açılır, yalnızca doğrulanan parmak iziyle sertifika kabul edilir, UA ifadesi sunucuya ulaşır); mümkün değilse raporda "denenmedi".
- Playwright (Chromium): sunucuya tarayıcıdan UA'sız girişin 403 sayfası; UA'lı oturumun açılması.

## 4. Açık kalanlar / bilinen sınırlar (README'ye yazılır)
- İlk bağlanışta (TOFU) araya girilmişse sahte kimlik sabitlenir (0.6.0'dan beri bilinen sınır; kimlik parmak izinin elle karşılaştırılması bu işe girmez).
- Tarayıcı engeli taklit edilebilir (UA).
- Sunucu bilgisayarında `tls.key` ve `identity.key` yedekte bulunur; yedek korunmalı.
- Sertifika 10 yıl; uzun süre açık kalan sunucu yeniden başlayınca yeni sertifika üretilebilir (istemci yeniden doğrular, kullanıcıya görünmez).
- Tüm bilgisayarlar birlikte güncellenmeli; 0.6.x istemci + yeni sunucu ve 0.7 istemci + eski sunucu birbirine bağlanmaz.
- Yüklenen dosyalar ve veritabanı diskte şifrelenmez (kapsam dışı).
