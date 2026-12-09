# Ipchat: Kullanıcı durumu ve bildirim anahtarı (küçük tasarım)

Tarih: 2026-12-09
Durum: kodlandı (9 Aralık 2026), 0.9.0 ile `main`'e alındı; testler geçti (sunucu 346, web 293, masaüstü 407); gerçek Windows/Mac'te ve gerçek sunucuya karşı arayüz DENENMEDİ; bağımsız inceleme yapılmadı.

## Amaç
Çevrimiçi/çevrimdışı göstergesinin yanına kullanıcının kendi seçtiği durum (okulda, derste, toplantıda…) ve isteğe bağlı kısa özel yazı eklenir. Masaüstünde bildirimler tek anahtarla kapatılıp açılır.

## Kullanıcı kararları
- Hazır durumlar: **Çevrimiçi (varsayılan), Okulda, Derste, Toplantıda, Dışarıda, Meşgul.** ("Uyuyor" şakaydı, yok.) Liste sabittir.
- Kısa **özel yazı** olabilir (örn. "14:00'te dönerim").
- **Gün değişince durum ve yazı otomatik silinir, varsayılana (Çevrimiçi) dönülür.**
- Bildirimler aç/kapat olabilir.

## Kararlarım (itiraz edilmezse geçerli)
- Durum yalnızca **çevrimiçi** kullanıcıda gösterilir; çevrimdışıysa boş halka kalır, durum görünmez.
- Her durumun rengi **ve** simgesi vardır (yalnız renkle ayrım yok). Renkler yalnızca `web/src/style.css` belirteç bloklarında tanımlanır (11 tema), yeni belirteçler `--status-okulda`, `--status-derste`, `--status-toplantida`, `--status-disarida`, `--status-mesgul`; yüzeye karşı ≥3:1 kontrast testle denetlenir.
- Bildirim anahtarı yalnızca masaüstü bildirimini susturur; kişi satırı noktası, tepsi/Dock rozeti ve başlıktaki sayı çalışmaya devam eder (mesaj kaçmaz). Ayar o bilgisayara özeldir (`config.json`), süre yoktur, kapalıyken tepsi ipucu ve menüde bu belli olur.
- "Gün": sunucu bilgisayarının yerel saatine göre gece yarısı.

## Sözleşme (üç parça bu sözleşmeye uyar)

**Anahtarlar:** `cevrimici` (varsayılan; saklanmaz, NULL), `okulda`, `derste`, `toplantida`, `disarida`, `mesgul`. Özel yazı en çok 40 kod noktası; denetim/biçim karakterleri atılır, boşluklar kırpılır, boşsa yok sayılır.

**Sunucu**
- `users` tablosuna göçle `status_key TEXT`, `status_text TEXT`, `status_day TEXT` (YYYY-MM-DD, yerel gün). Mevcut veri korunur.
- `PUT /api/profile/status` (giriş gerekir), gövde `{ key, text }`; geçersiz anahtar 400. Yanıt `{ statusKey, statusText }` (`statusKey` `'cevrimici'` ya da diğerleri; `statusText` string, boş olabilir). `cevrimici` seçmek durumu temizler.
- **Etkin durum:** saklanan `status_day` bugüne eşit değilse varsayılandır (okumada hesaplanır).
- `GET /api/me` de kendi etkin `statusKey`/`statusText` değerini döner (yeniden açınca kendi durumum görünsün).
- Kişi listesi uçları (`/api/people` ve istemcinin kullanıcıları çektiği uç/olay hangisiyse) her kullanıcı için `statusKey` ve `statusText` (etkin) döner.
- Değişince `io.emit('user:status', { userId, statusKey, statusText })` (yalnızca etkin sonuç).
- Gece yarısı zamanlayıcısı: saklı durumları temizler ve değişen herkes için `user:status` yayar. Silinmiş (`status='deleted'`) kullanıcı durum taşımaz.

**Web**
- Kenar çubuğu başlığında Durum menüsü (ThemeMenu gibi, klavye erişimli): altı seçenek + özel yazı alanı + Kaydet; seçilen durum ve yazı kendi satırında görünür.
- Kişi satırında çevrimiçi noktasının yanında durum simgesi (renk + simge), yazı `title`/`aria-label` ve satırda kısa gösterim; çevrimdışıysa gösterilmez. `user:status` canlı işlenir; yeniden bağlanınca liste yeniden çekilir; her asenkron yanıt kimlik korumalı (`sameSession`).
- Gece yarısı sonrası sunucu olayı gelir; ek olarak istemci açılışta/yeniden bağlanmada etkin durumu sunucudan alır.
- Masaüstü köprüsü varsa (`window.ipchat.getNotificationsMuted()` → boolean, `setNotificationsMuted(bool)` → `{ ok }`) menüde "Bildirimleri kapat/aç" anahtarı; köprü yoksa anahtar gösterilmez.

**Masaüstü**
- `config.json` alanı `notificationsMuted` (boolean, varsayılan false; bozuk değer false).
- IPC `notifications:getMuted` / `notifications:setMuted`, gönderen denetimli (`isThemeSender` gibi yalnızca bağlı sunucu sayfası), `preload.cjs` köprüsü `getNotificationsMuted` / `setNotificationsMuted`.
- Kapalıyken `app:notify` bildirimi göstermez (rozet ve diğer her şey sürer); tepsi menüsünde işaretli "Bildirimleri kapat" kutusu, kapalıyken tepsi ipucunda "bildirimler kapalı".

## Kapsam dışı
Süreli otomatik dönüş (gün sonu dışında), "Rahatsız etme" ile bildirimin durumdan otomatik kapanması, durum geçmişi, yönetici tarafından durum atama.

## Sınırlar
Eski istemci + yeni sunucu durumu görmez (zararsız); yeni istemci + eski sunucu durum menüsünde hata alır; önce sunucu güncellenmeli.
