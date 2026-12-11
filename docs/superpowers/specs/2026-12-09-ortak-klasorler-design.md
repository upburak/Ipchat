# Ipchat: Ortak Klasörler (M3) Tasarımı

Tarih: 2026-12-09
Durum: ONAYLANDI (9 Aralık 2026, kullanıcı: "başla"); aşama 1 (sunucu klasörleri) KODLANDI ve 0.9.0 ile `main`'e alındı ( testler ve gerçek sunucuda curl denemesi geçti, gerçek Windows/Mac DENENMEDİ, bağımsız inceleme yok); aşama 2 (PC klasörleri: okuma, bırakma, silme) 10 Aralık'ta KODLANDI ve 0.9.4 ile `main`'e alındı: sunucu+ajan+web, testler ve gerçek sunucu+gerçek ajan koduyla uçtan uca deneme geçti; gerçek Electron/Windows/Mac, iki gerçek bilgisayar ve bağımsız güvenlik incelemesi YAPILMADI. Bu belge, 2026-11-13 "Hesap Onayı, Electron Uygulaması ve Dosya Paylaşımı" belgesinin M3 kısmının (bölüm 7.3 ve 7.4, ajan ve paylaşım modları) yerine geçer; o belgenin M1 ve M2 kısımları yapıldı ve geçerliliğini korur.

## 1. Amaç ve neden

Kullanıcının sözü (9 Aralık 2026): idareciler birbirlerine konuşma penceresi yerine bir klasörle iş bırakabiliyor; herkesin ulaşması gereken klasörler var (tarayıcının klasörü gibi); bazı klasörler bir istemci bilgisayarda duruyor (örn. bir bilgisayardaki "Taramalar") ama diğer kullanıcılar da ona erişebilmeli.

Eski belgedeki "her PC'nin tüm dosyalarına uzaktan erişim" fikri bu ihtiyacı aşıyor ve riskli; yerine **ortak klasör** modeli geliyor.

## 2. Hedefler

- Yönetici, ortak klasörler tanımlar. Klasörün "evi" sunucu ya da bir istemci PC olabilir; kullanıcı hepsini tek listede görür.
- Her klasör için "herkes" ya da tek tek kişilere bir yetki seviyesi verilir. Yetkiyi **yalnızca sunucudaki yönetici** belirler.
- Kullanıcı klasörlere göz atar, dosya indirir, bırakır, siler (yetkisine göre).
- Her hareket kayıt altına alınır; kullanıcı arayüzünden silinemez.

## 3. Kapsam dışı

- Google Docs gibi eşzamanlı ortak düzenleme (kullanıcı kararı: olamayacaksa uğraşılmasın). Kilit ("düzenlemek için al") ve sürüm geçmişi de **yapılmaz**.
- Bir PC'nin tüm dosyalarına açılan "tüm PC" modu ve kullanıcının kendi PC'sinde yetki belirlemesi (eski belgenin bölüm 7.3 madde 3).
- Kapalı PC'yi uyandırma, internetten erişim, PC'den PC'ye doğrudan aktarım, çevrimdışı PC için bekleyen istek kuyruğu.
- Klasörü sunucuya otomatik aynalama (PC kapalıyken de erişim). Ayrı, sonraki bir iş olabilir.

## 4. Anti-hedefler (çalışsa bile başarısızlık sayılır)

- Yönetici dışında birinin yetki verebilmesi ya da kendi yetkisini yükseltebilmesi.
- Paylaşıma açılmamış bir klasöre ya da klasör dışına (yol atlatma, sembolik bağlantı) erişilebilmesi.
- Kaydı tutulmayan dosya hareketi.
- Sistemin, ağdaki birinin bir bilgisayardaki dosyalara sessizce ulaştığı bir arka kapıya dönüşmesi.

## 5. Kısıtlar

- Mevcut yığın: Node.js, Express, Socket.IO, `node:sqlite`, React/Vite, Electron. Sunucu yalnızca HTTPS; ajan yalnızca masaüstü uygulamasından bağlanır (tarayıcı engeli vardır).
- Yeni testler `node:test` ile yazılır. Okuldaki bilgisayarlarda öğrenci ve personel verisi olabilir (KVKK): varsayılanlar güvenli tarafta.
- Windows birincil hedeftir; Mac gerçek ortamda hiç denenmedi.
- Kullanıcı sunucu bilgisayarını yedekler; klasör verisi ve veritabanı bu yedeğe dahil olmalıdır.

## 6. Yaklaşımlar

