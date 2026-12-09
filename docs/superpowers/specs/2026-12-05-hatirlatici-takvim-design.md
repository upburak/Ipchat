# Hatırlatıcı ve takvim (masaüstü, yerel) — tasarım

**Durum: onaylandı (5 Aralık 2026, "Onaylıyorum") ve 0.8.0'da kodlandı; gerçek Windows/Mac'te denenmedi.** Kaynak: kullanıcının 5 Aralık konuşması. Hedef sürüm: 0.8.0; 0.8.1'de yapıldı onayı, durum etiketleri ve yerleşim iyileştirildi.

## 1. Amaç ve kapsam

Her bilgisayarda, o bilgisayarın Ipchat'inden bağımsız, yerel bir takvim ve hatırlatıcı. İsteğe bağlı (aç/kapa), varsayılan **kapalı**. Veri sunucuya gitmez; sunucu ve web arayüzü bu özelliği bilmez (yalnızca `desktop/`). Sunucuya bağlı olmasa da çalışır.

Kapsam dışı (ilk sürüm): tekrarlayan hatırlatma, erteleme, sesli uyarı, uygulama kapalıyken çalma, Windows "widget" paneli, Mac denemesi.

## 2. Kullanıcı kararları (5 Aralık)

1. Hatırlatıcı **yalnızca Ipchat çalışırken** çalar ve etkinse. Uygulama kapalıyken çalmaz.
2. Giriş noktası **tepsi simgesi**; ikinci bir tepsi ikonu yok.
3. Tepsi menüsünde sunucu/bağlantı/kaldırma gibi **ayar maddeleri tek bir "Ayarlar" alt menüsüne** toplanır (yanlışlıkla tıklama riski azalsın).
4. Takvim **çerçevesiz, boyutlandırılabilir bir pencere**: sağ tık menüsü, hatırlatıcı ekleme, **yerini sabitleme**. Windows widget'ı değil.
5. Kaldırılırken **"hatırlatıcılar da silinir" uyarısı** olur. Kurtarma için **CSV dışa/içe aktarma**.

## 3. Tepsi menüsü

Üst düzey: bağlantı satırı, sürüm satırı, **Aç**, ayırıcı, **Takvim ve hatırlatıcılar** (onay kutusu = özelliği aç/kapa), **Takvimi göster** (yalnızca özellik açıkken etkin), ayırıcı, **Ayarlar ▸**, **Çık**.

**Ayarlar ▸** altında (mevcut davranış değişmez, yalnızca yeri): sunucu durumu/adresler/uyarı, Bu bilgisayarı sunucu yap / Sunucu modunu kapat, Başka bir sunucuya bağlan…, "Bilgisayar açılınca kendiliğinden başlat", Ipchat'i kaldır… (Mac: "tamamen kaldır…").

Kod yeri: `desktop/src/tray.js` `createTray` (yeni geri çağrılar: `isRemindersOn`, `setRemindersOn`, `showCalendar`). Menü kurma mantığı saf bir yardımcıya çıkarılıp test edilir (şu an `rebuild` içinde, testsiz).

## 4. Takvim penceresi

