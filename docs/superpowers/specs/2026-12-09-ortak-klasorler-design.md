# Ipchat: Ortak Klasörler (M3) Tasarımı

Tarih: 2026-12-09
Durum: ONAYLANDI (9 Aralık 2026, kullanıcı: "başla"); aşama 1 (sunucu klasörleri) KODLANDI ve 0.9.0 ile `main`'e alındı ( testler ve gerçek sunucuda curl denemesi geçti, gerçek Windows/Mac DENENMEDİ, bağımsız inceleme yok); aşama 2 (PC klasörleri) yapılmadı. Bu belge, 2026-11-13 "Hesap Onayı, Electron Uygulaması ve Dosya Paylaşımı" belgesinin M3 kısmının (bölüm 7.3 ve 7.4, ajan ve paylaşım modları) yerine geçer; o belgenin M1 ve M2 kısımları yapıldı ve geçerliliğini korur.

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
