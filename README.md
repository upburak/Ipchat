# Ipchat

Okul/ofis yerel ağında (LAN/WiFi) çalışan, eski MSN Messenger tarzı bir mesajlaşma uygulaması. İnternet gerekmez, veri dışarı çıkmaz.

Bir bilgisayar **sunucu** olur, diğerleri ona bağlanır. Sunucu olan bilgisayarı ağda kendiliğinden bulur.

> **Yalnızca yerel ağ için tasarlandı.** HTTPS yok, kimlik doğrulama basittir. Sunucuyu internete açmayın.

---

## Ekran görüntüleri

Aşağıdaki görüntüler, demo verisiyle (uydurma kullanıcılar) çalışan bir sunucunun web arayüzünden alındı; gerçek bir Windows ya da Mac penceresi değildir, pencere çerçevesi ve tepsi simgesi görünmez.

| | |
|---|---|
| ![Giriş](docs/ekran-goruntuleri/giris.png) **Giriş** | ![Sohbet](docs/ekran-goruntuleri/sohbet.png) **Kişiyle sohbet** |
| ![Grup](docs/ekran-goruntuleri/grup.png) **Grup sohbeti** | ![Klasörler](docs/ekran-goruntuleri/klasorler.png) **Ortak klasörler** |
| ![Hesaplar](docs/ekran-goruntuleri/hesaplar.png) **Hesaplar (yönetici)** | ![Tema menüsü](docs/ekran-goruntuleri/tema-menu.png) **Temalar** |

---

## Kurulum

### Masaüstü uygulaması (önerilen)

Tek program hem **istemci** hem **sunucu** olabilir. Node.js kurmak veya terminal açmak gerekmez.

Dosyalar [Releases](https://github.com/upburak/Ipchat/releases) sayfasındadır.

**Windows**

1. `Ipchat.Setup.x.y.z.exe` dosyasını çalıştır. "Bilinmeyen yayıncı" uyarısında *Yine de çalıştır*.
2. Kurulum **bir kez yönetici izni** ister; programı tüm kullanıcılar için kurar ve güvenlik duvarına iki kural ekler: TCP 3000 (sohbet) ve UDP 41234 (sunucu keşfi).

**Mac (Apple Silicon)**

1. Zip'i aç, `Ipchat.app`'i **Uygulamalar**'a taşı.
2. İlk açılışta "hatalı/zedelenmiş, Çöp Sepeti'ne taşı" uyarısı çıkarsa uygulama bozuk değildir — macOS internetten inen imzasız uygulamalara karantina koyar. Terminal'de şu tek satır bunu kaldırır:

   ```bash
   xattr -cr /Applications/Ipchat.app
   ```

3. İlk bağlantıda çıkan **"Ipchat yerel ağdaki cihazları bulmak ve bağlanmak istiyor"** penceresinde **İzin ver**'e bas. İzin verilmezse bağlantı sessizce başarısız olur (Sistem Ayarları → Gizlilik ve Güvenlik → Yerel Ağ'dan sonradan açılabilir).

### Tarayıcıdan

**0.7.0'dan beri tarayıcıdan giriş engellidir.** Sunucu yalnızca Ipchat masaüstü uygulamasının kimliğini (`IpchatDesktop/<sürüm>` ifadesi) taşıyan istekleri kabul eder; tarayıcıda sunucu adresini açınca "Ipchat yalnızca masaüstü uygulamasından açılır." sayfası çıkar. Bu **gerçek bir güvenlik kapısı değildir**: bu ifade taklit edilebilir, yalnızca yanlışlıkla tarayıcıdan girmeyi önler. Sunucu bilgisayarında geliştirici ortam değişkeni `IPCHAT_ALLOW_BROWSER=1` tarayıcıya yeniden izin verir (denenmedi).

### Eski yöntem (yalnızca sunucu, Windows)

`kurulum.bat` ile Node.js'i kendisi kurup sunucuyu arka planda çalıştırabilir. Durdurmak `durdur.bat`, elle başlatmak `baslat-gizli.vbs`, kaldırmak `kaldir.bat`. Masaüstü uygulaması varken bu yola gerek yoktur.

---

## Kullanım

### Kısa kullanım kılavuzu

Uygulamadaki **Yardım (?)** menüsünün aynısıdır.

**Mesajlaşma**

- Soldan bir kişiye ya da gruba tıkla, altta yazıp Enter ya da Gönder ile yolla.
- Mesajın üstüne gelince Yanıtla çıkar; alıntılı yanıt yazarsın. Alıntıya tıklayınca asıl mesaja gidersin.
- Yüz simgesi emoji panelini açar (arama, kategoriler, son kullanılanlar).
- Sohbetin üstündeki büyüteç, o konuşmada arama yapar.
- Soldaki kırmızı nokta okunmamış mesaj demektir; uygulama kapalıyken gelenler de görünür.

**Dosya gönderme**

- Ataç simgesiyle bir ya da birden çok dosya seç; dosyalar sırayla gider. Dosyayı pencereye sürükleyip bırakmak da olur.
- Sınır 25 MB. Gönderim sürerken İptal ile o dosyayı durdurabilirsin.
- Resme tıklayınca büyür; İndir ile özgün adıyla kaydedersin. İlet, dosyayı başka kişiye ya da gruba tekrar yüklemeden yollar.

**Gruplar**

- Yeni grup: kenar çubuğundaki grup düğmesinden ad ve üyeleri seç.
- Grup ayarlarında ad değiştirme, üye ekleme ve üye çıkarma, grubu silme vardır; bunları grubu kuran kişi ve yönetici yapar. Sonradan eklenen üye eski mesajları görmez.
- Grup silinince içindeki tüm mesajlar herkes için silinir; geri alınamaz.
- Kurucu olmayan herkes Grup ayarlarından Gruptan ayrıl diyebilir; ayrılınca grubu ve eski mesajları göremez.

**Klasörler**

- Soldaki Klasörler düğmesi (sarı klasör simgeli) ortak klasörleri ayrı bir pencerede açar; düğmeye yeniden basınca ya da pencereyi kapatınca kapanır. Tepsi menüsündeki "Klasörler penceresi" kutusu da aynı işi yapar. Klasörler sunucuda ya da bir bilgisayarda durur; yönetici klasör açar ve kimin ne yapabileceğini belirler.
- Yetkiler: okuma (indirir), yazma (dosya ve alt klasör ekler), tam (herkesinkini de siler, alt klasör siler).
- Dosya listesi Gezgin gibi bir tablodur: Ad, Tarih, Tür, Boyut, Bırakan. Sütun başlığına tıklayınca sıralanır.
- Alt klasör açmak için "Yeni klasör"e bas; klasöre tıklayınca içine girersin, üstteki yoldan geri dönersin. Alt klasörü silmek içindekileri de siler.
- Yönetici penceresinde yetkiler kutucuklarla verilir: her kişi için Okuma, Yazma, Tam yetki. En üstteki "Herkes" satırı yalnızca toplu seçim içindir, kaydedilmez; sonradan açılan hesaplara yetki otomatik gelmez.
- Yönetici, kendi bilgisayarındaki bir klasörü "Bu bilgisayardan paylaş…" düğmesiyle de paylaşabilir (tepsideki menüyle aynı).
- Alt klasördeyken ↑ düğmesi üst klasöre çıkarır. Klasörün üzerine gelince ve listede "Konumu" yazar: sunucuda duruyorsa "sunucu", bir bilgisayardaysa o kişinin adı.
- Yazma yetkisi yalnızca kendi bıraktığın dosyayı silmeye yeter; başkasının dosyasını silmek için tam yetki gerekir.
- Aynı adlı dosya yüklenirse hiçbiri ezilmez; yenisi "ad (2).uzantı" adıyla eklenir. Sınır 200 MB.

**Durum ve bildirim**

- Başlıktaki Durum düğmesinden Çevrimiçi, Meşgul gibi bir durum ve kısa bir yazı seçersin; herkes görür.
- Masaüstü uygulamasında aynı panelden bildirimleri sessize alabilirsin.
- Kişinin yanındaki dolu nokta çevrimiçi, boş halka çevrimdışı demektir.

**Profil ve tema**

- Adına tıklayınca Profilim açılır: görünen ad, ünvan ve resim (hazır avatarlar da var).
- Tema düğmesi renk temasını değiştirir (koyu, açık, cam ve daha fazlası; Otomatik sistemi izler). Takvim de aynı temayı kullanır.

**Takvim ve hatırlatıcı (masaüstü)**

- Kenar çubuğundaki Takvim anahtarı takvimi ve hatırlatıcıları açar ya da kapatır; kapalıyken hatırlatıcı çalmaz.
- Tepsi simgesinden Takvimi göster: iş ekler, saatli hatırlatıcı kurarsın. Yapıldı işareti onay ister; yapılanlar alta iner.
- Hatırlatıcılar yalnızca Ipchat çalışırken çalar.

**Yönetici**

- Hesaplar: yeni kayıtları onaylar ya da reddeder, hesap kapatır, kullanıcıyı siler, eski dosya temizliğini yönetir.

### İlk açılış

Ipchat'i ilk açtığında sohbet yerine bir **bilgilendirme ekranı** çıkar ("Ipchat'i kullanmaya başlamadan önce"). Ekran kısaca şunu söyler:

- Ipchat yalnızca okulun kendi yerel ağında çalışır; mesajlar ve dosyalar internete ya da bir buluta gitmez, yalnızca sunucu olarak seçilen bilgisayarda durur.
- Veri aynı ağ içinde **şifrelenmeden (açık) taşınır**; ağa girebilen ve araya girmeyi bilen biri okuyabilir. Kimlik doğrulama basittir (kullanıcı adı, şifre, cihaza bağlı PIN).
- Mesajlar ve hesaplar sunucu bilgisayarında durur; o bilgisayarı korumak ve yedeğini almak okulun sorumluluğundadır. Sunucu internete açılmamalıdır.
- Bu yüzden **hassas bilgiyi** (öğrenci kişisel verileri, sağlık ve kimlik bilgileri, sınav soruları, maaş ve banka bilgileri) Ipchat'ten göndermemelisin.
- Altta Ipchat'in kaldırıldığında ne sileceği yazar (yukarıdaki "Kaldırma ve veri" bölümüyle aynı kural).

**İlerlemek için iki ayrı kutuyu işaretlemen gerekir:** "Yukarıdaki sınırları okudum, anladım" ve "Kaldırma kuralını okudum, anladım". İkisi de işaretlenmeden **Devam et** düğmesi pasif kalır. **Çık** düğmesi yalnızca uygulamayı kapatır; hiçbir şey kaydedilmez, bir sonraki açılışta ekran yine çıkar. Onay verilmeden Ipchat sunucu aramaz, hiçbir sunucuya bağlanmaz, kayıtlı sunucu modunu başlatmaz, tepsi ikonu koymaz ve yeni bir otomatik başlatma kaydı eklemez.

Ekran **her kullanıcı için bir kez** çıkar. Bu sürüme ilk güncellemede de çıkar (aşağıdaki kutuya bak): 0.6.0'dan eski bir sürümden güncelleyen herkes, sunucu bilgisayarı dahil, onu bir kez görür. Sonraki güncellemelerde yeniden çıkmaz; yalnızca metnin içeriği önemli ölçüde değişirse ve sürüm numarası artırılırsa herkes yeniden onaylar. Onay ayar dosyasında tutulduğu için **her Windows kullanıcısı (profili) için ayrı** çıkar: aynı bilgisayarı iki kişi kendi hesabıyla kullanıyorsa ikisi de bir kez görür. Mac'te 0.5.0'daki kaldırma bildirimini görmüş olanlar da bu ekranı bir kez görür; eski bildirim kalktı, yerine bu ekran geldi.

> **Güncelleme günü, sunucu bilgisayarı için önemli (bu sürüme ilk güncellemede):** 0.6.0'dan eski bir sürümden güncellenen **sunucu bilgisayarında** ilk açılışta bu ekran çıkar ve **onaylanana kadar sunucu başlamaz; kimse bağlanamaz.** Yapılacaklar sırayla:
>
> 1. Sunucu bilgisayarını yeni sürüme güncelle.
> 2. **Önce o bilgisayarda** Ipchat'i masaüstü kısayolundan aç (Ipchat artık bilgisayar açılınca kendiliğinden başlamaz). Pencerede bu bilgilendirme ekranı görünür; **sunucu ise "Devam et"e basılana kadar başlamaz.** Ekran fark edilmezse kimse bağlanamaz, o yüzden sunucu bilgisayarının başına geçip ekrana bak.
> 3. İki kutuyu işaretleyip **"Devam et"e bas.** Sunucu ancak bundan sonra başlar.
> 4. Sonra diğer kullanıcılara haber ver; onlar da kendi bilgisayarlarında ekranı bir kez görür.
>
> Bu adım sonraki güncellemelerde gerekmez.