- **A. Yalnızca sunucuda klasör.** Basit, hep erişilebilir. PC'deki "Taramalar" ihtiyacını karşılamaz. Elendi (tek başına).
- **B. Her PC'de ajan, her şey PC'de.** PC kapalıysa hiçbir şey çalışmaz; tarayıcı klasörü ve idareciler arası iş bırakma zayıflar. Elendi (tek başına).
- **C. Hibrit (seçildi, kullanıcı onayladı: "ortak klasör başka pc de de olabilir").** Klasörün evi sunucu ya da bir PC. Önce sunucu klasörleri, sonra PC klasörleri (ajan).

## 7. Kararlar (kullanıcının dediği haliyle)

- Klasörün evi sunucu ya da bir istemci PC olabilir.
- Her klasör için yetki ayrı verilir (okuma, yazma gibi). **Yetkiyi yalnızca sunucu (yönetici) belirler**; klasörü ekleyen PC sahibi belirlemez.
- **Tam yetkisi olan herkes silebilir** (dosyayı kimin koyduğu önemsiz). **Yalnızca okuma yetkisi olan silemez.**
- Ortak düzenleme yok (bölüm 3).

## 8. Kararlarım (kullanıcının açıkça söylemediği; itiraz edilmezse geçerli)

- **Yetki seviyeleri üçtür:** (1) Okuma: görür, indirir. (2) Okuma ve yazma: ayrıca dosya bırakır ve **yalnızca kendi bıraktığını** silebilir, başkasınınkine dokunamaz. (3) Tam yetki: her dosyayı silebilir ve üzerine yazabilir. Seviye 2'nin tanımı benim önerim.
- Varsayılan "kimse": yönetici vermedikçe kimse klasörü görmez. Yönetici her klasörde her şeyi yapabilir.
- Aynı adlı dosya gelirse (tam yetkili değilse) adı otomatik değişir (`rapor (2).pdf`); hiç kimsenin dosyası sessizce ezilmez. İki kişi aynı dosyayı indirip değiştirirse iki ayrı kopya doğar; bu bilinçli bir sınırdır (bölüm 11).
- **PC klasörü:** PC sahibi uygulamada bir klasörü "paylaşıma sun" der ve sunucuya bildirir. Klasör yönetici onaylayıp yetkileri verene kadar kimseye açılmaz. Ajan kendi sunduğu klasörün dışına çıkmaz (yol normalleştirme, sembolik bağlantı kontrolü). PC'nin sahibi kendi klasöründe yerelde her şeyi yapabilir.
- PC çevrimdışıysa istek "PC şu an çevrimdışı" ile başarısız olur ve bu kaydedilir.
- **Dosya içeriği PC klasörlerinde sunucuda saklanmaz**, aktarım sırasında akıtılır (boyut sınırı sunucu klasörü için builder'a bırakılır). Sunucu klasörlerinde içerik sunucu diskinde durur.
- Kayıtlar tek tabloda tutulur: tarih/saat, işlemi yapan, klasör ve yol, dosya adı, boyut, işlem (görme, indirme, bırakma, silme), sonuç (başarılı, reddedildi, başarısız + neden). Reddedilen denemeler de kaydedilir. Yönetici tüm kayıtları görür; kullanıcı kendi işlemlerini ve kendi PC klasörlerinde olanları görür. Kayıt ekranında yöneticinin hepsini görebildiği yazılır.
- **Aşamalar:** (1) yetki modeli, kayıt tablosu ve sunucu klasörleri (liste, göz atma, bırakma, indirme, silme, yönetici ekranı); (2) PC klasörleri: ajan, sunma, çevrimdışı durumu, aktarım akışı. Aşama 1 tek başına değerlidir ve ayrı bir sürüm olabilir.

## 9. Builder'a bırakılanlar

- Veritabanı şeması ve göç (klasör, yetki, kayıt tabloları); yetkinin "herkes" ve kişi bazlı saklanışı.
- Aktarım protokolü ve akış (belleğe almadan), PC klasöründe sunucudan geçen akış; ajanın sunucuya kimlikle bağlanışı (bugün soketi sohbet sayfası tutuyor; ajanın sayfa kapalıyken de çalışması için ana süreçte ayrı bir bağlantı gerekir ve oturum belirtecinin ana sürece nasıl verileceği).
- Yol güvenliği ayrıntıları, dosya boyutu sınırları, saklama süreleri, aynı ad çakışmasının biçimi.
- Arayüz: klasör listesi ve gezgin, yönetici yetki ekranı, kayıt ekranı, PC'de "klasör sun" ekranı.
- Mevcut `uploads` mantığıyla (25 MB sınırı, adres biçimi denetimi, temizlik) ilişkisi; paylaşım klasörleri mesaj dosyalarından ayrı tutulmalı.

## 10. Test ve doğrulama beklentisi

Önce başarısız test (TDD). Yetki matrisi (okuma/yazma/tam × görme/indirme/bırakma/silme/üzerine yazma), yol atlatma ve sembolik bağlantı denemeleri, yetkisiz kullanıcının reddi ve kaydı, çevrimdışı PC. Gerçek Windows'ta ve Mac'te elle deneme, ayrıca sunucu ve PC klasörü iki gerçek bilgisayarla; bunlar yapılmadıkça "denendi" yazılmaz.

## 11. Açık sınırlar ve riskler

- PC klasörü, PC kapalıyken ya da Ipchat çalışmıyorken açılmaz.
- Ortak düzenleme, kilit ve sürüm geçmişi yoktur: aynı dosyayı iki kişi değiştirirse iki ayrı kopya oluşur; "tam yetki" üzerine yazabildiği için son yazan kazanır.
- Yönetici hesabının ele geçirilmesi tüm klasör yetkilerinin ele geçirilmesi demektir.
- Ajan, ana sürece yeni bir ağ bağlantısı ve dosya sistemi erişimi ekler; saldırı yüzeyi büyür, bu yüzden aşama 2 ayrıca incelenmelidir.

## 12. Aşama 2: PC klasörü (okuma, bırakma, silme; 10 Aralık 2026, kullanıcı kapsamı genişletti)

Kullanıcı kararı (10 Aralık): önce yalnızca okuma önerildi; kullanıcı "bırakma ve silmeyi de yetkilendirebilsin sunucu, onu da ekle, sonra uğraşmayayım" dedi. Kapsam: okuma, bırakma, silme; yetkiyi yine yalnızca sunucudaki yönetici verir (aşama 1 seviyeleri: read / write / full). Üzerine yazma tam yetkide aşama 1 gibi çalışır (aynı ad, tam yetkisiz kullanıcıda `ad (2).uzantı`).

**Akış.** (1) PC sahibi tepsiden/uygulamadan bir klasör seçer ve "paylaşıma sun" der; ajan klasör adı + `hostUserId` ile sunucuya bildirir. (2) Klasör yönetici onaylayıp yetki verene kadar kimseye görünmez (mevcut `folder_access`; varsayılan kimse). (3) Yetkili kullanıcı klasörü mevcut Klasörler listesinde görür, "PC: <ad>" etiketiyle; sahibi çevrimdışıysa soluk ve "PC şu an çevrimdışı". (4) Listeleme ve indirme isteği sunucudan sahibinin ajanına iner, ajan yanıtlar, sunucu **diske yazmadan** istemciye akıtır.

**Kararlar (itiraz edilmezse geçerli).**
- Ajan, **ana süreçte** ayrı bir Socket.IO bağlantısı açar (sohbet sayfası kapalı/gizliyken de çalışsın). Oturum belirteci sohbet sayfasından IPC ile ana sürece verilir; çıkışta ajan kapanır ve klasörleri çevrimdışı olur. Ajan yalnızca giriş yapmış kullanıcının kendi hesabıyla çalışır.
- Sunucu, yetkiyi yine kendisi uygular: ajana istek **yalnızca** `effectiveLevel` izin veriyorsa gider; ajan yetki kararı vermez, yalnızca "bu klasör, bu göreli yol" ister ve yanıtlar. Her işlem `folder_log`'a yazılır (görme, indirme; reddedilen ve çevrimdışı denemeler dahil).
- Yol güvenliği ajanda: göreli yol normalleştirilir, `..`/mutlak yol/sürücü harfi/NUL reddedilir, `realpath` ile sunulan klasörün altında kalması doğrulanır, **sembolik bağlantılar izlenmez** (`lstat`). Gizli/sistem dosyası ayrımı yok; klasör düz kalır, alt klasör YOK (aşama 1 ile aynı).
- Aktarım: sunucu `GET .../download` isteğine ajandan gelen parçaları (Socket.IO ikili olay, ack'li, parça başına en çok 512 KB) HTTP yanıtına akıtır; istemci bağlantıyı keserse ajana iptal gider. Boyut sınırı sunucu klasörüyle aynı (200 MB). Bellekte tüm dosya tutulmaz.
- Şema: `shared_folders`'a `host_user_id` (NULL = sunucu klasörü) ve `approved` eklenir (ALTER TABLE göçü). Sunucu klasörü davranışı değişmez.
- Sahip, yönetici onayı gelene kadar klasörü kendisi de başkalarına açamaz; sunumu istediği an kaldırabilir (klasör ve yetkileri silinir, kayıtlar kalır).

**Yazma yolu.** Bırakma: istemci sunucuya yükler, sunucu `can(level,'upload')` denetler, parçaları ajana akıtır, ajan klasöre yazar (geçici ad + yeniden adlandırma, boyut sınırı 200 MB, aynı ad çakışması ajanda `ad (2)` ile çözülür). Silme: sunucu `can(level,'delete',{ownerId,userId})` denetler (seviye 2 yalnızca kendi bıraktığını; sahipliği sunucu kaydı `folder_files` benzeri bir tabloda tutar, PC'de dosya adı + bırakan kaydı), ajan siler. PC sahibi klasörde yerelde her şeyi yapabilir; ajanın yerelde eklenen/silinen dosyaları listelemede görünür, bırakan bilinmeyen dosyada "sahip yok" sayılır (yalnızca tam yetki siler).

**Kapsam dışı.** Alt klasör, ajanın uygulama kapalıyken çalışması, Mac denemesi, yönetici ekranında yeni kayıt türleri.

**Doğrulama planı.** Sunucu: yetki matrisi (okuma/yazma/tam × görme/indirme/bırakma/silme; yetkisiz → reddedildi + kayıt), çevrimdışı PC, ajan hiç yanıt vermezse zaman aşımı, kesilen indirmede iptal. Ajan (saf mantık, `node:test`): yol atlatma, sembolik bağlantı, kökten çıkış. Gerçek iki Windows bilgisayarı olmadan "denendi" yazılmaz.

## 13. Alt klasörler (10 Aralık, kullanıcı isteği)

**Durum: kodlandı, `main`'e alınmadı; gerçek Electron/Windows/Mac ve iki bilgisayar DENENMEDİ, bağımsız güvenlik incelemesi YOK.** Düz klasör kuralı kalktı. Dosya `folder_files.dir` (yol, `a/b`) taşır; `name_key` yolu da kapsar (aynı ad farklı klasörde olabilir). Boş klasörler `folder_dirs` tablosunda. Yol parçası kuralı `cleanSeg` (sunucu) = `cleanName` (ajan): `/ \ : NUL`, `.`/`..`, 200 karakter üstü ve `.ipchat-tmp-` reddedilir; derinlik en çok 8. Uçlar: `GET /folders/:id/files?path=`, `POST /folders/:id/dirs {path,name}` (yazma yetkisi), `DELETE /folders/:id/dirs?path=` (tam yetki, içindekilerle birlikte), yükleme `?path=`. Ajan: `host:list` `{files, dirs}`, `host:mkdir`, `host:rmdir`; yol her parçada `lstat` ile yürünür, sembolik bağ reddedilir. Sınırlar: klasör yeniden adlandırma/taşıma yok; PC'de yerelde açılan klasör, o klasör listelenene kadar sunucuda bilinmez.

## 14. Klasörler penceresi (10 Aralık, kullanıcı isteği)

**Durum: kodlandı, 0.9.9 olarak `main`'e alındı; 11 Aralık'ta kullanıcı gerçek bilgisayarda denedi, "hepsi çalışıyor" dedi (genel söz; Mac denenmedi); bağımsız güvenlik incelemesi YOK.** Kullanıcı kararları: (1) takvim gibi **aç/kapa düğmesiyle** denetlenen ayrı pencere, (2) sohbetteki panel konusunda karar bende, (3) yükleme ve sürükle-bırak yeni pencerede.

**Karar (2):** pencere varken sohbetteki panel KALKAR (tek yer: bakım ve karışıklık). Eski masaüstü uygulaması (köprüsü yok, `window.ipchat.getFoldersOn` yok) için yedek olarak eski gömülü panel çalışır. Yönetim (Klasör yönetimi, Kayıtlarım) aynı panelin içindedir, yani pencerede.

**Nasıl.** Ana süreç `foldersWin` penceresini `<sunucu>/?view=folders` ile açar (normal çerçeve, yeniden boyutlanır, görev çubuğunda görünür, 960x620). Sayfa web arayüzünün `FoldersWindow.jsx`'idir (yalnızca `FoldersPanel`: solda klasörler, sağda yol çubuğu ve tablo). Oturum belirteci başka pencerede olmadığı için ana pencere onu ana sürece verir (`folders:session-set`, yalnızca bellekte, `cleanFoldersSession` ile doğrulanır), klasörler penceresi `folders:session-get` ile alır; çıkışta `null` verilir ve pencere kapanır. Düğme: kenar çubuğundaki Klasörler (açık/kapalı durumu `ipchat:folders-state` ile senkron, pencere X ile kapanınca da güncellenir) ve tepside "Klasörler penceresi" kutusu (bağlı değilken pasif). Pencere gezinti korumalıdır (sunucu dışına gidemez, indirmeler uygulamanın oturumuyla). Sunucu değişince oturum silinir, pencere kapanır. Her açılışta kapalı başlar (konum/boyut kaydedilmez).

**Sınırlar.** Oturum bitince pencere kapanır ama ana pencerede oturum kapatma dışında (ör. 401) kapanma sinyali yok; pencere ayrıca 401 alırsa "Oturum yok" gösterir. Pencere boyutu/konumu hatırlanmaz. Gerçek Electron'da açma/kapama, oturum aktarımı, sürükle-bırak ve Mac denenmedi.
