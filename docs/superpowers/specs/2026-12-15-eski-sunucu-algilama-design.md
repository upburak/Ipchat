# Eski sunucu algılama (ilk açılışta "bu bilgisayar sunucuydu")

Durum: kullanıcı isteğiyle "dene, olmazsa geri alırız" diye başlatıldı (15 Aralık 2026); kodlandı, gerçek bilgisayarda DENENMEDİ.

## Amaç
Sunucu bilgisayarında Ipchat kaldırılıp yeniden kurulunca ayar dosyası silinir, uygulama istemci gibi açılır; kullanıcı "Bu bilgisayar sunucu olsun"u kendisi bulmak zorunda kalır. Yeni kurulumda bu bilgisayarın daha önce sunucu olup olmadığı belirlenir ve kullanıcıya sorulur.

## İz (anahtar)
Ayrı bir anahtar dosyası YOK: sunucu kaldırılırken zaten korunan `server-data` klasörü iz sayılır (istemci kaldırınca `ipchat-desktop` tümüyle silinir, sunucuda yalnızca `server-data` kalır). İz = `<kullanıcı verisi>/server-data` içinde `identity.pub` ya da `ipchat.db` bulunması (sunucu ilk çalışınca ikisini de üretir). Klasör elle silinirse iz gider; uygulama normal kuruluma döner (zarar yok).

## Akış
`startApp` içinde, ağ taramasından (`connectToServer`) ÖNCE, şu üç koşul birlikteyse bir kez sorulur:
1. `serverMode` kapalı (zaten sunucu modundaysa soru yok),
2. `formerServerAnswered` kayıtlı değil,
3. iz var.

Pencere: "Bu bilgisayar daha önce sunucuydu." Düğmeler: **Sunucu olarak aç** / **İstemci olarak devam et** (varsayılan ve Esc = İstemci: yanlışlıkla ikinci sunucu açmak, sunucu açmayı unutmaktan pahalı; iz yolu metinde yazılı).
- Sunucu olarak aç: ikinci onay istenmeden `enableServerMode`; başarılıysa ağ taraması atlanır; başarısızsa hata penceresi ve normal akış.
- İstemci olarak devam et: normal akış (ağ taraması, bulunan sunucuya bağlanma önerisi).
- İki yanıtta da `formerServerAnswered: true` yazılır; bir daha sorulmaz (ayar dosyası silinirse yeniden sorulur).

İz yoksa hiçbir şey değişmez: normal kurulum, ağ taraması, bulunan sunucuya bağlanma bilgi ekranı, bulunamazsa "Bu bilgisayar sunucu olsun" düğmesi (mevcut davranış).

## Kapsam dışı
İlk kayıt olan hesabın otomatik yönetici olması sunucuda ayrıca ele alınır (bu özellik onu çözmez).