### İlk bağlantıda bilgi ekranı

Hiçbir sunucu hatırlanmıyorken ağda **tek bir** Ipchat sunucusu bulunursa uygulama artık hemen ve sessizce bağlanmaz; önce **"Ağda bir sunucu buldum."** ekranını gösterir: sunucunun adı ve adresi, "Bu bilgisayar bu sunucuya bağlanacak ve bir dahaki sefere kendiliğinden bağlanacak." cümlesi ve **5 saniyelik geri sayım**. İki seçenek vardır:

- **Bağlan** (ya da hiçbir şeye basmadan 5 saniye beklemek): sunucuya bağlanır ve onu hatırlar.
- **Başka bir adres yaz:** geri sayım durur, adres yazma ekranı açılır. Bu sunucu, uygulama yeniden açılana kadar bir daha önerilmez.

Bu ekran **yalnızca ilk bağlantıda** çıkar; sunucu hatırlandıktan sonra uygulama doğrudan bağlanır. İki ya da daha çok sunucu varsa eskisi gibi seçim listesi çıkar.

### Sunucu olmak

Uygulamayı aç; ağda sunucu bulamazsa çıkan ekranda **"Bu bilgisayar sunucu olsun"**a tıkla. Onay sorulur, sonra sunucu arka planda çalışmaya başlar — pencere veya terminal açılmaz. Tepsi menüsünde adres görünür, tıklayınca kopyalanır. Ayar hatırlanır; uygulama her açıldığında sunucu da başlar.

**Ağda zaten bir sunucu varsa bu seçenek görünmez**, yerinde "Ağda zaten bir sunucu var" yazar. İkinci bir sunucu kullanıcıları ikiye böler ve birbirlerini göremezler.

Kapatmak: tepsi menüsünden "Sunucu modunu kapat".

### Hesaplar

- Sunucuda **ilk açılan hesap yöneticidir** ve doğrudan girer.
- Sonraki herkes kayıt olur ama hesabı **"onay bekliyor"** durumunda kalır; yönetici onaylayana kadar giremez.
- Giriş: ilk seferde kullanıcı adı + şifre, sonra o cihaz için 4 haneli PIN.
- Giriş, kayıt, "onay bekliyor" ve PIN ekranlarında kısa **açıklama yazıları** vardır: hesabın varsa nasıl girileceği, yoksa kayıt olunacağı, hesabın yönetici onayıyla açıldığı (sunucuya ilk kayıt olan yönetici olur ve onay beklemez), onay gecikirse yöneticiye haber verilmesi, PIN unutulursa "Farklı hesapla giriş yap"la şifreyle girilmesi. İşlevler değişmedi, yalnızca yazı eklendi.

Yönetici **Hesaplar** ekranından bekleyenleri onaylar/reddeder, hesap kapatır/açar, başkasını yönetici yapabilir. Geri alınamayan işlemler (reddet, kapat, yöneticiliği al) onay sorar. Her satırda hesabın durumu (Onaylı / Onay bekliyor / Reddedildi / Kapatıldı) ve ayrıca o an **Çevrimiçi/Çevrimdışı** olduğu görünür — bunlar farklı şeylerdir. Kapatılan kullanıcının açık oturumu hemen düşer.

Tek yönetici şifresini kaybederse, sunucu bilgisayarında:

```bash
npm run reset-admin -- <kullanici-adi> <yeni-sifre>
```

### Mesajlaşma

