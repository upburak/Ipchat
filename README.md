# Ipchat

Okul/ofis yerel ağında (LAN/WiFi) çalışan, eski MSN Messenger tarzı bir mesajlaşma uygulaması. İnternet gerekmez, veri dışarı çıkmaz. Bir bilgisayar **sunucu** olur, diğerleri ona bağlanır ve sunucuyu ağda kendiliğinden bulur.

> **Yalnızca yerel ağ için tasarlandı.** Trafik TLS ile şifrelenir ama kimlik doğrulama basittir. Sunucuyu internete açmayın, hassas bilgi (kişisel veri, sınav, banka bilgisi) göndermeyin.

## Ekran görüntüleri

Demo verisiyle çalışan bir sunucunun web arayüzünden alındı (gerçek pencere çerçevesi ve tepsi simgesi görünmez).

| | |
|---|---|
| ![Giriş](docs/ekran-goruntuleri/giris.png) **Giriş** | ![Sohbet](docs/ekran-goruntuleri/sohbet.png) **Kişiyle sohbet** |
| ![Grup](docs/ekran-goruntuleri/grup.png) **Grup sohbeti** | ![Klasörler](docs/ekran-goruntuleri/klasorler.png) **Ortak klasörler** |
| ![Hesaplar](docs/ekran-goruntuleri/hesaplar.png) **Hesaplar (yönetici)** | ![Tema menüsü](docs/ekran-goruntuleri/tema-menu.png) **Temalar** |
| ![Ferah Kampüs](docs/ekran-goruntuleri/tasarim-ferah.png) **Tasarım: Ferah Kampüs** | ![Kompakt Masa](docs/ekran-goruntuleri/tasarim-kompakt.png) **Tasarım: Kompakt Masa** |

Yukarıdakiler varsayılan **Derin Turkuaz** tasarımıdır; tasarım düğmesiyle (ya da Alt+Shift+1, 2, 3) değişir.

## Kurulum

