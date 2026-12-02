# Dosya Gönderimi Görünümü (kısa tasarım)

Tarih: 2026-11-27
Durum: onaylandı (kullanıcı, 2026-11-27), beş ek ile (§7.6; beşincisi, meşgul uyarısı, 2 Aralık'ta onaylandı); §7.7 ve §7.8 (2 Aralık) 0.6.3 için eklendi ve uygulandı (0.6.3, `main`'de); §7.7'deki İptal kuralı kullanıcı kararıyla gerçek denemeden sonra değişti (yalnızca o an gönderilen dosyayı durdurur); 0.6.2 kısmı `main`'de. §7.9 (2 Aralık; sürükle-bırak pencerenin her yerinde, Hesaplar'dan kişiye tıklayınca sohbetin açılması) 0.6.4'te uygulandı ve `main`'de; yalnızca başsız Chromium'da ölçüldü, **Windows'taki kırmızı yasak imlecinin düzeldiği Windows'ta DOĞRULANMADI**; yeni metin "Dosya göndermek için önce bir sohbet aç." kullanıcı onayı bekliyor. §7.10 (2 Aralık; dosya iletme, İlet) 0.6.5'te uygulandı ve `main`'de; yalnızca başsız Chromium'da ölçüldü, **gerçek bilgisayarda denenmedi**. Yalnızca Linux'ta Playwright ile ölçüldü, gerçek ortamda denenmedi (0.6.2'nin "çoklu seçim yok, resim tıklanmıyor" sorunları gerçek Windows denemesinde bulundu).
İlgili: `2026-11-27-koyu-tema-design.md`

## 1. Amaç ve neden

Kullanıcının sözleriyle: sohbette ataç ile dosya seçilip gönderilirken *"sahte de olsa bir yükleme görseli"*, *"gerçek dosya boyutu"* ve *"dosyanın türüne göre ikonu"* görünsün.

Bugün: dosya `fetch` ile yüklenir (ilerleme yok, düğme pasif olur), mesajda yalnızca `📎 dosyaadı` bağlantısı çıkar (boyut ve tür ipucu yok), resimler olduğu gibi gösterilir, 25 MB'ı aşan dosyada kullanıcıya hiçbir şey söylenmez (hata yutulur).

## 2. Hedefler

- Gönderilirken sohbetin altında **"yükleniyor" kartı**: tür ikonu, dosya adı, gerçek boyut, **gerçek yüzde** çubuğu, iptal düğmesi.
- Gönderilmiş her dosya mesajında **kart**: tür ikonu, ad, **gerçek boyut**; kartın tamamı indirme bağlantısıdır.
- Hata durumunda anlaşılır Türkçe satır (çok büyük, bağlantı koptu, iptal edildi).
- İkon **dosya türüne göre**: resim, PDF, Word, Excel, PowerPoint, metin, sıkıştırılmış, ses, video, diğer.

## 3. Kapsam dışı

Birden çok dosyayı aynı anda göndermek; resim küçük önizlemesi/galeri; dosya paylaşımı ajanı (M3, ayrı iş); boyut sınırını değiştirmek (25 MB kalır); eski mesajların boyutunu sonradan hesaplamak.

## 4. Anti-hedefler

- Sahte (gerçeği yansıtmayan) boyut ya da yüzde. Çubuk **gerçek yüklenen bayt oranını** gösterir; tek "sahte" öğe, çok küçük dosyada kartın yanıp sönmemesi için en az ~600 ms görünür kalmasıdır (yüzde yine gerçek).
- Renkli/rengârenk ikon seti, süs; ikonlar sade, tek renkli (`currentColor`), tema belirteçleriyle.
- İstemcinin bildirdiği boyuta güvenmek: boyut **sunucuda diskteki dosyadan** okunur.

## 5. Kısıtlar

- Yeni bağımlılık yok (ikonlar satır içi SVG), düz CSS, tema belirteçleri; testler `node:test`. Metinler Türkçe.
- Sohbet arayüzü **sunucudan gelir**, boyut için sunucuda da değişiklik gerekir (sunucu güncellenmeden hem yeni görünüm hem boyut gelmez).

## 6. Yaklaşımlar

- **A. `fetch` ile bırakıp sahte animasyon.** Yüzde gerçek olmaz. Elendi (anti-hedef).
- **B. `XMLHttpRequest` ile yüklemek (seçildi).** Tarayıcının kendi `upload.onprogress` olayı gerçek bayt sayısını verir; iptal `abort()` ile yapılır; yeni kütüphane gerekmez.
- **C. Hazır yükleme kütüphanesi.** Kısıta aykırı. Elendi.

## 7. Kararlar

### 7.1 Boyutun saklanması (sunucu)

`messages` tablosuna `file_size INTEGER` sütunu eklenir (`migrate.js` ile, mevcut veriye zarar vermeden; eski mesajlarda `NULL`, kartta boyut gösterilmez). `POST /api/upload` yanıtına `fileSize` (multer'ın `req.file.size`'ı) eklenir. Mesaj gönderilirken (`message:send`) sunucu **istemcinin söylediği boyutu kullanmaz**: `fileUrl` yalnızca `/uploads/<dosya>` biçimindeyse ve dosya yükleme klasöründe varsa boyutu `fs.statSync` ile okuyup yazar (yol atlatma yok); aksi hâlde `NULL`. Mesajı alan taraf `file_size`'ı hem canlı olaydan hem geçmiş listesinden alır.

### 7.2 Yükleme kartı (web)

Sohbetin mesaj listesinin sonunda (kendi mesaj balonu gibi sağda): ikon · ad · "1,2 MB" · yüzde çubuğu · "İptal". Bitince kart, gerçek mesajla yer değiştirir. Hata: kart kırmızı (tehlike) satırla "Gönderilemedi: …" gösterir ve birkaç saniye sonra kalkar ya da kapatılır. Gönder düğmesi ve yazı alanı yükleme sırasında pasif kalır (bugünkü gibi).

### 7.3 Dosya mesajı kartı

Ikon (tür kutusunun içine dosya uzantısı, örn. `PDF`, `DOCX`, en çok 4 harf), ad (uzunsa üç noktalı), ikinci satırda boyut. Resimler bugünkü gibi resim olarak gösterilir, altına ad ve boyut satırı eklenir. Kart bir bağlantıdır (indirme, `rel="noreferrer"`).

### 7.4 İkon seti ve boyut biçimi

Tür, **uzantıdan** (yoksa MIME'dan) belirlenir; tek bir saf fonksiyon (`fileKind(name, mime)`). Gruplar: resim, pdf, word (doc/docx/odt/rtf), excel (xls/xlsx/ods/csv), powerpoint (ppt/pptx/odp), metin (txt/md/log), arşiv (zip/rar/7z/tar/gz), ses, video, diğer. Boyut Türkçe ondalık virgülle: `0 B`, `512 B`, `1,5 KB`, `1,2 MB` (en çok bir ondalık, 1024 tabanlı).

### 7.5 Hata durumları

25 MB üstü dosya **seçilir seçilmez** (yüklemeden önce) "Dosya çok büyük (en çok 25 MB)" denir; sunucu reddederse (413) aynı iletiyi gösterir; ağ kopması "Bağlantı koptu, tekrar dene"; iptal sessizce kartı kaldırır. Hata hiçbir durumda sessizce yutulmaz (bugünkü açık).

### 7.6 Onay sırasında eklenenler (kullanıcı seçti, 2026-11-27)

1. **İndirilen dosyanın adı.** Sunucu dosyaları rastgele adla saklar (`<32 hex>.<uzantı>`); `/uploads/` yanıtı bugün `Content-Disposition: attachment` verir ama dosya adı vermez, bu yüzden tarayıcılar çoğunlukla rastgele adı kaydeder. Kart bağlantısı `…/uploads/<dosya>?name=<özgün ad>` olur; sunucu `?name=` değerini **temizleyip** (yol ayırıcılar, denetim karakterleri, tırnak, CR/LF atılır; en çok 200 karakter) `Content-Disposition: attachment; filename="<ASCII yedek>"; filename*=UTF-8''<yüzde kodlu ad>` olarak yanıta koyar; `name` yoksa bugünkü gibi yalnızca `attachment`. Başlık enjeksiyonu mümkün olmamalıdır (testle).
2. **Program dosyası uyarısı.** `fileKind` ayrıca `program` türünü döndürür (son uzantı: `exe, msi, bat, cmd, com, scr, ps1, vbs, vbe, js, jse, wsf, jar, lnk, reg`; `rapor.pdf.exe` gibi çift uzantıda **son** uzantı sayılır). Bu türün kartında ayrı bir ikon ve küçük not görünür: *"Program dosyası: tanıdığın biri göndermediyse açma."* Hiçbir şey engellenmez.
3. **Çoklu dosya uyarısı.** ~~Birden çok dosya seçilirse yalnızca ilki gönderilir.~~ **Değişti (2 Aralık 2026, kullanıcı isteği, bkz. §7.7).**
4. **Yüklenen dosyaların temizliği** bu işe **girmez**; ileriki iş: her dosya sunucu bilgisayarında sınırsız kalır (25 MB'a kadar), disk aylar içinde dolabilir. CLAUDE.md "Sıradaki işler"e ve README `Sınırlar`'a yazılır.
5. **Meşgul uyarısı** (uygulayıcı ekledi; **kullanıcı onayladı, 2 Aralık 2026**, metin aynen kalır): bir dosya yüklenirken yeni dosya bırakılır/seçilirse gönderilmez ve "Önceki dosya hâlâ gönderiliyor; bitince tekrar dene." denir.

### 7.7 Çoklu dosya sırayla gönderilir (kullanıcı isteği, 2 Aralık 2026)

Kullanıcının sözü: *"dosya seçiminde birden fazla dosya seçilse de dosyaların sırayla gönderileceğini ünlem işareti göstergeciyle dosyanın gönderimi sırasında yanında bulunsun."*

- Birden çok dosya seçilir ya da bırakılırsa **hepsi seçilme sırasıyla, birer birer** gönderilir (aynı anda değil). Her dosya kendi yükleme kartını ve gerçek yüzdesini alır; kart başlığında sıra görünür (`1/3`).
- Gönderim sırasında dosyanın yanında bir **ünlem işareti göstergeci** (`!`) bulunur; üzerine gelince, odaklanınca ya da dokununca şu metin görünür: *"Birden fazla dosya seçtin; dosyalar sırayla gönderilir. İptal yalnızca gönderilen dosyayı durdurur."* (metin değişti: kullanıcı, 2 Aralık, gerçek denemeden sonra) Gösterge yalnızca bir seferde birden çok dosya seçildiğinde çıkar (tek dosyada yok). Klavyeyle ulaşılır, `aria-label` ve `aria-describedby` ile okunur.
- Seçilirken 25 MB'ı aşan dosya sıraya girmez; adıyla bir hata satırı çıkar, diğerleri gönderilir. Bir dosyanın yüklemesi hata verirse hata satırı çıkar ve **sıradaki dosyaya geçilir**.
- **İptal** yalnızca o an gönderilen dosyayı iptal eder (sessizce, o dosya için mesaj gitmez); sıra **sıradaki dosyayla sürer**, iptal edilen son dosyaysa sıra normal biter (karar: kullanıcı, 2 Aralık, gerçek denemeden sonra; önceki "İptal sıradakileri de durdurur" kararının yerine). Bağlantı kopması sırayı yine durdurur (§7.8).
- Eski "ilk dosya gönderildi" metni (`MULTI_FILE_NOTE`) kalkar. §7.6.5'teki meşgul uyarısı aynen kalır: bir sıra sürerken **yeni** bir seçim/bırakma gelirse sıraya eklenmez, "Önceki dosya hâlâ gönderiliyor; bitince tekrar dene." denir.
- Sohbet ekranından çıkılır ya da oturum/kimlik değişirse, başlamamış sıradaki dosyalar **gönderilmez**; kullanıcı sohbete dönünce (aynı oturumdaysa) kaç dosyanın gönderilmediğini söyleyen bir bilgi satırı görür. Başlamış yükleme eskisi gibi biter.
- Kapsam dışı: sıra yeniden düzenleme, sıradan tek dosya çıkarma, aynı anda paralel yükleme.

### 7.8 Resme tıklayınca büyük görünüm ve sıra kartı her sohbette (gerçek denemeden, 2 Aralık 2026)

Kullanıcı 0.6.2'yi gerçek Windows'ta denedi: *"görsel fotoğraf ya da resim gönderildiğinde resim tıklanıp açılmıyor, tıklama özelliği yok."* (Tasarım §7.3 resmi yalnızca gösteriyordu; tıklama düşünülmemişti.)

- **Resim görüntüleyici (uygulama içi):** sohbetteki resme tıklayınca (ya da klavyeyle Enter/Boşluk) ekranı kaplayan koyu bir katman içinde resim büyük görünür (ekranın en çok %90 genişliği ve %80 yüksekliği, oran korunur). Katmanda dosya adı, **İndir** bağlantısı (`?name=` ile özgün ad) ve **Kapat** düğmesi vardır. **Esc**, Kapat ya da resmin dışına tıklamak kapatır; kapanınca odak resme döner. Sistem tarayıcısı açılmaz. Yalnızca sunucunun kendi yükleme adresi biçimindeki resimler açılır (§7.6'daki `isOwnUploadUrl` denetimi). Tema belirteçleri, yeni bağımlılık yok.
- **Sıra kartı her sohbette görünür:** sıra sürerken başka bir sohbete geçilirse yükleme kartı (ad, yüzde, `1/3`, İptal) orada da görünür ve "Alıcı: <ad>" der; böylece hangi sohbete gittiği ve iptal edilebildiği anlaşılır. Sohbet değiştirmek sırayı durdurmaz.
- **Ünlem işareti** seçilen değil **kabul edilen** dosya sayısına bağlıdır (en az 2 kabul edilen dosya).
- **Bağlantı koparsa** (soket yok ya da onay zaman aşımı) sıra durur; kalan dosyalar yüklenmez ve "N dosya gönderilmedi (bağlantı koptu)." denir. Dosya yüklemesinin kendi hatasında sıra devam eder.
- Reddedilen dosyaların hata satırı en çok 3 ad sayar, kalanı "ve N dosya daha" der; aynı bilgi satırı üst üste dizilmez.

### 7.9 Gerçek denemeden ikinci tur: sürükle-bırak ve Hesaplar ekranı (kullanıcı, 2 Aralık 2026)

Kullanıcı 0.6.3'ü Windows'ta denedi: *"konuşma penceresi açık iken dosyayı ataç yerine sürükleme bırakma ile gönderemiyorum. bu ciddi bir ihtiyaç."* ve *"sunucu tarafında hesaplar açıkken kullanıcı ismine tıklansa da konuşma penceresi açılmıyor. ya hesaplar penceresi konuşma listesini göstermesin ya da kişiye tıklanırsa otomatik kapansın."* Aynı denemede: Türkçe karakterli dosya adı sorunsuz çıktı (kullanıcının sözü); "!" işareti yerel ağda dosyalar çok hızlı gittiği için görülemedi (beklenen, işlem gerekmedi).

- **Sürükle-bırak:** önceki ölçümler sahte (`DataTransfer` yollayan) olaylarla yapılmıştı; gerçek (işletim sistemi) sürüklemesi ölçülmedi. Bu tur gerçek sürükleme CDP `Input.dispatchDragEvent` ile ölçülür. Kural: açık bir sohbet varken pencerenin **herhangi bir yerine** (mesaj listesi, başlık, yazı alanı, kenar çubuğu dahil) bırakılan dosya o sohbete gönderilir (aynı sıra, aynı kontroller); sürükleme sürerken "Dosyayı buraya bırak" ipucu titremeden görünür. Pencerede dosya bırakmak hiçbir koşulda sayfayı dosyaya yönlendirmemelidir. Açık sohbet yokken ya da Hesaplar açıkken bırakılırsa dosya gönderilmez ve bir bilgi satırı çıkar: "Dosya göndermek için önce bir sohbet aç." (yeni metin, onay bekler).
- **Hesaplar ekranı:** Hesaplar açıkken kenar çubuğunda bir kişiye ya da gruba tıklamak Hesaplar'ı kapatır ve o sohbeti açar (aynı kişiye zaten açık sohbetteyken tıklamak da). Bildirime tıklayarak sohbet açılması da Hesaplar'ı kapatır.

### 7.10 Dosyayı iletme (kullanıcı isteği, 2 Aralık 2026)

Kullanıcı 0.6.4'ü denerken: sohbete daha önce eklenmiş bir dosya, başka bir kişiye sürükle-bırakla gönderilemiyor (dosya kartı bir bağlantı olduğu için sürüklenince dosya değil adres taşınıyor; resim sürüklenirse aynı sohbete yeniden yükleniyor). İstek: *"gönderip alınan tüm dosyaların yanına yanıtla/alıntıla ve/veya ilet butonları eklenirse hem aynı konuşma içinde hem de diğer kullanıcılara iletilebilme olanağı olur."* Seçim (2 Aralık): **yalnızca İlet** (Yanıtla/alıntıla sonraki sürüm).

- **Buton:** gönderilmiş ya da alınmış her **dosya** mesajının (resim dahil; kart ya da resim) yanında küçük bir **İlet** düğmesi (`aria-label="İlet: <dosya adı>"`, klavyeyle ulaşılır, odak halkası görünür, en az 32 px dokunma alanı). Yalnızca sunucunun **güncel** yükleme adresi biçimindeki dosyalarda çıkar (`isCurrentUploadUrl`, sunucudaki `isUploadUrl` ile aynı biçim; **uygulamada sapma:** ilk metin daha geniş olan `isOwnUploadUrl`'i söylüyordu, ama sunucu eski biçimli adresin dosya alanlarını düşürdüğü için o dosyalarda İlet boş mesaj yollardı; bu yüzden alışılmadık uzantılı eski yüklemelerde düğme çıkmaz). Metin mesajlarında çıkmaz (kapsam dışı).
- **Seçici:** İlet'e basınca küçük bir pencere (`role="dialog"`, `aria-modal`, Esc ve Kapat ile kapanır, odak geri döner): **kişiler ve gruplar** listesi (kendin hariç; şu anki sohbet dahil, "aynı konuşmaya yeniden gönder" mümkün), üstte arama kutusu. Bir satıra tıklamak dosyayı **hemen** o alıcıya gönderir (onay sorulmaz) ve pencereyi kapatır. Gönderim yeniden yükleme yapmaz: aynı dosya adresi, ad ve tür ile yeni bir `message:send` olur; boyut sunucuda diskten okunur (§7.1 aynen). Mesaj gövdesi boştur.
- **Geri bildirim:** başarıda bilgi satırı "İletildi: <dosya adı> → <alıcı>" (birkaç sn); hata ya da onay zaman aşımında hata satırı. Hiçbir durumda sessiz değil.
- **Güvenlik/kurallar:** alıcı seçim anında yakalanır; kimlik koruması (oturum/kullanıcı değişirse gönderme düşer) ve soket koruması mevcut `sendFileMessage` ile aynıdır; sunucu zaten yalnızca yükleme biçimindeki `fileUrl`'i kabul eder (§7.6). İletilen mesajda "iletildi" etiketi yoktur (kapsam dışı). Sunucuda yeni alan/uç yok.
- **Kapsam dışı:** Yanıtla/alıntıla, metin mesajı iletme, birden çok alıcıya aynı anda iletme, dosyayı kişiye sürükleyip bırakarak gönderme.

## 8. Builder'a bırakılanlar

İkon çizimleri (sade satır içi SVG'ler), kartın CSS'i (tema belirteçlerinden, gerekirse yeni belirteç tema testine eklenerek), `xhr` sarmalayıcısının biçimi (saf, test edilebilir parçalar ayrı: `formatSize`, `fileKind`, yüzde hesabı), 600 ms en az görünürlüğün uygulanışı, sunucuda `file_size` göçü ve yol güvenliği testleri, Playwright ile ekran ölçümü (yükleme kartı, dosya kartları, hata).

## 9. Riskler

- Sunucu ve istemci birlikte güncellenmezse: eski sunucu `fileSize` döndürmez (kartta boyut görünmez, çökmemeli); eski istemci yeni mesajları eski biçimde (ataç + ad) gösterir.
- Gerçek yükleme ilerlemesi ancak büyük dosya ya da yavaş ağda gözle görülür; yerel ağda 25 MB bile hızlı yüklenir, bu yüzden 600 ms kuralı vardır.
- Geçmiş mesajların boyutu olmaz (`NULL`).
- Gerçek Electron/Windows/Mac'te denenmedi; tarayıcıda Playwright ile ölçülür.