- Çerçevesiz (`frame: false`), `resizable: true`, en az 280x320, varsayılan 320x380. Başlık alanı sürükleme bölgesidir (`-webkit-app-region: drag`); düğmeler `no-drag`.
- Ay görünümü, önceki/sonraki ay, "Bugün". Güne tıklayınca o günün işleri listelenir; iş ekleme (başlık + isteğe bağlı saat), tamamlandı işareti, silme.
- **Sağ tık menüsü:** Yeni hatırlatıcı…, Bugüne git, Boyut (Küçük / Orta / Büyük; sürükleyerek boyutlandırma ek yoldur), **Yerini sabitle** (işaretliyken sürükleme ve boyutlandırma kapalı), Her zaman üstte, CSV'ye aktar…, CSV'den al…, Kapat.
- Konum, boyut, sabit ve üstte durumu `config.json`'da (`calendar`) saklanır; açılışta geri yüklenir. Ekran dışında kalan konum (ekran değişimi) görünür alana çekilir.
- Pencereyi kapatmak özelliği kapatmaz (yalnızca pencereyi gizler); özelliği tepsi onay kutusu kapatır.
- Tema: mevcut belirteçler (`connect.html`/`welcome.html` gibi iç CSS'te kopya; `theme-sync.test.js` kapsamına alınır).

## 5. Hatırlatma çalışması

- Ana süreçte zamanlayıcı, 30 sn'de bir denetim (saat atlaması ve uyku dönüşüne dayanıklı). Saati gelmiş, `notifiedAt` boş, tamamlanmamış işler için Electron `Notification` ("Hatırlatıcı" başlığı, gövde: iş başlığı), bildirime tıklayınca takvim açılır.
- **Saatsiz işler (yalnızca gün), kullanıcı kararı (5 Aralık):** **yapıldı işaretlenene (ya da silinene) kadar saatte bir** bildirilir. Başlangıç: işin günü, 09:00 (uygulama o saatten sonra açılırsa açılış anı); sonra her 60 dakikada bir, uygulama çalıştığı sürece. İşin günü geçse de işaretlenmeyen iş bildirilmeye devam eder (uygulayıcı yorumu, kullanıcıya söylenecek). Gece sessizliği yoktur (ilk sürüm). Bildirim her seferinde en çok bir tane birleştirilir: aynı anda birden çok saatsiz iş açıksa tek bildirim "N açık iş" der, takvimi açar.
- **Saatli işler** bir kez bildirilir (tekrar yok); saati geçmiş ve yapıldı işaretlenmemiş iş takvimde "gecikmiş" görünür.
- **Kaçırılanlar:** uygulama açılışında, geçmişte kalmış ve bildirilmemiş işler tek bir "Kaçırılan hatırlatıcılar (N)" bildirimiyle haber verilir ve takvimde işaretlenir; teker teker bildirim yağmuru olmaz.
- Özellik kapalıyken zamanlayıcı yoktur, takvim açılmaz; veri silinmez.

## 6. Veri

- Dosya: kullanıcı verisi klasöründe `reminders.json` (`ipchat-desktop`, `config.json` yanında). Biçim: `{ version: 1, items: [{ id, date: 'YYYY-MM-DD', time: 'HH:MM' | null, title, done, notifiedAt }] }`. Yerel saat, saat dilimi yok.
- Yazım atomik (geçici dosya + yeniden adlandırma); bozuk dosyada üzerine yazılmaz, `reminders.json.bozuk-<zaman>` olarak kenara alınır ve boş başlanır, kullanıcıya haber verilir.
- Başlık en çok 200 karakter; denetim ve biçim karakterleri atılır (`profile`/grup adı kuralı gibi).
- Bildirim içeriği yalnızca yerelde gösterilir; ağa çıkmaz.

## 7. CSV dışa/içe aktarma

- UTF-8 **BOM'lu**, ayırıcı `;` (Türkçe Excel'de doğru sütunlara açılsın), RFC 4180 tırnaklama. Sütunlar: `tarih;saat;baslik;tamamlandi`.
- İçe aktarma `;` ya da `,` ayırıcıyı tanır, biçimi bozuk satırı atlar ve "N eklendi, M atlandı" der; aynı (tarih, saat, başlık) üçlüsü yinelenmez.
- **CSV enjeksiyonu (karar: uygulayıcıya bırakıldı, 5 Aralık):** dışa aktarırken `=`, `+`, `-`, `@` (ve sekme/CR) ile başlayan başlığın önüne `'` konur; içe aktarırken bu durumdaki baştaki `'` geri alınır, böylece gidiş-dönüş kayıpsızdır. Kullanıcı yazarken başa kendi koyduğu `'` korunur (yalnızca sonraki karakter `=+-@` ise atılır).
- Dosya seçimi/kaydı yerel iletişim penceresiyle (`dialog`), gönderen denetimli IPC.