Tek program hem istemci hem sunucu olabilir; Node.js ya da terminal gerekmez. Dosyalar [Releases](https://github.com/upburak/Ipchat/releases) sayfasındadır.

**Windows:** `Ipchat.Setup.x.y.z.exe` dosyasını çalıştır ("Bilinmeyen yayıncı" uyarısında *Yine de çalıştır*). Kurulum bir kez yönetici izni ister ve güvenlik duvarına TCP 3000 ile UDP 41234 kurallarını ekler.

**Mac (Apple Silicon):** Zip'i aç, `Ipchat.app`'i Uygulamalar'a taşı. "Hatalı/zedelenmiş" uyarısı çıkarsa uygulama bozuk değildir, macOS karantinasıdır; şu tek satır kaldırır:

```bash
xattr -cr /Applications/Ipchat.app
```

İlk bağlantıda çıkan "yerel ağdaki cihazları bulmak istiyor" penceresinde **İzin ver**'e bas.

**Pardus 25 (XFCE/GNOME, 64 bit):** `ipchat-desktop_x.y.z_amd64.deb` dosyasına çift tıkla, Yazılım Merkezi'nde **Kur**'a bas (yönetici parolası ister). Uygulamalar menüsünde *Ipchat* çıkar. Güvenlik duvarı (`ufw`) açıksa TCP 3000 ve UDP 41234 kuralları kendiliğinden eklenir. GNOME'da tepsi simgesi olmadığı için pencereyi kapatmak onu simge durumuna küçültür; tamamen çıkmak için **Ctrl+Q**.

Tarayıcıdan giriş engellidir; yalnızca masaüstü uygulaması bağlanır.

## Kullanım

- **İlk açılış:** kısa bir bilgilendirme ekranı çıkar; iki kutuyu işaretleyip **Devam et**'e basarsın.
- **Sunucu olmak:** ağda sunucu yoksa çıkan ekranda **"Bu bilgisayar sunucu olsun"**a tıkla. Sunucu arka planda çalışır; kapatmak için tepsi menüsünde "Sunucu modunu kapat". Ağda zaten sunucu varsa seçenek görünmez.
- **Hesaplar:** sunucuda ilk kayıt olan yönetici olur. Diğerleri kayıt olur ve yöneticinin onayını bekler. Girişte kullanıcı adı + şifre, sonra o cihaz için 4 haneli PIN.
- **Yönetici şifresi unutulursa** (sunucu bilgisayarında): `npm run reset-admin -- <kullanici-adi> <yeni-sifre>`

<details>
<summary><b>Kısa kullanım kılavuzu</b> (uygulamadaki Yardım menüsüyle aynı)</summary>

**Mesajlaşma**

- Soldan bir kişiye ya da gruba tıkla, altta yazıp Enter ya da Gönder ile yolla.
- Mesajın üstüne gelince Yanıtla çıkar; alıntılı yanıt yazarsın. Alıntıya tıklayınca asıl mesaja gidersin.
- Yüz simgesi emoji panelini açar (arama, kategoriler, son kullanılanlar).
- Sohbetin üstündeki büyüteç, o konuşmada arama yapar.
- Soldaki sayısal rozet okunmamış mesaj sayısını gösterir; uygulama kapalıyken gelenler de görünür.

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
- Yönetici her klasöre bir kota (GB) koyar, başlangıçta 1 GB. Klasör dolunca yeni dosya "Klasör dolu" uyarısıyla reddedilir; kota artırılınca yeniden yüklenebilir. Kullanılan alan klasör listesinde "X / Y GB" olarak görünür.

**Durum ve bildirim**

- Başlıktaki Durum düğmesinden Çevrimiçi, Meşgul gibi bir durum ve kısa bir yazı seçersin; herkes görür.
- Masaüstü uygulamasında aynı panelden bildirimleri sessize alabilirsin.
- Kişinin yanındaki dolu nokta çevrimiçi, boş halka çevrimdışı demektir.

**Profil, tema ve tasarım**

- Adına tıklayınca Profilim açılır: görünen ad, ünvan ve resim (hazır avatarlar da var).
- Tema düğmesi renk temasını değiştirir (koyu, açık, cam ve daha fazlası; Otomatik sistemi izler). Takvim de aynı temayı kullanır.
- Tasarım düğmesi (ya da Alt+Shift+1, 2, 3) yerleşimi değiştirir: Derin Turkuaz, Ferah Kampüs ve Kompakt Masa. Seçtiğin tasarım tüm temalarla birlikte çalışır.

**Takvim ve hatırlatıcı (masaüstü)**

- Kenar çubuğundaki Takvim anahtarı takvimi ve hatırlatıcıları açar ya da kapatır; kapalıyken hatırlatıcı çalmaz.
- Tepsi simgesinden Takvimi göster: iş ekler, saatli hatırlatıcı kurarsın. Yapıldı işareti onay ister; yapılanlar alta iner.
- Hatırlatıcılar yalnızca Ipchat çalışırken çalar.

**Giriş ve güvenlik**

- Aynı bilgisayardan art arda 10 yanlış şifre ya da PIN girilirse giriş 15 dakika kapanır; doğru şifre de bu sürede kabul edilmez. Süre dolunca yeniden denersin.
- Giriş 30 gün geçerlidir; sonra kullanıcı adı ve şifreyle yeniden girersin. Çıkış yapınca giriş hemen biter.
- Daha önce sunucu olan bir bilgisayarda Ipchat yeniden kurulunca "Bu bilgisayar daha önce sunucuydu" diye sorar. Sunucu olarak açarsan eski hesaplar ve mesajlar geri gelir; ağda başka sunucu varsa İstemci olarak devam et.

**Yönetici**

- Yönetici, sunucu bilgisayarında açılan ilk hesaptır. Başka bilgisayardan açılan hesaplar yönetici olmaz ve onay bekler.
- Hesaplar: yeni kayıtları onaylar ya da reddeder, hesap kapatır, kullanıcıyı siler, eski dosya temizliğini yönetir.

</details>

## Kaldırma ve veri

- **İstemci bilgisayarda** her şey silinir (program, ayarlar, veri klasörü, takvim hatırlatıcıları). Kaldırma soru sormaz ve geri alınamaz.
- **Sunucu bilgisayarında** hesaplar ve mesajlar (`server-data` klasörü) korunur; gerisi silinir.
- Güncelleme hiçbir şeye dokunmaz.
- `server-data`: Windows `%APPDATA%\ipchat-desktop\server-data`, Mac `~/Library/Application Support/ipchat-desktop/server-data`, Pardus `~/.config/ipchat-desktop/server-data`.
- **Yedek:** uygulama kapalıyken `server-data` klasörünün **tamamını** kopyala (yalnızca `ipchat.db` yetmez). Yedek sunucu kimlik anahtarını da içerir, güvende tut.
- Windows: Ayarlar → Uygulamalar → Ipchat → Kaldır. Mac: tepsi menüsünden "Ipchat'i tamamen kaldır…".
  - Mac'te uygulamayı yalnızca Çöp Kutusu'na atmak sunucu sürecini ve veriyi geride bırakır; tepsideki kaldırmayı kullan.
  - Pardus: Yazılım Merkezi'nden kaldır ya da `sudo apt remove ipchat`. **Pardus'ta veri silinmez** (ayarlar, hatırlatıcılar, sunucuysa hesaplar ve mesajlar `~/.config/ipchat-desktop` içinde kalır). Hepsini silmek için, uygulama kapalıyken: `rm -rf ~/.config/ipchat-desktop` (sunucu bilgisayarında hesaplar ve mesajlar da gider, geri alınamaz).
  - Birkaç kişinin kullandığı Windows bilgisayarında kaldırıcı yalnızca kendi profilini temizler; diğer kullanıcılar `%APPDATA%\ipchat-desktop` klasörünü elle silmeli.
- **Sunucuyu yeni bilgisayara taşırken** `server-data` klasörünün tamamını taşı; yoksa yeni kimlik üretilir ve herkes bir kez "Bu sunucu daha önce bağlandığın sunucu değil" uyarısını görür.

## Sorun giderme

- **Cihazlar birbirini görmüyor:** çoğu zaman ağ sorunudur (modemde "istemci yalıtımı", farklı mesh düğümleri). İki cihazı bir telefon hotspot'una bağlayıp dene.
- **Kurum bilgisayarlarında** grup ilkesi güvenlik duvarı kurallarını engelleyebilir; bu bilgisayarlar istemci olarak çalışır, sunucuyu güvenlik duvarını yönetebildiğin bir bilgisayarda aç.
- **Sunucu adresi:** Windows `ipconfig`, Mac `ipconfig getifaddr en0`, Pardus `hostname -I`.

## Geliştirme

Node.js **22.5+** gerekir.

```bash
npm install             # tüm workspace'ler
npm run dev             # sunucu (3000) + web arayüzü (5173)
npm run build           # web arayüzünü derler
npm start -w desktop    # masaüstü uygulaması (önce sunucu gerekir)
npm test -w server      # ayrıca -w web, -w desktop
```

`server/` (Express, Socket.IO, `node:sqlite`), `web/` (React, Vite), `desktop/` (Electron), `docs/superpowers/` (tasarım belgeleri). Yayın: `desktop/package.json`'da sürümü artır, GitHub'da **Releases → Draft a new release** ile `v0.10.1` gibi bir etiket yayınla; Actions `.exe`, Mac zip'i ve Pardus `.deb`'ini derleyip ekler (`npm run dist:linux -w desktop` ile yerelde de derlenir).

## Sınırlar

- Yalnızca yerel ağ; sunucu bilgisayarı açık olmalı. Kimlik doğrulama basittir.
- Otomatik güncelleme yok; yeni sürümler elle kurulur.
- Mac uygulaması Apple tarafından onaylı değildir; her indirmede karantina komutu gerekir.
- Pardus sürümünde otomatik başlatma ve uygulama içinden kaldırma yoktur; Pardus'ta gerçek bilgisayarda henüz denenmedi.
- Yüklenen dosyalar sunucuda otomatik silinmez (yönetici eski dosya temizliğini onayla yapabilir).
- Mesaj geçmişi yalnızca sunucudadır ve kendiliğinden yedeklenmez.
- Bazı özellikler yalnızca testlerle ve Linux'ta doğrulandı; Mac'te çoğu hiç denenmedi.

Tüm ayrıntılar (sunucu kimliği, ilk açılış, bilinen sınırlar): [docs/AYRINTILI-NOTLAR.md](docs/AYRINTILI-NOTLAR.md).

## Lisans

[MIT](LICENSE)