- Soldaki listeden bir kişiyle veya **+ Yeni** ile kurduğun grupla sohbet et. Liste kalabalıklaşınca üstteki kutudan ara.
- Her mesajda saat, grup sohbetlerinde gönderenin adı, gün değişince "Bugün / Dün / 12 Kasım" ayracı görünür.
- Ataç ikonuyla ya da sürükle-bırak ile dosya ve resim gönderilir (0.6.2'de görünümü yenilendi, 0.6.3'te birden çok dosya sırayla gönderilir hâle geldi, 0.6.4'te sürükle-bırak düzeltildi; ayrıntı aşağıda).
- Soldaki listeden bir kişiye ya da gruba tıklayınca (zaten açık olana da), **Hesaplar** ekranı açıksa kapanır ve sohbet görünür (0.6.4; önceden Hesaplar açık kalıyordu). Bildirime tıklayınca da aynı şekilde sohbet açılır. **0.6.6'dan beri** (kişiye, gruba tıklayınca, zaten açık olana tıklayınca, listede Enter'a basınca ve bildirimden sohbet açılınca) imleç doğrudan **yazı kutusuna** gelir, yazmaya hemen başlayabilirsin. Bir pencere açıksa ya da dosya gönderimi sürüyorsa imleç taşınmaz. **Denenmedi** (yalnızca Linux'ta başsız tarayıcıda ölçüldü).
- **Grup yönetimi** (0.6.6). Grup sohbetinin başlığında **Grup ayarları** düğmesi vardır (grubun herkesi görür). Açılan pencerede grubun üyeleri listelenir. **Grubu kuran kişi ve sunucu yöneticisi** grubun **adını değiştirebilir** (en çok 60 karakter) ve **yeni üye ekleyebilir** (bir seferde en çok 100 kişi; hepsi ya da hiçbiri eklenir). Diğer üyeler adı yalnızca okur, ekleme ve ad değiştirme göremez. Yetki her işlemde sunucuda denetlenir. **Sonradan eklenen üye grubun eski mesajlarını görmez;** yalnızca eklendikten sonraki mesajları görür (bu kural sunucuda uygulanır, geçmiş, okunmamış sayısı ve canlı mesajlar için geçerlidir). Üye eklenince ya da ad değişince sohbette ortalanmış, soluk, kısa bir **bilgi satırı** çıkar (örn. "Burki, Ali'yi gruba ekledi"); bu satır bildirim üretmez, okunmamış sayılmaz, rozeti ve sayfa başlığını değiştirmez, İlet düğmesi yoktur. Bağlantı koptuktan sonra yeniden bağlanınca uygulama grupları ve açık sohbetin geçmişini yeniden çeker. **Denenmedi** (aşağıdaki "Sınırlar").
- **Konuşmada arama** (0.6.7). Sohbet başlığındaki **arama simgesine** basınca bir arama çubuğu açılır; yazdıkça açık konuşmadaki mesajlar ve dosya adları en yeniden eskiye listelenir, eşleşen kısım vurgulanır. Arama Türkçe harfleri ayırmaz ("isik" yazınca "IŞIK" ve "ışık" bulunur); birden çok sözcük yazarsan hepsi mesajda geçmelidir. Bir sonuca tıklayınca sohbet o mesaja kaydırılır ve kısaca vurgulanır; eski bir mesajsa çevresi yüklenir ve "En yeni mesajlara dön" bandı çıkar. Gruba sonradan eklenen üye, eklenmeden önceki mesajları aramayla da bulamaz; grup bilgi satırları sonuca girmez. Çok büyük konuşmalarda arama en son 20 000 mesajı tarar, aşılırsa "Daha eskilere bakılmadı" yazar. Sunucudan gelen web arayüzünün parçasıdır: önce sunucu güncellenmeli. **Denenmedi:** gerçek Electron, Windows ve Mac'te; yalnızca Linux'ta başsız tarayıcıyla ve testlerle ölçüldü.
- **Emoji seçici** (0.6.6). Yazı kutusunda ataç düğmesinin yanında yüz simgeli bir düğme vardır. Basınca emoji paneli açılır: üstte **Türkçe arama** (örn. "kalp", "kedi", "ates"; Türkçe harfleri ve ASCII karşılıklarını aynı sayar), **Son kullanılanlar** satırı (bu bilgisayarın tarayıcısında saklanır), altı kategori sekmesi ve yaklaşık 455 emoji. Bir emojiye tıklayınca yazı kutusunda imlecin olduğu yere (ya da seçili yazının üstüne) eklenir. Fareyle açınca imleç yazı kutusunda kalır, klavyeyle açınca arama kutusuna gider. Dosya gönderimi sürerken düğme pasiftir. **Sınırlar:** bayraklar ve ten rengi seçenekleri yok; emojinin görünüşü işletim sisteminin yazı tipine bağlıdır (Windows 10 ve 11 farklı çizer; Windows'ta nasıl göründüğü **denenmedi**), eski sistemlerde bazı birleşik emojiler (örn. öğretmen) iki ayrı simge görünebilir; panel açıkken seçilen son kullanılan yalnızca paneli bir sonraki açışta görünür; yaklaşık 70 emojinin arama sözcüğü yoktur ve bazı aramalarda sıralama beklenenden farklı olabilir. Windows'un kendi emoji paneli (Win+.) de her zamanki gibi çalışır, yazı kutusuna emoji yazar (denenmedi). 

**Dosya gönderme.**

- Dosya seçilince sohbetin altında bir **yükleme kartı** çıkar: dosyanın türüne göre ikon, adı, **gerçek boyutu**, **gerçek ilerleme çubuğu** (yüzde, sunucuya gerçekten giden bayt oranıdır; süs değildir) ve **İptal** düğmesi. İptal edersen kart sessizce kalkar, mesaj gitmez. Yükleme bitince dosya mesaj olarak görünür. Kart, gönderim sürerken başka bir sohbete geçsen de görünür; başka sohbetteyken kartın üstünde **"Alıcı: <ad>"** satırı çıkar ve İptal orada da çalışır.
- Gönderilmiş her dosya mesajı bir **dosya kartıdır**: tür ikonu (resim, PDF, Word, Excel, PowerPoint, metin, sıkıştırılmış, ses, video ya da "diğer"), ad ve boyut. **Kartın tamamı indirme bağlantısıdır.** Resimler eskisi gibi resim olarak görünür, altında ad ve boyutu yazar. Dosya, gönderenin verdiği **özgün adıyla** indirilir (Türkçe karakterli adlar için kullanıcı Windows'ta 2 Aralık'ta "hiç sorun olmadı" dedi; Mac'te **denenmedi**, bkz. "Sınırlar").
- **Program dosyaları** (`.exe`, `.msi`, `.bat`, `.cmd`, `.scr`, `.ps1`, `.vbs`, `.js`, `.jar`, `.lnk`, `.reg` gibi; `rapor.pdf.exe` gibi çift uzantıda sonuncusu sayılır) farklı, amber renkli bir ikonla ve **"Program dosyası: tanıdığın biri göndermediyse açma."** notuyla görünür. Hiçbir şey engellenmez, yalnızca uyarılır.
- **Birden çok dosya sırayla gönderilir** (0.6.3). Dosya seçicide birden çok dosya seçebilir ya da birkaçını birden bırakabilirsin; dosyalar seçildikleri sırayla, biri bitince diğeri gönderilir. Birden çok dosya seçildiğinde yükleme kartında adın yanında bir **"!"** işareti belirir; üzerine gelince (ya da dokununca/odaklanınca) "Birden fazla dosya seçtin; dosyalar sırayla gönderilir. İptal yalnızca gönderilen dosyayı durdurur." yazar. Kartın başında sıra etiketi (`1/3`, `2/3` gibi) görünür. **İptal**, yalnızca o an gönderilen dosyayı durdurur (sessizce); sıradaki dosyalar gönderilmeye devam eder. 25 MB'ı aşan dosya sıraya girmez, adıyla hata satırı çıkar; diğerleri gönderilir. Bir dosyanın yüklemesi sıradan bir nedenle (örneğin sunucu hatası) başarısız olursa o dosya için hata yazılır ve sıra devam eder. **Bağlantı koparsa** sıra durur ve "N dosya gönderilmedi (bağlantı koptu)." yazılır; sohbet ekranından çıkılırsa ya da başka biri giriş yaparsa başlamamış dosyalar gönderilmez ("N dosya gönderilmedi (sohbetten çıkıldı)."). Bir dosya (ya da sıra) hâlâ yüklenirken yenisi seçilirse o gitmez ve "Önceki dosya hâlâ gönderiliyor; bitince tekrar dene." yazılır. **0.6.3'ün hiçbir parçası gerçek bilgisayarda denenmedi** (bkz. "Sürüm geçmişi" ve "Sınırlar").
- **Resim görüntüleyici** (0.6.3). Sohbetteki bir resme tıklayınca (ya da klavyeyle Enter/Boşluk) resim uygulamanın içinde büyük görünür. **Esc**, **Kapat** düğmesi ya da resmin dışına tıklamak kapatır; **İndir** bağlantısı resmi özgün adıyla indirir. Küçük resim, yalnızca sunucunun kendi yükleme adresinden gelen ve program dosyası olmayan resimler için tıklanabilir. Türkçe karakterli adın indirilince doğru çıkması gerçek bilgisayarda **denenmedi**.
- **Sürükle-bırak** (0.6.4). Bir sohbet açıkken dosyayı pencerenin **herhangi bir yerine** (mesaj listesi, kenar çubuğu, başlık, yazı alanı) sürükleyip bırakabilirsin; sürüklerken ortada okunaklı bir "Dosyayı buraya bırak" paneli görünür. Birden çok dosya bırakırsan sırayla gönderilir (yukarıya bak). Dosya bırakmak sayfayı hiçbir zaman başka bir adrese götürmez. **Sohbet açık değilken ya da Hesaplar ekranı açıkken** bırakırsan dosya gönderilmez ve "Dosya göndermek için önce bir sohbet aç." bilgi satırı çıkar (bu cümle yeni, kullanıcı onayı bekliyor). **0.6.4'ün hiçbir parçası gerçek bilgisayarda denenmedi**; özellikle Windows'ta sürüklerken görünen kırmızı "yasak" işaretinin kalkıp kalkmadığı bilinmiyor (bkz. "Sürüm geçmişi" ve "Sınırlar").
- **İlet** (0.6.5). Gönderilmiş ya da alınmış her **dosya mesajının** (kart ya da resim) yanında küçük bir **İlet** düğmesi vardır. Basınca bir pencere açılır: kişiler ve gruplar listelenir (kendin hariç; şu anki sohbet de var, yani aynı sohbete yeniden gönderebilirsin), üstte bir arama kutusu bulunur. Bir satıra tıklayınca **aynı dosya hemen o kişiye ya da gruba gönderilir** (onay sorulmaz, dosya yeniden yüklenmez, mesaj metni boştur) ve "İletildi: <dosya adı> → <alıcı>" yazar; hata olursa hata satırı çıkar, sessiz kalmaz. **Sınır:** düğme yalnızca sunucunun *şimdiki* yükleme adresi biçimindeki dosyalarda çıkar; eski sürümlerden kalma, alışılmadık uzantılı (Türkçe harf, `-` ya da `_` içeren ya da 10 karakterden uzun uzantı) eski dosyalarda **İlet düğmesi yoktur**, çünkü sunucu o adresleri kabul etmez. Metin mesajı iletme yoktur; **Yanıtla/alıntıla 0.7.0'da geldi** (aşağıya bak). **0.6.5'in hiçbir parçası gerçek bilgisayarda denenmedi** (bkz. "Sürüm geçmişi" ve "Sınırlar").
- **En çok 25 MB.** Daha büyük dosya hiç yüklenmeden "Dosya çok büyük (en çok 25 MB)" uyarısı verir.
- Boyutu, dosya sunucuya ulaşınca sunucu diskten ölçer; gönderenin söylediğine güvenilmez. **0.6.2'den önce gönderilmiş dosyalarda boyut kayıtlı değildir**, o kartlarda boyut yazmaz (ikon ve ad görünür).

### Okunmamış mesajlar ve bildirimler

- Okunmamış mesajı olan kişinin satırında **kırmızı nokta** ve kalın ad belirir. Sayı sunucuda tutulur, yani **uygulama kapalıyken gelen mesajlar da** açılışta görünür.
- Mesaj geldiğinde, o sohbet açık ve pencere önde değilse işletim sistemi bildirimi gelir: başlıkta **gönderenin adı**, gövdede sadece "Yeni mesaj". **Mesaj içeriği bildirimde gösterilmez** (başkası ekrana bakabilir). Bildirime tıklayınca pencere öne gelir ve o sohbet açılır.
- Pencere başlığı toplam okunmamışı gösterir: `(3) Ipchat`. Tepsi ikonu ve Mac'te Dock rozeti bekleyen hesap + okunmamış mesaj toplamını gösterir.
- Sohbeti açınca, ya da pencereye geri dönünce nokta kaybolur.

### Genel

Pencere sabit boyutludur (800x620). Kapatınca tepsiye iner; tamamen çıkmak için tepsi menüsünden "Çık". Aynı anda tek örnek çalışır. **0.6.7'den beri uygulama bilgisayar açılınca kendiliğinden başlamaz;** masaüstündeki kısayoldan elle açılır (tepsi menüsündeki "Bilgisayar açılınca kendiliğinden başlat" kutusu işaretsiz gelir, istersen işaretlersin). Eski sürümlerin bıraktığı otomatik başlatma kaydı, 0.6.7'nin ilk açılışında bir kez silinir. **Sunucu bilgisayarında bunun sonucu:** bilgisayar yeniden başlayınca Ipchat'i biri elle açana kadar sunucu çalışmaz ve kimse bağlanamaz. Kişi listesi ve bekleyen hesaplar 3 saniyede bir yenilenir.

**Çevrimiçi / çevrimdışı göstergesi (0.6.6).** Kişi listesinde çevrimiçi kişi **dolu nokta**, çevrimdışı kişi **içi boş halka** ile gösterilir (yalnızca renk değil, **şekil** de farklıdır; 12 piksel; fareyle üstüne gelince ve ekran okuyucuda "Çevrimiçi" / "Çevrimdışı" yazar). Neden: açık temada çevrimdışı nokta neredeyse görünmüyordu (kontrast 1,93:1; yeni halka koyu ve açık temada 5,54:1 ve 4,70:1). **Sunucudan gelen web arayüzünün parçasıdır:** önce sunucu bilgisayarı güncellenmeli. **Denenmedi** (gerçek bilgisayarda görülmedi; yalnızca Linux'ta başsız tarayıcıyla ölçüldü).

**Cam temalar ve tema menüsü (0.6.7).** Koyu ve Açık'ın yanına dört **cam** tema geldi: **Okyanus camı** ve **Gece camı** (koyu), **Buz camı** ve **Lavanta camı** (açık). Kenar çubuğu, sohbet başlığı, yazı alanı, pencereler, emoji paneli ve tema menüsü yarı saydam ve hafif bulanıktır; mesaj listesi bulanık değildir. Bilgisayarda "saydamlığı azalt" ayarı açıksa ya da tarayıcı bulanıklığı desteklemiyorsa yüzeyler düz ve opak olur. Menü artık **Düz** (Koyu, Açık), **Cam** (dört tema) ve **Otomatik** diye gruplanmıştır; Otomatik yalnızca Koyu ile Açık arasında seçer, cam tema seçmez. Hiç seçim yapmayan kullanıcı değişiklik görmez. **Sunucudan gelen web arayüzünün parçasıdır: önce sunucu bilgisayarı güncellenmeli;** 0.6.6 masaüstü istemcisi yeni sunucuya bağlanırsa cam tema seçimini tanımaz ve her açılışta Koyu'ya döner. **Denenmedi:** gerçek bilgisayarda görünüm, zayıf okul bilgisayarlarında kaydırma akıcılığı, Windows başlık çubuğu/tepsi rengi, "saydamlığı azalt" ayarı; yalnızca Linux'ta başsız tarayıcıyla ölçüldü.

**Tema (0.6.5).** Üç seçenek var: **Koyu** (varsayılan; 0.6.1'den beri aynı lacivert görünüm), **Açık** ve **Otomatik** (bilgisayarın açık/koyu ayarını izler, ayar değişince anında uyar). Menü, soldaki kenar çubuğunun üst kısmında **Hesaplar** ile **Çıkış** arasındaki küçük, yarısı dolu daire simgesidir (üzerine gelince "Tema" yazar; yazı yerine simge seçildi, çünkü yönetici kullanıcı adını sıkıştırıyordu). Seçim **bilgisayar başına** saklanır (tarayıcıda `localStorage`; masaüstü uygulamasında ayrıca `config.json`, uygulamada o geçerlidir). Bağlantı ve ilk açılış ekranları ile pencere açılırken görünen ilk renk de seçilen temaya uyar. Hiç seçim yapmayan kullanıcı değişiklik görmez (Koyu kalır). **Sohbet ekranlarının teması sunucudan gelir; bu yüzden önce sunucu bilgisayarını güncelle.** **Sınır:** eski bir masaüstü istemcisi yeni sunucuya bağlanırsa **Otomatik** her zaman koyu çıkar (Açık yine çalışır). Açık temayı seçen masaüstü kullanıcısı, bağlandığı sunucu adresi ilk kez değiştiğinde bir kez açık→koyu→açık yanıp sönme görebilir. **Denenmedi:** 0.6.5 hiçbir gerçek bilgisayarda kurulmadı; Windows'ta pencerenin en üstündeki şeridin (başlık çubuğu), tepsi menüsünün ve yerel pencerelerin seçilen temaya uyup uymadığı, gerçek Electron'da ayarın yazılması ve ilk açılış rengi ile Mac bilinmiyor. Yalnızca Linux'ta başsız tarayıcıyla ölçüldü.

### Sunucu kimliği

Ipchat'in sunucusu ilk açıldığında kendine bir **kimlik** (bir anahtar çifti) üretir ve `server-data` klasöründe saklar. Masaüstü uygulaması bağlandığı sunucuyu bu kimlikle **tanır ve hatırlar**. Sohbet sayfasını açmadan önce sunucuya bir "kimlik sorusu" sorar ve yanıtın, o kimliğin gizli anahtarıyla imzalandığını denetler. Böylece kendini sunucu diye **tanıtan** ama gizli anahtarı bilmeyen bir bilgisayar (örneğin ağda yeni kurulmuş ikinci bir Ipchat sunucusu) yakalanır ve uyarı ekranı çıkar. Kimlik adrese (IP) bağlı değildir, yani sunucunun adresi değişse bile aynı sunucu olarak tanınır. **Bu denetim her kötü niyeti durdurmaz;** neyi durdurmadığı aşağıdaki kutuda ve "Sınırlar"da yazılı.

- **İlk bağlantıda soru sorulmaz.** Daha önce hiçbir sunucu hatırlanmadıysa uygulama bağlandığı sunucunun kimliğini sessizce kaydeder. Hatırlanan bir **kimlik** yokken ağda **tam bir** sunucu bulunursa seçim listesi de gösterilmez: uygulama (0.6.2'den beri önce 5 saniyelik "Ağda bir sunucu buldum." bilgi ekranını gösterip, bkz. "İlk bağlantıda bilgi ekranı") ona kendiliğinden bağlanır ve hatırlar. Liste yalnızca **iki ya da daha çok** sunucu bulunursa çıkar ve hangisine bağlanacağını sen seçersin. Tek istisna tepsideki **"Başka bir sunucuya bağlan…"**: orada ağda tek sunucu olsa bile tek girişli liste gösterilir (az önce ayrıldığın sunucuya kendiliğinden geri bağlanılmasın diye).
- Sunucu modunu açan bilgisayar kendi sunucusunun kimliğini kendi klasöründen okuyup denetler ve soru sormadan hatırlar.
- Bir kez hatırlanan kimlik, sonraki bağlanışlarda her seferinde denetlenir. Eşleşiyorsa hiçbir şey görmezsin.

**"Bu sunucu daha önce bağlandığın sunucu değil" ekranı.** Bağlandığın sunucunun kimliği hatırlananla **farklıysa** (ve ağda hatırlanan kimliği taşıyan başka bir sunucu bulunamadıysa) uygulama bağlanmadan önce bu ekranı gösterir, sunucunun adını, adresini ve kısa bir kimlik kodunu (`A1B2-C3D4-E5F6` gibi) yazar. İki düğme vardır:

- **Vazgeç** (önerilen, varsayılan): bağlanmaz, adres/sunucu seçme ekranına döner. Bu ekranı beklemiyorsan bunu seç; ağdaki başka bir bilgisayar sunucu gibi davranıyor olabilir.
- **Bağlan ve yeni sunucuyu hatırla:** yalnızca sunucu bilgisayarının **değiştirildiğini** ya da Ipchat'in **yeniden kurulup verilerin silindiğini** biliyorsan seç. Eski kimlik silinir, yenisi hatırlanır; ekran bir daha çıkmaz.

Eski sürümde (0.6.0'dan önce) çalışan bir sunucu kimlik veremez. Daha önce kimlik hatırlanmadıysa ona bağlanmaya devam edilir; kimliği hatırlanmış bir istemci kimliksiz bir sunucuya gelirse aynı ekran ("Bu sunucu kimlik bilgisi vermiyor (eski sürüm olabilir)") çıkar. Bu yüzden kimlik açısından güncelleme sırası önemli değildir (hiçbir sırada uyarı beklenmez); ekran yalnızca sunucu eski sürüme geri alınırsa çıkar. (Bu, yukarıdaki "İlk açılış" onayından ayrı bir konudur: o, bu sürüme ilk güncellemede her kullanıcıda, sunucu bilgisayarında da bir kez gerekir.)

**Yalnızca bir kimlik hatırlanır.** İki ağ arasında taşınan bir dizüstü (okul ile ev) ya da bir sunucudan öbürüne geçen bilgisayar her geçişte bu ekranı görür; bu beklenen davranıştır. Aynı şekilde tepsi menüsündeki **"Başka bir sunucuya bağlan…"** (eski adıyla "Sunucuyu değiştir") ve **sunucu modunu kapatmak hatırlanan kimliği de siler** (hatırlanan adresle birlikte), yani bundan sonra bağlandığın ilk sunucu soru sorulmadan hatırlanır ("Başka bir sunucuya bağlan…" ağda tek sunucu olsa da seçim listesini gösterir).

> **Ne yapar, ne yapmaz:** kimlik denetimi, kimlik sorusunu yanıtlayanın sunucunun gizli anahtarını bildiğini kanıtlar. Ama ağdaki bir bilgisayar bu soruyu **gerçek sunucuya iletip** yanıtı aynen geri verirse denetimden geçer ve ardından kullanıcıya **kendi giriş sayfasını** gösterip şifreyi toplayabilir. Bunun için cihazların arasına girmesi gerekmez; sunucu aramasına yanıt vermesi yeter. Özellikle hatırlanan adres yanıt vermediğinde (sunucunun adresi değişti ya da sunucu yeniden başlıyor) uygulama, ağda bu kimliği doğrulayan **ilk adaya** sorusuz bağlanır; hangi adayın önce geldiğini yanıtların sırası belirler. **0.7.0'dan beri** bu aktarma açığı kanal bağlamayla kapatıldı: kimlik imzası, bağlantının gerçekte sunduğu TLS sertifikasının parmak izini de kapsar, aktarıcı başka sertifika sunacağı için yakalanır; trafik de şifrelenir. İlk bağlanışta (hiçbir şey hatırlanmıyorken) kimlik yine sorusuz sabitlenir. Gerçek ağda denenmedi (bkz. Sınırlar).

---

## Kaldırma ve veri

Kaldırırken **ne silineceği sorulmaz**. Ne silineceği şudur:

- **Çalışanların (istemci) bilgisayarında her şey silinir:** program, ayarlar, otomatik başlatma, kayıt defteri girdileri, güvenlik duvarı kuralları ve `ipchat-desktop` veri klasörünün tamamı. Bu işlem geri alınamaz. (İstisnalar aşağıda: Windows'taki "Bilinen sınır" ve Mac'te uygulamayı yalnızca Çöp Kutusu'na atmak.)
- **Sunucu olan bilgisayarda da aynı şeyler silinir, yalnızca hesaplar ve mesaj geçmişi silinmez.** Bunlar `server-data` klasöründe durur. İstersen bu klasörü elle silebilirsin. Windows'ta kaldırma bittiğinde Ipchat bu klasörün nerede olduğunu sana söyler (sessiz kaldırmada mesaj çıkmaz); Mac'te yol, onay penceresinde kaldırmadan önce görünür ve sonrasında bir şey çıkmaz. Windows'ta çok nadir olarak klasör geri konamazsa hesaplar ve mesajlar `%APPDATA%\ipchat-server-data-tmp` klasöründe kalır. Ipchat'i bir sonraki açışında bunu sana bir pencereyle söyler ve o klasörü **kendiliğinden silmez**. Geri almak için: Ipchat'i kapat; `%APPDATA%\ipchat-desktop` klasöründe yeni, boş bir `server-data` oluşmuşsa onu sil; sonra `ipchat-server-data-tmp` klasörünü `%APPDATA%\ipchat-desktop` içine taşı ve adını `server-data` yap. (Dosya Gezgini adres çubuğuna `%APPDATA%` yazarak o klasöre gidebilirsin.)
- **Takvimdeki hatırlatıcılar da silinir** (`reminders.json`, bu bilgisayara özeldir). Saklamak istersen kaldırmadan önce takvimde sağ tık → "CSV'ye aktar…" ile dışa aktar.
- **Güncelleme sırasında hiçbir şeye dokunulmaz.** Yeni sürümü üstüne kurmak ayarları ve mesajları silmez. (Bu, silme konusudur; 0.6.0'a ilk güncellemede çıkan bir kerelik ilk açılış ekranı için "İlk açılış" bölümüne bak.)

`server-data` klasörü: Windows `%APPDATA%\ipchat-desktop\server-data`, Mac `~/Library/Application Support/ipchat-desktop/server-data`.

### Yedek almak

Hesapları ve mesaj geçmişini yedeklemek için **`server-data` klasörünün tamamını** kopyala (USB'ye, başka bir klasöre). Geri almak için aynı klasörü yerine koy.

**Sunucuyu yeni bir bilgisayara taşırken** `server-data` klasörünün tamamını taşı: **sunucunun kimliği de onunla gelir** ve kullanıcılar hiçbir uyarı görmez. Klasör taşınmazsa yeni sunucu yeni bir kimlik üretir ve **her kullanıcı "Bu sunucu daha önce bağlandığın sunucu değil" ekranını bir kez görür** (bkz. "Sunucu kimliği"). Aynısı `server-data` silinirse de olur.

> **Eski yedeği geri koyarken dikkat:** 0.6.0'dan **önce** alınmış bir yedekte kimlik dosyaları (`identity.key`, `identity.pub`) yoktur. Böyle bir yedeği `server-data` yerine koyarsan sunucu açılışta **yeni bir kimlik** üretir ve **her kullanıcı "Bu sunucu daha önce bağlandığın sunucu değil" ekranını bir kez görür.** Kullanıcılara önceden haber ver.
>
> **Yarım geri yükleme:** `identity.pub` dosyası geri konup `identity.key` konmazsa (ya da `identity.key` bozuksa) sunucu **başlamaz**; yeni kimlik üretmez, hiçbir dosyayı silmez. Ipchat bunu "Sunucu başlatılamadı: sunucunun kimlik dosyası bozuk ya da eksik." penceresiyle söyler ve ne yapılacağını adım adım yazar: `server-data`'yı silme; tam yedekten iki kimlik dosyasını birlikte geri koy; yedek yoksa ikisini klasörden başka bir yere taşı (o zaman yukarıdaki gibi herkes bir kez değişim ekranını görür).

> **Yedeği koru:** kimliğin gizli anahtarı `server-data` içindeki **`identity.key`** dosyasındadır, yani yedeğin içinde de bulunur. Yedeği eline geçiren biri sunucuyu taklit edebilir; yedek diski/USB'yi güvende tut.

> **Dikkat:** içindeki `ipchat.db` dosyası tek başına kopyalanmaz. Uygulama açıkken bu dosya boş (4 KB) görünebilir; son kayıtlar yanındaki `ipchat.db-wal` dosyasında durur. Yalnızca `ipchat.db`'yi kopyalarsan yedek eksik olur. **Klasörün tamamını kopyala**, en güvenlisi de uygulama kapalıyken kopyalamaktır.

- **Windows:** Ayarlar → Uygulamalar → Ipchat → Kaldır. Kural kurulumun sonunda bir kez, kaldırma bittiğinde bir kez daha yazılır. Sessiz kaldırma da aynı şeyleri siler, yalnızca ekrana mesaj çıkarmaz.
  **Bilinen sınır:** standart bir kullanıcı kaldırmayı başka bir yönetici hesabının parolasıyla yükseltirse kaldırıcı o hesabın profiline bakar; kendi verisi kalabilir. O zaman `%APPDATA%\ipchat-desktop` klasörünü elle sil.
  Aynı şey **birkaç kişinin kullandığı bilgisayarda** da olur: kaldırıcı yalnızca kaldırmayı yapan hesabın verisini ve otomatik başlatma kaydını temizler; diğer kullanıcıların her birinde kendi `%APPDATA%\ipchat-desktop` klasörü ve otomatik başlatma kaydı kalır. Onları o kullanıcılar kendi hesaplarından elle silmelidir.
- **Mac:** Mac'te kurulum adımı yoktur, o yüzden bu kural uygulama **ilk açıldığında**, yukarıdaki "İlk açılış" ekranında yazılır. Kaldırmak için tepsi menüsünden **"Ipchat'i tamamen kaldır…"** seçilir. Çıkan onay penceresi aynı kuralı tekrar anlatır; seçili düğme **Vazgeç**'tir. Uygulamayı yalnızca Çöp Kutusu'na atarsan sunucu süreci ve veri geride kalır.

---

## Sorun giderme

**Cihazlar birbirini görmüyor.** Çoğu zaman ağ sorunudur, uygulama değil. Mesh/tekrarlayıcılı modemlerde "istemci yalıtımı" açık olabilir ya da cihazlar farklı düğümlere bağlıdır. Hızlı test: iki cihazı bir telefonun hotspot'una bağlayıp dene — orada çalışıyorsa sorun ağdadır.

**Kurum bilgisayarları (GPO).** Güvenlik duvarı grup ilkesiyle yönetiliyorsa yerel kurallar uygulanmaz ve başkaları sunucuya bağlanamayabilir. Uygulama bunu fark edip uyarır. Böyle bilgisayarlar **istemci** olarak sorunsuz çalışır; sunucuyu güvenlik duvarını yönetebildiğin bir bilgisayara kur.

**Mac'te "hatalı/zedelenmiş" uyarısı.** Karantinadır, yukarıdaki `xattr -cr` komutu çözer. Uygulama ücretli Apple sertifikasıyla imzalı olmadığı için her yeni sürümde tekrar gerekir.

**Sunucu adresini bulma.** Windows `ipconfig` → "IPv4 Address"; Mac `ipconfig getifaddr en0`.

---

## Geliştirme

Node.js **22.5+** gerekir (`node:sqlite` için).

```bash
npm install                 # tüm workspace'ler
npm run dev                 # sunucu (3000) + web arayüzü (5173)
npm run build               # web arayüzünü derler (web/dist)
npm start                   # tek port: 3000 hem API/socket hem arayüz
npm start -w desktop        # masaüstü uygulaması (önce sunucu gerekir)
```

Testler (`node:test`, ek kütüphane yok):

```bash
npm test -w server
npm test -w web
npm test -w desktop
```

### Yapı

| Klasör | İçerik |
|---|---|
| `server/` | Express + Socket.IO + `node:sqlite`. Hesaplar, mesajlar, gruplar, okunmamış takibi, yönetici uçları, UDP keşif yanıtı (41234). |
| `web/` | React + Vite + zustand arayüzü. Sunucudan servis edilir; masaüstü uygulaması da aynı arayüzü gösterir. |
| `desktop/` | Electron kabuğu. İstemci + sunucu modu, tepsi ikonu, bildirim köprüsü, sunucu keşfi. |
| `docs/superpowers/` | Tasarım belgeleri (`specs/`) ve uygulama planları (`plans/`). |

### Yayın

Derleme ve dosyalar GitHub Actions ile üretilir, bilgisayara bağlı değildir:

1. `desktop/package.json` içindeki `version` alanını artır.
2. GitHub'da **Releases → Draft a new release**, etiket olarak `test-0.9.13` gibi bir ad yaz ve yayınla.
3. İş akışı derler, `.exe` ve Mac zip'ini o Release'e ekler (~3 dakika).

---

## Sürüm geçmişi

Kurulum dosyaları [Releases](https://github.com/upburak/Ipchat/releases) sayfasındadır; her sürümün etiketi `test-0.5.0` gibidir. En yenisi en üstte.

| Sürüm | Tarih | Ne geldi | Gerçek bilgisayarda denendi mi? |
|---|---|---|---|
| **0.8.1** | 9 Ara 2026 | **Konuşmada arama düzeltmesi ve takvim iyileştirmesi.** Büyüteç art arda tıklanınca arama kutuları birikiyor ve Kapat çalışmıyordu (iki kardeş öğe aynı `key`'i taşıyordu); düzeltildi. Takvimde işi yapıldı işaretlemek artık onay ister ("Yapıldı olarak işaretlensin mi?"); yapılan iş soluk ve üstü çizili olur, listenin sonuna iner; her iş Yapıldı / Bekliyor / Yapılmadı etiketi taşır ve gün başlığında özet çıkar; işareti geri almak onaysız ve işi tekrar aktif yapar. Ay ızgarası yalnızca gereken haftaları çizer, iş listesi kayar. **Otomatik testler (sunucu 335, web 317, masaüstü 401) ve gerçek Chromium'da (Linux, sahte köprü) arama ile takvim akışı denendi; gerçek Windows/Mac'te DENENMEDİ.** Mac'te hiçbir şey denenmedi. |
| **0.9.12** | 11 Ara 2026 | **Klasör bilgisi sadeleşti + Yardım menüsü güncellendi.** Klasörde "Oluşturan" yerine "Konumu: sunucu" (sunucuda duran klasör) ya da "Konumu: <bilgisayar sahibinin adı>" (PC klasörü) yazar; "bilinmiyor" kalktı. Yardım menüsüne kutucuklu yetki, "Bu bilgisayardan paylaş…", ↑ düğmesi, Konumu ve silme kuralı eklendi. Testler (sunucu 400, web 315, masaüstü 444) geçti. Kullanıcı 0.9.11'de "Oluşturan" adlarını gördü, sorun yoktu; bu değişiklik **gerçek bilgisayarda denenmedi**, Mac denenmedi. |
| **0.9.11** | 11 Ara 2026 | **Klasör yönetimi ve liste yenilendi.** Yönetici penceresinde yetki artık kutucuklarla (Okuma / Yazma / Tam yetki; "Herkes" yalnızca toplu seçim aracı, kişiye özel ayar önceliklidir) ve "Bu bilgisayardan paylaş…" düğmesi var (tepsideki paylaşımla aynı akış). Dosya ve klasör listeleri Gezgin gibi sade ve sıkı; alt klasörde ↑ (üst klasöre çık) düğmesi; her klasörün altında ve fare ipucunda "Oluşturan: …" (eski klasörlerde "bilinmiyor"). PC klasörüne aynı adlı dosya artık tam yetkide de ezilmez (`ad (2)`). Testler (sunucu 400, web 315, masaüstü 444) ve Chromium'da ekranlar görüldü; **11 Aralık'ta kullanıcı pre-release'i gerçek bilgisayarda denedi: verilen kontrol listesinin hepsi "düzgün çalışıyor" dedi (genel söz; cihaz ve ayrıntı belirtilmedi). "Başkasının dosyasını silme" maddesinde silme düğmesi zaten görünmüyordu (yazma yetkisi yalnızca kendi dosyasını silebilir; beklenen davranış). Mac denenmedi.** Sunucu bilgisayarı önce güncellenmeli (veritabanına `created_by` sütunu eklenir; öncesinde `server-data` yedeği al). Sonradan kayıt olan hesaplara klasör yetkisi otomatik verilmez. |
| **0.9.10** | 11 Ara 2026 | **Güvenlik düzeltmeleri (PC klasörleri) ve klasör penceresi boyutunu hatırlar.** Bağımsız incelemede çıkanlar kapatıldı: yazma yetkisi olan biri görünmez karakterli adla başkasının dosyasını sahiplenip silebiliyordu; yeni dosya artık hiçbir koşulda var olanın üzerine yazmaz; Windows'ta çakışma yaratan adlar (sonda nokta/boşluk, `CON`, `nul`…) reddedilir; geçersiz alt klasör PC'de oluşmaz; klasör okunamazsa "kim bıraktı" kayıtları silinmez; yarım yüklemelerin eski geçici dosyaları temizlenir. Klasörler penceresi boyutunu ve konumunu hatırlar. Testler (sunucu 398, web 311, masaüstü 444) ve Linux'ta gerçek sunucu+ajan koduyla denendi; **gerçek Windows/Mac ve NTFS'e özgü durumlar DENENMEDİ.** Açık: PC diskinde kota yok; oturum silinse de açık ajan bağlantısı kopmaz. Sunucu bilgisayarı önce güncellenmeli. |
| **0.9.9** | 10 Ara 2026 | **Klasörler ayrı pencerede.** Kenar çubuğundaki Klasörler düğmesi (ve tepsideki "Klasörler penceresi" kutusu) takvim gibi aç/kapa yapar; solda klasörler, sağda yol çubuğu ve dosya tablosu. Yükleme, sürükle-bırak, alt klasör ve klasör yönetimi bu pencerede; sohbetteki gömülü panel kalktı (yalnızca eski sürümlü uygulamalar için yedek duruyor). Yardım menüsü güncellendi. Testler ve Chromium'da sayfa görüldü; **11 Aralık'ta kullanıcı gerçek bilgisayarda denedi: verilen kontrol listesinin (pencerenin açılıp kapanması, tepsi kutusu, alt klasör, yükleme, sürükle-bırak, çıkışta kapanma) hepsi "çalışıyor" dedi (genel söz; hangi bilgisayar ve ayrıntı belirtilmedi); Mac denenmedi, bağımsız güvenlik incelemesi YOK.** Sunucu bilgisayarı önce güncellenmeli. |
| **0.9.8** | 10 Ara 2026 | **Ortak klasörlerde alt klasör.** Klasörün içinde "Yeni klasör" ile alt klasör açılır, içine girilir, üstteki yoldan geri dönülür. Dosya bırakma ve sürükle-bırak bulunulan klasöre gider; aynı ad farklı klasörde olabilir. Alt klasörü silmek tam yetki ister ve içindekilerle birlikte siler. Sunucu klasöründe ve PC klasöründe çalışır. Yardım menüsü güncellendi. Sunucu ve gerçek sunucuya karşı tarayıcı testleri geçti; **gerçek Electron, Windows, Mac ve iki bilgisayar DENENMEDİ, bağımsız güvenlik incelemesi YOK.** Sunucu bilgisayarı önce güncellenmeli. |
| **0.9.7** | 10 Ara 2026 | **Küçük düzeltmeler.** Takvim her açılışta kapalı başlar. Klasörler paneli 5 saniyede bir kendini yeniler (çevrimdışı PC'nin listesi yenilenmez). Klasördeki dosya listesi Windows Gezgini gibi tablo oldu: Ad, Tarih, Tür, Boyut, Bırakan sütunları, başlığa tıklayınca sıralama. Paylaşılan klasörün içinde alt klasör varsa listede gösterilmez ve içindeki dosyalara erişilemez; panel bunu uyarı olarak söyler. Sohbet açılınca son mesaja inme ve yazı kutusuna odaklanma Chromium'da denetlendi (kişi ve grup, ikisi de çalışıyor). **Gerçek Electron, Windows ve Mac'te DENENMEDİ.** |
| **0.9.6** | 10 Ara 2026 | **Sunucu bilgisayarındaki (ve her PC'deki) klasör paylaşımı düzeltildi.** Paylaşan bilgisayarın sunucuya bağlantısı "websocket error" ile reddediliyordu, bu yüzden paylaşılan klasör yönetici listesinde hiç görünmüyordu. Neden: sunucunun tarayıcı engeli, bu bağlantıda masaüstü uygulaması kimliğini göremiyordu. **Aşama 2 (0.9.4/0.9.5) bu yüzden gerçek kullanımda hiç çalışmamıştı.** Gerçek HTTPS + tarayıcı engeli açık sunucuyla Node'da yeniden üretildi (hata) ve düzeltmeden sonra klasör listede çıktı. **Gerçek Electron, Windows ve Mac'te DENENMEDİ; paylaşılan klasörde indirme/bırakma/silme gerçek iki bilgisayarla DENENMEDİ.** |
| **0.9.5** | 10 Ara 2026 | **Paylaşılan klasör düzeltmeleri.** Tepsiden paylaşımı kaldırmak artık **onay ister** (varsayılan Vazgeç; dosyalara dokunulmaz, yöneticinin verdiği yetkiler silinir). Tepsideki **Paylaşılan klasörler** altına bağlantı durumu satırı eklendi: "Sunucuya bağlı", "Sunucuya bağlanıyor…", "Sunucuya bağlanılamadı: neden" ya da "Bağlı değil". Amaç, sunucu bilgisayarının kendi klasörü yönetici listesinde görünmeyince nedenini görmek; **bu hatanın kendisi düzeltilmedi, nedeni henüz bilinmiyor.** **Otomatik testler (masaüstü 435) geçti; Node'da gerçek HTTPS + sertifika sabitleme ile ajan bağlantısı denendi. Gerçek Electron, Windows ve Mac'te DENENMEDİ.** |
| **0.9.4** | 10 Ara 2026 | **PC'deki klasörü ortak yapma (okuma, dosya bırakma, silme) ve tema menüsü düzeltmesi.** Tepsideki **Paylaşılan klasörler → Klasör paylaş…** ile bir PC, bir klasörünü paylaşıma sunar; **sunucudaki yönetici yetki verene kadar kimse göremez**, yetkiyi (okuma, okuma ve yazma, tam yetki) yalnızca yönetici belirler. Klasör listesinde "PC: ad" etiketi çıkar; PC kapalıysa "çevrimdışı" yazar ve işlem yapılamaz. Dosyalar sunucuda saklanmaz, PC'den akıtılır; her işlem kayda yazılır. Alt klasör yok; **yalnızca Ipchat çalışan ve açık PC'deki klasör erişilir.** Tema menüsü, bazı bilgisayarlarda soldan kesiliyordu; artık kenar çubuğu içinde açılır. Sohbet ekranları sunucudan gelir: **önce sunucu güncellenmeli**, paylaşan PC'ler de 0.9.4 olmalı. **Otomatik testler (sunucu 394, web 307, masaüstü 434) geçti; gerçek sunucu + gerçek ajan koduyla düz HTTP'de uçtan uca deneme geçti. Gerçek Electron, Windows ve Mac'te, iki gerçek bilgisayarla ve ajanın sertifika sabitlemesi DENENMEDİ; bağımsız güvenlik incelemesi YAPILMADI.** |
| **0.9.3** | 9 Ara 2026 | **Gruptan ayrıl, takvim anahtarı, klasör simgeleri, cila.** Grup ayarlarında kurucu olmayan herkes **Gruptan ayrıl** diyebilir (kurucu ayrılamaz, grubu silebilir; ayrılınca "X gruptan ayrıldı" satırı çıkar). Kenar çubuğunda **Takvim aç/kapa anahtarı** (masaüstü); klasörler gerçek sarı klasör simgesi taşır. Menüler ve pencereler kısa animasyonla açılır ("hareketi azalt" açıksa olmaz). Yazı boyutları ve iç boşluklar tek ölçeğe toplandı; **hata metinleri suçlamasız ve ne yapılacağını söyleyecek biçimde yeniden yazıldı** (örn. "PIN eşleşmedi, tekrar dene."). Yardım menüsü güncellendi. Sohbet ekranları ve hata metinleri sunucudan gelir: **önce sunucu güncellenmeli.** **Otomatik testler (sunucu 381, web 306, masaüstü 416) geçti; 11 temanın sohbet ekranı ve Gruptan ayrıl akışı gerçek sunucuya karşı Chromium'da görüldü. Gerçek Electron, Windows ve Mac'te DENENMEDİ.** Bağımsız inceleme yapılmadı. |
| **0.9.2** | 9 Ara 2026 | **Arayüz düzeltmeleri.** Klasörler girişi simgeli ve vurgulu; Durum düğmesi adını da yazar; düğmelere fare üstü açıklaması eklendi; kullanıcı adı artık tam görünür (başlık iki satır); **Yardım (?) menüsü** eklendi; **takvim penceresi sohbet temasını (11 temanın hepsi, Otomatik dahil) izler**. Sohbet ekranları sunucudan gelir: **önce sunucu güncellenmeli.** **Otomatik testler (sunucu 379, web 306, masaüstü 416) geçti; nane cam temasında sohbet/klasör/yardım gerçek sunucuya karşı, takvim sahte verili köprüyle Chromium'da görüldü. Gerçek Electron, Windows ve Mac'te DENENMEDİ.** Bağımsız inceleme yapılmadı. |
| **0.9.1** | 9 Ara 2026 | **Klasör ve grup düzeltmeleri.** Ortak klasörde aynı adlı dosya artık hiç üzerine yazılmaz (yönetici dahil herkes için `ad (2).uzantı` olarak eklenir). **Gruptan üye çıkarma:** grubu kuran kişi ve yönetici, Grup ayarları'ndan üyeyi çıkarabilir (kurucu çıkarılamaz; çıkarılan eski mesajları görmez, sohbette bilgi satırı çıkar). **Grup silme:** kurucu ve yönetici grubu siler; **grubun tüm mesajları da herkes için silinir, geri alınamaz** (dosyalar diskte kalır, 7 gün sonra sahipsiz temizliğiyle toplanır). Üyenin kendi kendine çıkması yok. **Sunucu önce güncellenmeli.** **Otomatik testler (sunucu 379, web 306) geçti; arayüz gerçek sunucuya karşı, gerçek Windows/Mac'te DENENMEDİ.** Bağımsız inceleme yapılmadı. |
| **0.9.0** | 9 Ara 2026 | **Ortak klasörler (sunucuda), kullanıcı durumu ve bildirim anahtarı.** Yönetici sunucuda ortak klasör açar ve her kişiye ya da herkese **okuma / yazma / tam** yetkisi verir (varsayılan: kimse göremez). Okuma yetkisi yalnızca indirir; yazma yükler ve yalnızca kendi dosyasını siler; tam yetki herkesin dosyasını siler ve aynı adlı dosyanın üstüne yazar. Klasör düzdür (alt klasör yok), dosya sınırı 200 MB, yapılan her işlem (reddedilenler dahil) kayda geçer. Kişi satırında **durum** seçilir (Çevrimiçi, Okulda, Derste, Toplantıda, Dışarıda, Meşgul) ve en çok 40 karakterlik özel yazı eklenebilir; durum gece yarısı kendiliğinden sıfırlanır. **Bildirimleri kapat/aç** anahtarı eklendi (tepsi menüsü ve sohbet menüsü). Kendi durumunun sayfa yenilenince kaybolması düzeltildi. **Sunucu önce güncellenmeli; güncellemeden önce `server-data` klasörünün TAMAMI yedeklenmeli** (veritabanı göçü + yeni `shared` klasörü). Bilinen sınırlar: yöneticinin klasör/yetki değişiklikleri kayda yazılmaz; başka bilgisayardaki (PC) klasörler henüz yok; gruptan üye çıkarma ve grup silme hâlâ yok. **Otomatik testler (sunucu 374, web 305, masaüstü 407) geçti; gerçek sunucuda curl ile klasör açma/yetki/yükleme/indirme/silme/kayıt akışı çalıştı. Gerçek Windows/Mac'te, gerçek HTTPS sunucuda klasör yüklemesinde, 200 MB'lık gerçek ağ yüklemesinde ve web arayüzünün gerçek sunucuya karşı akışında DENENMEDİ.** Bağımsız inceleme yapılmadı. |
| **0.8.2** | 9 Ara 2026 | **Tema ve profil güncellemesi.** "Özel tema" (kendi renklerini seçme) kaldırıldı; daha önce Özel seçmiş olan Koyu temaya döner. Yeni temalar: Grafit ve Kum (düz), Orman camı, Gün batımı camı ve Nane camı (cam); toplam 11 tema. Profilim penceresinde 8 hazır kurumsal avatar seçilebilir. Takvim penceresi görev çubuğunda görünmez (Mac'te Dock'ta gizlenmeyebilir). Sohbet alanı uygulama penceresinin tamamını doldurur. **Otomatik testler (sunucu 335, web 285, masaüstü 399) geçti; avatar çizimleri Chromium'da gözle bakıldı. Gerçek Windows/Mac'te DENENMEDİ** (pencere uyumu, görev çubuğu, yeni temaların görünüşü, avatar kaydı). Bağımsız inceleme yapılmadı. |
| **0.8.0** | 5 Ara 2026 | **Takvim ve hatırlatıcı (isteğe bağlı, varsayılan kapalı).** Tepsi menüsünde "Takvim ve hatırlatıcılar" kutusu ve "Takvimi göster"; sunucu, bağlantı, otomatik başlatma ve kaldırma maddeleri tepsideki **Ayarlar ▸** alt menüsüne taşındı. Takvim çerçevesiz, boyutlandırılabilir bir penceredir (sağ tık: yeni hatırlatıcı, boyut, konumu sabitle, hep üstte, CSV'ye aktar / CSV'den al). Saatli iş vaktinde bir kez bildirilir; saatsiz iş 09:00'dan başlayarak yapıldı işaretlenene kadar saatte bir bildirilir. Veri yalnızca bu bilgisayardadır (`reminders.json`), sunucuya gitmez; **kaldırınca silinir** (önce CSV'ye aktarılabilir). Hatırlatıcılar yalnızca Ipchat çalışırken çalar. **Otomatik testler ve gerçek Electron (xvfb, Linux) denendi. Gerçek Windows'ta (9 Aralık, kullanıcının ekran görüntüsü ve sözü) takvim penceresi açıldı, iş eklendi, "gecikmiş" etiketi göründü, yapıldı işareti ve geri alınması çalıştı. DENENMEDİ:** bildirimin kendisi, pencerenin kenardan boyutlandırılması/sürüklenmesi, çok monitör, tepsi alt menüsü, kaldırma uyarısı, Mac'in tamamı. Takvim yalnızca açık/koyu temayı izler (cam/özel tema yok). |
| **0.7.1** | 4 Ara 2026 | 0.7.0 için küçük düzeltmeler: tema menüsünde kayıtlı özel tema yokken yinelenen "Özel" maddesi gizlendi (grup başlığı "Kendi renklerin"); kişiye tıklayınca sohbet son mesaja iner; pencere %10 büyüdü (880×682) ve ekranın ortasında açılır; yönetici "Sahipsiz dosyaları sil" düğmesi silinecek dosya yokken soluk görünür ve metin 7 gün kuralını açıklar. **Gerçek bilgisayarda denendi (4 Aralık, kullanıcının sözü ve ekran görüntüsü, Windows): tarayıcıdan `https://<sunucu IP>:3000` açılınca "Ipchat yalnızca masaüstü uygulamasından açılır." görüldü (tarayıcı engeli çalışıyor); 0.7.0'daki hesapların yerinde olduğu bildirildi.** Bu sürümdeki düzeltmelerin kendisi (menü, son mesaja inme, soluk düğme, pencere boyutu) **denenmedi**; 0.7.0'ın geri kalanı da (Yanıtla, Özel tema, dosya temizliği gerçek silme, TLS ayrıntıları, Mac) hâlâ denenmedi. |
| **0.7.0** | 3 Ara 2026 | **Yanıtla/alıntıla:** mesaja Yanıtla ile alıntılı cevap yazılır, alıntıya tıklayınca asıl mesaja gidilir; grupta sonradan eklenen üyeye eski mesaj alıntısı "görüntülenemiyor" diye gösterilir. **Özel tema:** tema menüsünden altı renk seçilir, kalan renkler türetilir, okunabilirlik (kontrast) korunur. **Eski dosyaların onaylı temizliği:** 90 günden eski dosyalar için konuşmanın tüm tarafları onaylarsa dosya sunucudan silinir, kartta "Dosya temizlendi" yazar; devre dışı hesaplar da onaylayıcı sayılır (onaylamazsa temizlik beklemede kalır); yönetici ekranından yetim dosyalar da silinebilir. **TLS + kanal bağlama + tarayıcı engeli:** trafik şifrelenir, sertifika sunucu kimliğine bağlanır, tarayıcıdan giriş engellenir; dosya kartı indirmesi uygulama içinden yapılır. **Dikkat:** tüm bilgisayarlar (sunucu ve istemciler) birlikte güncellenmeli; eski istemci yeni sunucuya bağlanamaz ve "Bu bilgisayarı sunucu yap" düğmesi yanlışlıkla etkin görünebilir (basma); güncellemeden önce `server-data` yedeği al (veritabanı göçü var). Eski "yalnızca sunucu" `kurulum.ps1` https'e uyarlandı, **PowerShell'de çalıştırılmadı**. **Gerçek bilgisayarda DENENMEDİ** (yalnızca Linux'ta testler, başsız Chromium ve xvfb altında gerçek Electron duman testi; Windows ve Mac denenmedi; NTFS/APFS'de dosya adı büyük-küçük harf davranışı ve günlük temizlik zamanlayıcısı gerçekte denenmedi). |
| **0.6.9** | 3 Ara 2026 | **Sürüm numarası görünür:** giriş ekranının altında ve kenar çubuğunun en altında "Ipchat v0.6.9" (bu, sunucudan gelen arayüzün sürümüdür); tepsi menüsünde de bu bilgisayardaki uygulamanın sürümü ("Ipchat v0.6.9 (bu bilgisayardaki uygulama)"). Başka değişiklik yok, 0.6.8 ile aynı (profil, kullanıcı silme). **Gerçek bilgisayarda denendi (3 Aralık, kullanıcının sözü: "hepsi ok"):** sürüm etiketleri, eski verinin korunması, kendi profilini düzenleme, canlı görünme, giriş adı gösterimi, yönetici profil düzenleme ve Sil için verilen kontrol listesinin tamamı sorunsuz bulundu. **Hangi bilgisayarda (Windows/Mac) ve maddelerin tek tek ayrıntısı bildirilmedi; Mac denendi sayılmaz.** |
| **0.6.8** | 3 Ara 2026 | **Profil:** her kullanıcı kendi görünen adını, ünvanını ve resmini düzenler (giriş adı sabit kalır; resim yoksa harf avatarı). Yönetici Hesaplar'da başkasının adını, ünvanını ve resmini de düzenler ve Kapat'ın yanında **Sil** yapar: silinen hesap kişi listesinden, gruplardan ve Hesaplar'dan kalkar, giriş adı yeniden alınabilir; grup mesajlarında eski mesajları "Silinmiş kullanıcı" adıyla kalır. Görünen ad giriş adından farklıysa "giriş adı: …" de gösterilir (taklit önlemi). **Bilinen sınır:** silinen kişiyle birebir yazışma sunucuda durur ama arayüzden açılamaz. **Güncellemeden önce `server-data` klasörünün yedeğini al:** ilk açılışta kullanıcı tablosu yeniden kurulur (eski veritabanında kayıpsız denendi). **Denenmedi:** gerçek Windows/Mac/Electron'da hiçbir parçası; yalnızca otomatik testler, Linux'ta başsız tarayıcı ve bağımsız inceleme. |
| **0.6.7** | 3 Ara 2026 | **Cam temalar:** Koyu ve Açık'a ek dört tema (Okyanus, Gece, Buz, Lavanta camı), gruplu tema menüsü. **Konuşmada arama:** açık konuşmada Türkçe harf duyarlı arama, sonuca tıklayınca mesaja gitme. **Otomatik başlatma kalktı:** uygulama bilgisayar açılınca kendiliğinden başlamaz (sunucu bilgisayarında yeniden başlatmadan sonra elle açılmalı); eski kayıt ilk açılışta silinir. **Bağlantı uyarısı:** sunucu seçim/elle adres ekranında "ağ bağlantın yoksa bu ekranı görürsün, 'Bu bilgisayarı sunucu yap'a basma" notu. **Denenmedi:** gerçek Windows/Mac'te hiçbir parçası (cam görünüm, kaydırma akıcılığı, otomatik başlatmanın silinmesi, arama); yalnızca otomatik testler ve Linux'ta başsız tarayıcı. |
| **0.6.6** | 2 Ara 2026 | **Grup yönetimi:** grubu kuran kişi ve sunucu yöneticisi gruba **yeni üye ekleyebilir** ve grubun **adını değiştirebilir** (başlıktaki "Grup ayarları" düğmesi; herkes üye listesini görür). Sonradan eklenen üye **eski mesajları görmez**. Üye eklenince ya da ad değişince sohbette kısa bir **bilgi satırı** çıkar (bildirim üretmez, okunmamış sayılmaz). **Emoji seçici:** yazı kutusunda yüz simgeli düğme; Türkçe arama, son kullanılanlar, altı kategori. **Kişiye ya da gruba tıklayınca imleç yazı kutusuna gelir.** **Çevrimiçi/çevrimdışı düzeltmesi:** çevrimiçi dolu nokta, çevrimdışı içi boş halka (açık temada artık seçilebiliyor). Bunlar sunucudan geldiği için **önce sunucu bilgisayarı güncellenmeli.** | **Kullanıcı denedi (3 Ara 2026, test ortamı; kullanıcının sözü): verilen 6 maddelik kontrol listesinin "tamamı sorunsuz".** Hangi bilgisayarda (Windows/Mac) denendiği ve maddelerin tek tek ayrıntısı bildirilmedi; Mac'te denendiği varsayılmaz. Ayrıca otomatik testler ve Linux'ta başsız tarayıcı ölçümü yapıldı. Liste şuydu: Windows'ta emoji görünümü ve Windows'un kendi emoji paneli (Win+.); grup üye ekleme ve ad değiştirme (iki bilgisayarda, biri yönetici ya da grubu kuran); yeni üyenin eski mesajları görmemesi; bilgi satırının bildirim üretmemesi ve okunmamış nokta bırakmaması; açık temada çevrimdışı halkanın görünmesi. Otomatik testler: sunucu 146, web 198, masaüstü 254. |
| **0.6.5** | 2 Ara 2026 | **Dosya iletme:** gönderilmiş ya da alınmış her dosya mesajında (kart ya da resim) **İlet** düğmesi; basınca kişi ve grup listesi açılır (aranabilir), tıklanan alıcıya aynı dosya yeniden yüklenmeden hemen gönderilir ("İletildi: … → …"). Eski, alışılmadık uzantılı yüklemelerde düğme yoktur. **Tema menüsü:** yeni **Açık** tema ve kenar çubuğunda **Koyu / Açık / Otomatik** seçimi (simge düğmesi, Hesaplar ile Çıkış arasında); seçim bilgisayar başına saklanır, varsayılan Koyu kalır. Sohbet ekranları sunucudan geldiği için **önce sunucu bilgisayarı güncellenmeli.** | **Kullanıcı 2 Aralık'ta denedi ve "herşey çalışıyor, problem yok" dedi (kullanıcının sözü, test ortamı; hangi parçaların ayrıca tek tek denendiği belirtilmedi). Ayrıntı için denenmediği açık kalanlar: Açık temada pencerenin üst şeridinin (başlık çubuğunun) ve tepsi menüsünün rengi, Otomatik seçeneğinin Windows ayarını izlemesi, Mac.** Yalnızca Linux'ta başsız tarayıcıyla (Chromium) ve gerçek sunucuyla ölçüldü: dosya iletme (PDF ve resim; başka kullanıcı, aynı sohbet, grup) tam 1 mesaj gönderdi, yeni yükleme isteği 0, hata yolları görünür satır verdi; her iki tema ve 16 ekran incelendi, Otomatik sistem ayarını izledi. Gerçek Electron'da ayar yazma, pencere ilk rengi, Windows başlık çubuğu ve tepsi, Mac ve gerçek okul monitörleri **denenmedi**. Otomatik testler: sunucu 114, web 153, masaüstü 254. |
| **0.6.4** | 2 Ara 2026 | **Sürükle-bırak düzeltildi:** açık bir sohbet varken dosyayı pencerenin herhangi bir yerine bırakınca gönderilir (liste, başlık, yazı alanı, kenar çubuğu dahil); sürüklerken "Dosyayı buraya bırak" kutusu okunur şekilde ortada görünür. Sohbet açık değilken ya da Hesaplar açıkken bırakırsan "Dosya göndermek için önce bir sohbet aç." yazar. **Hesaplar** ekranı açıkken kenar çubuğunda bir kişiye ya da gruba tıklayınca Hesaplar kapanır ve sohbet açılır. | **Windows'ta denendi (2 Aralık, test ortamı; kullanıcının sözü ve ekran görüntüsü):** sürüklerken imleçte "Kopyala" yazıyor (kırmızı yasak işareti yok), ortadaki panel okunuyor, bırakılan dosya (bir `.exe`, program uyarısıyla) sohbette görünüyor; sohbet kapalıyken bırakınca "önce bir sohbet aç" uyarısı çıktı; Hesaplar açıkken kişiye tıklayınca sohbet açıldı; uygulamanın içindeki bir resmi sürüklemek "izin vermiyor" (bırakılabilir bir hedef olmadı). **Denenmedi:** Mac, birden çok dosyanın sürükle-bırakla gönderilmesi, resim görüntüleyici. |
| **0.6.3** | 2 Ara 2026 | **Gerçek denemeden gelen düzeltmeler:** dosya seçicide artık **birden çok dosya** seçilebilir; seçilen dosyalar **sırayla** gönderilir (kartta `1/3` gibi sıra, adın yanında "!" işareti: "Birden fazla dosya seçtin; dosyalar sırayla gönderilir. İptal yalnızca gönderilen dosyayı durdurur."). **İptal** yalnızca o an gönderilen dosyayı durdurur, sıra sürer. Yükleme kartı başka sohbete geçince de görünür ("Alıcı: …"). Bağlantı kopunca sıra durur ve kaç dosyanın gönderilmediği yazılır. **Sohbetteki resme tıklayınca büyük görünür** (Esc ya da dışına tıklayınca kapanır, İndir bağlantısı var). Dosya yüklenirken yenisi bırakılınca "Önceki dosya hâlâ gönderiliyor; bitince tekrar dene." yazar. Dosya ve görüntüleyici ekranları sunucudan geldiği için **önce sunucu bilgisayarı güncellenmeli.** | **Kısmen denendi (2 Aralık, Windows sunucu + istemci, test ortamı; kullanıcının sözü ve ekran görüntüleri):** 0.6.2 kaldırılıp 0.6.3 kurulunca hesaplar ve konuşma geçmişi korundu; istemci sunucuyu buldu (bilgi ekranı), bağlandı ve geçmiş göründü. Türkçe karakterli dosya adlarıyla **"hiç sorun olmadı"**. Dosya seçicide **birden çok dosya seçimi çalıştı**; dosyalar yerel ağda çok hızlı gittiği için "!" ipucu görülemedi (beklenen). **Sorun bulundu:** dosyayı sohbete **sürükleyip bırakmak çalışmadı** (sürüklerken "Dosyayı buraya bırak" yazısı ve kesikli çerçeve çıkıyor, ama Windows'un kırmızı yasak işareti görünüyor ve yazı mesaj kartlarının üstüne biniyordu); **Hesaplar** ekranı açıkken bir kişiye tıklayınca sohbet açılmadı. İkisi de 0.6.4'te kodla düzeltildi (henüz denenmedi). Resim görüntüleyici için kullanıcı bir şey bildirmedi (denenmedi); Mac denenmedi. Otomatik testler: sunucu 114, web 118, masaüstü 241; Linux'ta tarayıcıyla (Playwright) ölçüm. |
| **0.6.2** | 2 Ara 2026 | **Dosya gönderimi görünümü:** dosya seçilince sohbette yükleme kartı (dosya türü simgesi, ad, gerçek boyut, gerçek yükleme çubuğu, İptal); gönderilen dosya kart olarak görünür ve indirirken özgün adı korunur; program dosyalarında (.exe gibi) uyarı notu; aynı anda tek dosya (fazlası için bilgi satırı); 25 MB'ı aşan dosya hemen bildirilir. **İlk bağlantı bilgi ekranı:** ağda tek sunucu bulununca uygulama bir anda bağlanmaz; "Ağda bir sunucu buldum." ekranı 5 saniye geri sayar (hemen bağlan ya da başka adres yaz). **Giriş ekranı açıklamaları:** giriş, kayıt, onay bekleme ve PIN ekranlarında "kaydın varsa şöyle, yoksa şöyle" yazıları. Ayrıca sunucu, bozuk biçimli bir mesajla kapatılamaz hâle getirildi ve Türkçe dosya adları bozulmuyor. Dosya ve giriş görünümleri sunucudan geldiği için **önce sunucu bilgisayarı güncellenmeli.** Yüklenen dosyalar sunucuda silinmez (ileriki iş). | **Denenmedi.** Yalnızca otomatik testler (sunucu 114, web 96, masaüstü 241) ve Linux'ta tarayıcıyla (Playwright) ölçüm yapıldı; gerçek Windows/Mac bilgisayarda, Electron içinde ve gerçek okul ağında hiçbir parçası denenmedi. Özellikle bakılacaklar: bilgi ekranı, Türkçe adlı bir dosyanın indirilince adının doğru çıkması, 0.6.1'den yükselen gerçek veritabanı. |
| **0.6.1** | 27 Kas 2026 | **Koyu tema:** bütün arayüz (giriş, sohbet, hesaplar, bağlantı ve ilk açılış sayfaları) göz yormayan koyu temada; renkler tek yerde toplandı ki ileride tema menüsü eklenebilsin (menü 0.6.5'te geldi). **Ağda tek sunucu varken** uygulama listeyi göstermeden bağlanır ve sunucuyu hatırlar (iki ya da daha çok sunucu varsa liste çıkar). Tepsideki "Başka bir sunucuya bağlan…" tek sunucuda da listeyi gösterir, kullanıcıyı geri atmaz. | Kullanıcı Windows **istemci** bilgisayarda denedi (27 Kas): kurulum ve ilk açılış onayları tamamlandı, **onaylardan sonra sunucuya otomatik bağlandı**, sorun bildirilmedi. **Bildirilmedi / denenmedi:** Windows başlık çubuğunun rengi, göz rahatlığı, sunucu bilgisayarında kurulum, tepsi akışı, Mac. Sohbet ekranlarının teması sunucudan gelir: koyu görmek için önce sunucu bilgisayarını güncelle. |
| **0.6.0** | 26 Kas 2026 | **İlk açılış onayı** (risk metni ve kaldırma kuralı, iki ayrı onay; onaylanmadan hiçbir şey çalışmaz) ve **sunucu kimliği** (uygulama bağlandığı sunucuyu tanır, değişirse bir kez sorar; kimlik dosyası bozuksa yöneticiye açıklama penceresi). Güncelleme gününde sunucu bilgisayarında önce "Devam et"e basılmalıdır. | Kullanıcı Windows **istemci** bilgisayarda denedi: ilk açılış ekranları çıktı ve onaylandı; bağlanmak yerine sunucu listesi çıktı (0.6.1'de değişti); kapatıp açınca doğrudan bağlandı. **Denenmedi:** sunucu bilgisayarında kurulum ve "Devam et", "Bu sunucu daha önce bağlandığın sunucu değil" ekranı, kimlik dosyası hatası penceresi, tepsi akışları, güncelleme günü, Mac. |
| **0.5.0** | 26 Kas 2026 | **Temiz kaldırma.** Kaldırma artık soru sormaz. Çalışanın bilgisayarında program, ayarlar, otomatik başlatma, kayıt defteri girdileri, güvenlik duvarı kuralları ve veri klasörünün tamamı silinir. Sunucu bilgisayarında hesaplar ve mesaj geçmişi **silinmez**, nerede durduğu söylenir. Güncellemede hiçbir şeye dokunulmaz. | Windows'ta **hem sunucu hem istemci olarak denendi ve doğrulandı**: sunucuda geçmiş korundu ve yeniden kurulumdan sonra eski hesapla girildi, istemcide hiç iz kalmadı. Mac tarafı (ilk açılış bildirimi, tepsiden kaldırma) denenmedi. |
| **0.4.0** | 14 Kas 2026 | **Arayüz ergonomisi.** Hesap ekranında bekleyenler önde ve sayılı; geri alınamayan işlemler onay sorar; `Aktif` etiketi **`Onaylı`** oldu ve **Çevrimiçi/Çevrimdışı** ayrı bir bilgi olarak eklendi; hesap ve kişi listelerinde arama. Sohbette saat, grupta gönderenin adı, gün ayracı. Giriş ekranında kalıcı etiketler. Yazılar ve düğmeler daha okunur. | Okuldaki Windows bilgisayarlarda kullanıldı, sorun çıkmadı. Mac'te denenmedi. |
| **0.3.0** | 14 Kas 2026 | **Okunmamış mesaj ve bildirimler.** Okunmamış mesajı olan kişide kırmızı nokta (sayı sunucuda tutulduğu için uygulama kapalıyken gelenler de görünür), mesaj gelince işletim sistemi bildirimi (başlıkta gönderenin adı, gövdede yalnızca "Yeni mesaj"), tepsi/Dock rozeti, pencere başlığında sayı. Ağda sunucu varken ikinci sunucu kurulması engellendi. | Windows ve Mac'te kısmen görüldü: kırmızı nokta, başlıktaki sayı, Mac bildirimi ve "Ağda zaten bir sunucu var" uyarısı. Bildirime tıklayınca sohbetin açılması gibi ayrıntılar denenmedi. |
| **0.2.2** | 14 Kas 2026 | Mac sürümünün imzası düzeltildi. İmza eksik olduğunda macOS, Yerel Ağ iznini sessizce reddediyor ve bağlantı hiç kurulmuyordu. | **Mac ↔ Windows bağlantısı** telefon hotspot'unda çalıştığı görüldü. |
| **0.2.1** | 14 Kas 2026 | Mac'te "Yerel Ağ" izin penceresinin çıkabilmesi için gereken açıklama eklendi. | 0.2.2 ile birlikte denendi. |
| **0.2.0** | 13 Kas 2026 | Windows kurulumu yönetici izniyle çalışıp güvenlik duvarı kurallarını kendisi ekler oldu; kurum ilkesiyle (GPO) yönetilen bilgisayarlar tespit edilip uyarı verilir. Yeni görünüm (avatarlar, yuvarlak baloncuklar). Listeler 3 saniyede bir yenilenir. Yöneticiye bekleyen hesap bildirimi ve rozet. | Windows'ta çalıştığı görüldü. |
| **0.1.0** | 13 Kas 2026 | İlk masaüstü sürümü. Hesap onayı ve yönetici paneli; Electron kabuğu, tepsi ikonu, sabit pencere; sunucuyu ağda kendiliğinden bulma (UDP 41234) ve **sunucu modu** (uygulamanın kendisi sunucu olabilir). | Windows'ta çalıştığı görüldü. |

**Sırada:** **Yanıtla/alıntıla** (dosya iletme 0.6.5'te, emoji seçici ve grup yönetimi 0.6.6'da geldi), **kanal bağlama ve trafiğin şifrelenmesi** (sunucu kimliğinin üzerine kurulacak; sunucunun hangi adresten sorulduğunu da imzalaması, soruyu gerçek sunucuya ileten bir bilgisayarı yakalamak için), ardından bilgisayarlar arası **dosya paylaşımı**. Tasarım belgeleri `docs/superpowers/specs/` içindedir.

---

## Sınırlar

- Yalnızca yerel ağ; sunucu internete açılmamalı. 0.7.0'dan beri trafik **TLS ile şifrelenir** (sunucu kendinden imzalı sertifika üretir; masaüstü bu sertifikayı kimlik imzasına bağlayıp **parmak iziyle sabitler**, yani araya giren aktarıcı yakalanır). Sertifika dosyaları (`tls.key`, `tls.crt`) `server-data` içindedir; `tls.key` gizlidir ve yedeğe girer (`identity.key` gibi saklanmalı); Windows'ta `0600` izni etkisizdir. **Bu özellik gerçek bilgisayarda denenmedi.**
- Sunucu kimliği, kimlik sorusunu yanıtlayanın sunucunun gizli anahtarını bildiğini kanıtlar; yalnızca kendini sunucu diye **tanıtan** bir bilgisayarı (örneğin yeni kurulmuş ikinci bir sunucuyu) yakalar. **Soruyu gerçek sunucuya iletip kendi sayfasını gösteren bir bilgisayarı durdurmaz** (bkz. "Sunucu kimliği"), **trafiği şifrelemez** ve ağı dinleyen birini durdurmaz. Bunlar sonraki işin konusudur: **kanal bağlama** (sunucunun hangi adresten sorulduğunu da imzalaması) ve **şifreleme**. Dosya paylaşımı ondan önce açılmayacak.
- İlk bağlantıda (hiçbir sunucu hatırlanmıyorken) kimlik sorusuz kaydedilir; o anda bağlanılan sunucu sahteyse onun kimliği hatırlanır. Hatırlanan kimlik yokken ağda tek sunucu bulunursa liste de gösterilmez ve (5 saniyelik bilgi ekranından sonra, kullanıcı "Başka bir adres yaz"a basmadıysa) ona otomatik bağlanılır; yani o sırada ağda yalnızca kötü niyetli bir bilgisayar yanıt veriyorsa ona bağlanılır.
- Tek sunucuya otomatik bağlanma yalnızca açılışta değil, uygulamanın **10 saniyede bir yaptığı arka plan yeniden denemesinde** de çalışır: elle bağlanma sayfasında bekleyen biri, ağda tek bir sunucu belirdiğinde kendiliğinden o sunucunun bilgi ekranına (5 saniye sonra bağlanır) geçirilir; iki sunuculu bir listeye bakan biri de, ikisinden biri çevrimdışı olursa kalan sunucunun bilgi ekranına geçirilir. (Bilgi ekranının bu arka plan yollarında davranışı Electron'da **denenmedi**; kod okunarak izlendi.)
- **Kesinti sırasında yanlış sunucuya sabitlenmiş istemciyi düzeltmek:** sunucu kapalıyken bir istemci ağda yanıt veren tek bilgisayara, o kötü niyetli olsa bile, otomatik bağlanıp onun kimliğini hatırlayabilir. Gerçek sunucu geri gelince o kullanıcı, **gerçek sunucu için** "Bu sunucu daha önce bağlandığın sunucu değil" ekranını görür. Ne yapılır: (1) Ekranda gösterilen adresin, gerçek sunucuyu çalıştıran bilgisayarın adresi olup olmadığını sunucu bilgisayarındaki kişiden ya da yöneticiden öğren. (2) Emin değilsen **"Vazgeç"**e bas ve yöneticiye sor. (3) Yalnızca bunun kendi sunucun olduğundan eminsen **"Bağlan ve yeni sunucuyu hatırla"**ya bas; uygulama hatırladığı kimliği yenisiyle değiştirir. Daha önce şifreni sahte olabilecek bir sayfaya yazdığından şüphen varsa, şifreni değiştirmenin yolunu yöneticiye sor.
- Kimlik denetimi, uygulamanın **kendi başlattığı yüklemeleri** kapsar (açılış, sunucu seçimi, arka plandaki yeniden deneme, yükleme hatasından sonra yeniden bağlanma). Pencere içinde sayfayı yenilemek ya da bağlantı kopup kendiliğinden yeniden kurulması yeniden denetlenmez (bilinen sınır).
- **Otomatik güncelleme yok.** Yeni sürümler elle kurulur (bilerek böyle bırakıldı). Bu sürüme (0.6.0) ilk güncellemede sunucu bilgisayarında önce "Devam et"e basılması gerekir, yoksa sunucu başlamaz; sonraki güncellemelerde gerekmez (bkz. "İlk açılış").
- **Yüklenen dosyalar sunucuda hiçbir zaman silinmez.** Her dosya (25 MB'a kadar) sunucu bilgisayarındaki `server-data/uploads` klasöründe sonsuza kadar kalır; iptal edilmiş ya da mesajı hiç gitmemiş dosyalar da dahil. Aylar içinde sunucu bilgisayarının diski dolabilir. Temizlik ve klasör boyutunun gösterilmesi ileriki bir iştir; klasör elle temizlenirse mesajlardaki o dosyaların bağlantıları kırılır. (Yedek alırken `server-data` içindeki bu klasör de gelir, yedek büyüyebilir.)
- **Dosya kartları ve giriş açıklamaları sunucudan gelir.** Sohbet ve giriş ekranları sunucunun kendi `web/dist` klasöründen açılır; 0.6.2'nin dosya görünümünü ve giriş yazılarını görmek için **önce sunucu bilgisayarını güncelle**. Güncellenmemiş bir sunucuya bağlanan 0.6.2 istemcisi eski dosya bağlantısını ve eski giriş ekranını görür. İlk bağlantı bilgi ekranı ise istemcinin içindedir.
- Dosya kartı yalnızca sunucunun kendi yükleme adres biçimi için (`/uploads/<32 küçük hex harf>` ve en çok 10 harf/rakamlı uzantı) bağlantı olur. Başka biçimde bir adresle gelen dosya mesajı **bağlantısız, düz metin ad** olarak gösterilir (sunucu da böyle bir adresi saklamaz). Eski yüklemelerden alfasayısal olmayan uzantılı olanlar (ör. `.dösya`) web arayüzünde kart olur ama boyutları yazmaz.
- Yükleme sırasında ağ gerçekten koparsa hata, bağlantının zaman aşımına kadar gecikebilir (yüklemeye ayrı bir zaman aşımı konmadı); o durumda **İptal**'e basılabilir (0.6.3'ten beri kart başka bir sohbette de görünür; yalnızca yükleme sürerken Hesaplar gibi başka bir ekrana geçip döndüysen kart görünmeyebilir ve yazı alanı, yükleme bitene kadar kilitli kalır). Gerçek bir Wi-Fi kopmasında hata çoğunlukla yükleme isteğinin hatası olarak görünür; o zaman sıra durmaz, her dosya için ayrı hata yazılır ve sıra devam eder ("bağlantı koptu" durması yalnızca mesajın onayı alınamadığında olur). Bağlantı koptuğu anda sunucuya zaten yüklenmiş bir dosya mesajsız kalır. Yükleme sürerken **Çıkış** yapılırsa dosya sunucuya yine de gider ama mesaj gönderilmez; sunucuda mesajsız bir dosya kalır.
- Türkçe karakterli dosya adları (örn. `Öğrenci Listesi.pdf`): kullanıcı Windows'ta (0.6.3, 2 Aralık) **"hiç sorun olmadı"** dedi; bunun indirilen dosyanın adı için mi, yoksa yalnızca gönderme için mi olduğu ayrıca sorulmadı. **Mac'te denenmedi.** Linux'taki başsız Chromium ASCII olmayan her adı `download` olarak kaydediyordu; bu başsız tarayıcıya özgü görünüyor.
- **Sürükle-bırak (0.6.4) Windows'ta bir kez denendi (2 Aralık, test ortamı) ve çalıştı;** Mac'te denenmedi. Önceki not:  Linux'ta başsız Chromium'da gerçek sürükleme olaylarıyla ölçüldü; Windows'taki kırmızı "yasak" imlecinin kalkıp kalkmadığı **doğrulanmadı**. Bilinen küçük eksikler: uygulamanın içindeki bir resmi sürüklemek dosya sürüklemesi sayılabilir (ölçülmedi); sohbet alanında dışarıdan bir bağlantı sürüklemek artık engellenmiyor (nadir); sohbet açık değilken ya da Hesaplar açıkken de imleç "kopyala" gösterir, ama bırakınca bilgi satırı çıkar ve dosya gitmez; görüntüleyici açıkken bırakılan dosya, açık sohbete görünür bir ipucu olmadan gönderilir; bilgi satırı yazı alanını yaklaşık 5 saniye yukarı itebilir; giriş ekranına bırakma bu düzeltmenin kapsamında değildir; klasör ya da boş dosya bırakılırsa sıradan bir yükleme hatası verir.
- **Grup yönetimi, emoji seçici ve çevrimiçi göstergesi (0.6.6) denenmedi.** **Önce sunucu bilgisayarı güncellenmeli:** grup yönetimi, bilgi satırları ve çevrimiçi/çevrimdışı düzeltmesi sunucunun servis ettiği web arayüzünden ve sunucudan gelir. **Eski sunucu + yeni istemci:** grup düğmeleri "Sunucu yanıt vermedi. Sunucu eski sürümdeyse güncellenmesi gerekir." diyerek zaman aşımına düşer. **Yeni sunucu + eski istemci:** bilgi satırı normal mesaj gibi görünür ve bildirim verebilir. **`/uploads` herkese açık statik klasördür:** gruba sonradan eklenen üye, eski bir dosyanın adresini biliyorsa dosyayı açabilir (adresler tahmin edilemez uzunluktadır, ama kural mesaj geçmişindeki gibi sunucuda denetlenmez). Hızlı art arda iki ad değişikliği sırası karışık ulaşabilir. Sunucunun eski bir sürümü, zaten güncellenmiş bir veritabanıyla çalıştırılırsa yeni eklenen üyeler tüm geçmişi görebilir; sunucuyu geri alma. Yönetici grubun üyesi değilse grubu yalnızca soket üzerinden yönetebilir (arayüz yalnızca üye olunan grupları listeler). Yöneticinin kendini eklediği satır "admin, admin'i gruba ekledi" diye okunur. Türkçe ek kuralları (sayı kökleri, yabancı adlar) bazı adlarda yanlış olabilir. Emoji: bkz. yukarıdaki "Emoji seçici" sınırları.
- **İlet (0.6.5) ve tema menüsü denenmedi.** İlet: alışılmadık uzantılı eski yüklemelerde düğme yok; bir dosya iletme penceresi açıkken sohbete bırakılan dosya görünür bir ipucu olmadan açık sohbete gider; bildirimden başka bir sohbet açılırsa pencere onun üstünde açık kalabilir; arama "I" harfli adları (örn. "Ibrahim") "ibrahim" yazınca zor bulur (kişi aramasıyla aynı); metin mesajı iletme ve Yanıtla/alıntıla yok. Tema: yalnızca simge olduğu için menü kolay fark edilmeyebilir; açık temada kendi mesaj baloncuğu sayfa zemininden yalnızca bir kenarlıkla ayrılır; tema seçimi sekmeler arasında anında eşitlenmez; `config.json` yazılamazsa seçim sessizce kaybolur ve bir sonraki açılışta eski tema döner; eski masaüstü istemcisi + yeni sunucuda Otomatik hep koyudur; yeni sunucu adresine ilk bağlanışta Açık temalı masaüstü kullanıcısı bir kez yanıp sönme görebilir; Windows başlık çubuğu, tepsi ve yerel pencerelerin temaya uyması denenmedi.
- **0.7.0 (Yanıtla, Özel tema, dosya temizliği, TLS) denenmedi.** Sürüm uyumu: hepsi birlikte güncellenmeli; sohbet ekranı sunucudan gelir. Silinen kişiyle birebir yazışma arayüzden hâlâ açılamaz. Dosya temizliğinde devre dışı bırakılmış hesaplar onaylayıcı sayılır; hiç onaylamayacakları için o konuşmanın temizliği beklemede kalabilir (bilinçli karar). Sertifika çalışırken yenilenirse istemci kendiliğinden toparlanır (gerçek Electron'da ölçüldü, ama sunucu 15 sn yanıt vermezse o sertifika reddedilir). `kurulum.ps1` yalnızca TCP 3000 güvenlik duvarı kuralını ekler, UDP 41234 keşif kuralını eklemez.
- Sunucu olan bilgisayar açık ve oturumu açık olmalı.
- Mac uygulaması Apple tarafından onaylı (notarized) değil; her indirmede karantina adımı gerekir.
- Mesaj geçmişi yalnızca sunucu bilgisayarındadır ve kendiliğinden yedeklenmez — yedeği elle alman gerekir (yukarıdaki "Yedek almak").
- Giriş ekranı kayıtlı kullanıcıları listelemez; herkes kendi kullanıcı adını yazar. Kaldırma cihaz kaydını da sildiği için PIN'le hızlı giriş sıfırlanır: yeniden kurulumdan sonra herkes bir kez kullanıcı adı + şifreyle girip yeni PIN belirler.

## Lisans

[MIT](LICENSE)
