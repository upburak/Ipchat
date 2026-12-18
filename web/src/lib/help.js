// Yardım menüsü içeriği. Bir özellik eklenince ya da değişince burası da güncellenir (CLAUDE.md kuralı).
export const HELP_SECTIONS = [
  {
    title: 'Mesajlaşma',
    items: [
      'Soldan bir kişiye ya da gruba tıkla, altta yazıp Enter ya da Gönder ile yolla.',
      'Mesajın üstüne gelince Yanıtla çıkar; alıntılı yanıt yazarsın. Alıntıya tıklayınca asıl mesaja gidersin.',
      'Yüz simgesi emoji panelini açar (arama, kategoriler, son kullanılanlar).',
      'Sohbetin üstündeki büyüteç, o konuşmada arama yapar.',
      'Soldaki sayısal rozet okunmamış mesaj sayısını gösterir; uygulama kapalıyken gelenler de görünür.',
    ],
  },
  {
    title: 'Dosya gönderme',
    items: [
      'Ataç simgesiyle bir ya da birden çok dosya seç; dosyalar sırayla gider. Dosyayı pencereye sürükleyip bırakmak da olur.',
      'Sınır 25 MB. Gönderim sürerken İptal ile o dosyayı durdurabilirsin.',
      'Resme tıklayınca büyür; İndir ile özgün adıyla kaydedersin. İlet, dosyayı başka kişiye ya da gruba tekrar yüklemeden yollar.',
    ],
  },
  {
    title: 'Gruplar',
    items: [
      'Yeni grup: kenar çubuğundaki grup düğmesinden ad ve üyeleri seç.',
      'Grup ayarlarında ad değiştirme, üye ekleme ve üye çıkarma, grubu silme vardır; bunları grubu kuran kişi ve yönetici yapar. Sonradan eklenen üye eski mesajları görmez.',
      'Grup silinince içindeki tüm mesajlar herkes için silinir; geri alınamaz.',
      'Kurucu olmayan herkes Grup ayarlarından Gruptan ayrıl diyebilir; ayrılınca grubu ve eski mesajları göremez.',
    ],
  },
  {
    title: 'Klasörler',
    items: [
      'Soldaki Klasörler düğmesi (sarı klasör simgeli) ortak klasörleri ayrı bir pencerede açar; düğmeye yeniden basınca ya da pencereyi kapatınca kapanır. Tepsi menüsündeki "Klasörler penceresi" kutusu da aynı işi yapar. Klasörler sunucuda ya da bir bilgisayarda durur; yönetici klasör açar ve kimin ne yapabileceğini belirler.',
      'Yetkiler: okuma (indirir), yazma (dosya ve alt klasör ekler), tam (herkesinkini de siler, alt klasör siler).',
      'Dosya listesi Gezgin gibi bir tablodur: Ad, Tarih, Tür, Boyut, Bırakan. Sütun başlığına tıklayınca sıralanır.',
      'Alt klasör açmak için "Yeni klasör"e bas; klasöre tıklayınca içine girersin, üstteki yoldan geri dönersin. Alt klasörü silmek içindekileri de siler.',
      'Yönetici penceresinde yetkiler kutucuklarla verilir: her kişi için Okuma, Yazma, Tam yetki. En üstteki "Herkes" satırı yalnızca toplu seçim içindir, kaydedilmez; sonradan açılan hesaplara yetki otomatik gelmez.',
      'Yönetici, kendi bilgisayarındaki bir klasörü "Bu bilgisayardan paylaş…" düğmesiyle de paylaşabilir (tepsideki menüyle aynı).',
      'Alt klasördeyken ↑ düğmesi üst klasöre çıkarır. Klasörün üzerine gelince ve listede "Konumu" yazar: sunucuda duruyorsa "sunucu", bir bilgisayardaysa o kişinin adı.',
      'Yazma yetkisi yalnızca kendi bıraktığın dosyayı silmeye yeter; başkasının dosyasını silmek için tam yetki gerekir.',
      'Aynı adlı dosya yüklenirse hiçbiri ezilmez; yenisi "ad (2).uzantı" adıyla eklenir. Sınır 200 MB.',
      'Yönetici her klasöre bir kota (GB) koyar, başlangıçta 1 GB. Klasör dolunca yeni dosya "Klasör dolu" uyarısıyla reddedilir; kota artırılınca yeniden yüklenebilir. Kullanılan alan klasör listesinde "X / Y GB" olarak görünür.',
    ],
  },
  {
    title: 'Durum ve bildirim',
    items: [
      'Başlıktaki Durum düğmesinden Çevrimiçi, Meşgul gibi bir durum ve kısa bir yazı seçersin; herkes görür.',
      'Masaüstü uygulamasında aynı panelden bildirimleri sessize alabilirsin.',
      'Kişinin yanındaki dolu nokta çevrimiçi, boş halka çevrimdışı demektir.',
    ],
  },
  {
    title: 'Profil, tema ve tasarım',
    items: [
      'Adına tıklayınca Profilim açılır: görünen ad, ünvan ve resim (hazır avatarlar da var).',
      'Tema düğmesi renk temasını değiştirir (koyu, açık, cam ve daha fazlası; Otomatik sistemi izler). Takvim de aynı temayı kullanır.',
      'Tasarım düğmesi (ya da Alt+Shift+1, 2, 3) yerleşimi değiştirir: Derin Turkuaz, Ferah Kampüs ve Kompakt Masa. Seçtiğin tasarım tüm temalarla birlikte çalışır.',
    ],
  },
  {
    title: 'Takvim ve hatırlatıcı (masaüstü)',
    items: [
      'Kenar çubuğundaki Takvim anahtarı takvimi ve hatırlatıcıları açar ya da kapatır; kapalıyken hatırlatıcı çalmaz.',
      'Tepsi simgesinden Takvimi göster: iş ekler, saatli hatırlatıcı kurarsın. Yapıldı işareti onay ister; yapılanlar alta iner.',
      'Hatırlatıcılar yalnızca Ipchat çalışırken çalar.',
    ],
  },
  {
    title: 'Giriş ve güvenlik',
    items: [
      'Aynı bilgisayardan art arda 10 yanlış şifre ya da PIN girilirse giriş 15 dakika kapanır; doğru şifre de bu sürede kabul edilmez. Süre dolunca yeniden denersin.',
      'Giriş 30 gün geçerlidir; sonra kullanıcı adı ve şifreyle yeniden girersin. Çıkış yapınca giriş hemen biter.',
      'Daha önce sunucu olan bir bilgisayarda Ipchat yeniden kurulunca "Bu bilgisayar daha önce sunucuydu" diye sorar. Sunucu olarak açarsan eski hesaplar ve mesajlar geri gelir; ağda başka sunucu varsa İstemci olarak devam et.',
    ],
  },
  {
    title: 'Yönetici',
    items: [
      'Yönetici, sunucu bilgisayarında açılan ilk hesaptır. Başka bilgisayardan açılan hesaplar yönetici olmaz ve onay bekler.',
      'Hesaplar: yeni kayıtları onaylar ya da reddeder, hesap kapatır, kullanıcıyı siler, eski dosya temizliğini yönetir.',
    ],
  },
];