## 8. Kaldırma ve ilk açılış

- Kaldırma zaten tüm `ipchat-desktop` klasörünü siler (istemci): hatırlatıcılar da silinir. Windows kaldırıcı ve Mac tepsi onayındaki kural metnine (`removalRule(platform)` tek kaynağı, `cleanup.js`) şu cümle eklenir: "Takvimdeki hatırlatıcıların da silinir; önce takvimden CSV'ye aktarıp sakla." README "Kaldırma" bölümü de güncellenir.
- Sunucu bilgisayarında (`server-data` korunur) yalnızca `server-data` kalır; hatırlatıcılar silinir (aynı kural).
- Güncellemede hiçbir şeye dokunulmaz.

## 9. Güvenlik

- Takvim penceresi yerel dosyadan (`file://`, örneğin `desktop/src/calendar.html`) yüklenir, uzak içerik yok; `contextIsolation`, `nodeIntegration` kapalı, kendi `preload` köprüsü (`window.ipchat` ile karışmaz), IPC'de `senderFrame.url` denetimi (mevcut örnek: `welcome:*`, `theme:*`).
- İş başlıkları `textContent` ile yazılır (HTML enjeksiyonu yok); testle denetlenir.

## 10. Kullanıcı yanıtları (5 Aralık) ve kalan açık nokta

1. Saatsiz işler: **yapıldı işaretlenene kadar saatte bir** (bkz. §5).
2. "Yerini sabitle" = **konumu ve boyutu kilitlemek** (masaüstü katmanına yapıştırma yok).
3. CSV `=` başlıkları: sorun çıkarmayacak çözüm (bkz. §7).
- **Hâlâ açık (uygulayıcı yorumu, kullanıcı değiştirebilir):** işaretlenmeyen saatsiz iş, günü geçtikten sonra da saatte bir bildirmeye devam eder ve gece sessizliği yoktur; çok sayıda açık iş bırakılırsa bu sık bildirim demektir. İlk sürümde gece sessizliği ve "bugünlük sustur" yok; rahatsız ederse sonraki sürüme eklenir.

## 11. Test planı

- **Saf mantık (node:test, `desktop/test`):** yaklaşan/gecikmiş iş hesabı (saat atlaması, sınır dakikası, saatsiz iş, kaçırılanlar), depo (bozuk dosya, atomik yazım, sınırlar), CSV (BOM, tırnak, `;`/`,` ayırıcı, Türkçe karakter, enjeksiyon, gidiş-dönüş), tepsi menü şablonu (Ayarlar alt menüsü, durum satırları), pencere seçenekleri (görünür alana çekme).
- **HTML:** Playwright ile sahte köprüyle takvim sayfası (kesilme, odak, enjeksiyon); `theme-sync.test.js` kopya eşitliği.
- **Gerçek Electron:** `desktop/scripts/smoke-electron.mjs` (xvfb) ile pencerenin açılması, bildirim çağrısı (gerçek bildirim görünümü değil).
- **Gerçek bilgisayarda denenmeyecekler (söylenecek):** Windows/Mac bildirim görünümü, çerçevesiz pencerenin kenardan boyutlandırılması, sürükleme, çoklu ekran, Mac'in tamamı.

## 12. Riskler

- Çerçevesiz pencerede Windows'ta kenardan boyutlandırma tutarsız olabilir; bu yüzden menüden hazır boyutlar var (ana yol).
- Tepsi menüsünü yeniden düzenlemek mevcut akışları (`hostFromTray`, `changeServer`, kaldırma) etkiler; hepsi geri çağrı olarak aynı kalır, yalnızca yerleri değişir. Gerçek tepside denenmeden "çalışıyor" denmez.
- Uygulama kapalıyken çalmama, kullanıcı beklentisiyle çelişebilir: özellik açılırken bu açık bir cümleyle söylenir ("Ipchat çalışırken hatırlatır").
