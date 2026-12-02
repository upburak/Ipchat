# Tema Menüsü (kısa tasarım)

Tarih: 2026-12-02
Durum: kullanıcı onayladı (2 Aralık 2026: "Koyu + Açık + Otomatik"); **uygulandı (0.6.5, `main`'de).** Yalnızca Linux'ta başsız Chromium ile ölçüldü; **Windows'ta ve gerçek Electron'da denenmedi** (başlık çubuğu, tepsi, `config.json` yazımı, pencere ilk rengi).
İlgili: `2026-11-27-koyu-tema-design.md` (§9: ileride tema menüsü)

## 1. Amaç ve neden
0.6.1'de koyu tema yapıldı; kullanıcı o zaman "şimdilik yalnızca koyu tema, ama sonra tema seçeneklerini değiştirmek için uygulamaya menü ekleriz" demişti. Şimdi: **Açık** bir tema ve bir **tema menüsü**.

## 2. Hedefler
- Menüde üç seçenek: **Koyu**, **Açık**, **Otomatik** (Windows/Mac'in açık-koyu ayarını izler; ayar değişirse uygulama da değişir). Varsayılan: **Otomatik** değil **Koyu** (mevcut kullanıcılar için hiçbir şey değişmez; seçimi kullanıcı yapar).
- Seçim o bilgisayarda hatırlanır, uygulama kapanıp açılınca da.
- Açık tema, koyu temayla aynı kalitede: gözü yormayan (saf beyaz yüzeyler yok), aynı vurgu rengi ailesi (camgöbeği), kontrast kuralları aynı.
- Menüyü kullanıcı kendisi bulur: kenar çubuğunun üstünde, Çıkış'ın yanında küçük bir "Tema" denetimi.

## 3. Kapsam dışı
Birkaç renkli tema (yalnızca Koyu ve Açık), kullanıcı başına sunucuda saklama, tema önizlemesi, giriş ekranında seçim menüsü (giriş ekranı kayıtlı seçimi uygular), özel renk seçici.

## 4. Kısıtlar
- Yeni bağımlılık yok, düz CSS, `node:test`. Renkler yalnızca belirteçlerle (`var(--…)`), yeni tema = **aynı belirteç adlarıyla** yeni `:root[data-theme='acik']` bloğu (CLAUDE.md "Renkler tek yerde"). `web/test/theme-contrast.test.js` her blok için yazı/zemin ≥ 4,5:1, arayüz sınırı ≥ 3:1 denetler; açık tema bu testlerden **kendiliğinden** geçmeli (testi gevşetmek yok).
- `desktop/src/connect.html` ve `welcome.html` belirteç **kopyası** taşır; `desktop/test/theme-sync.test.js` her tema bloğunun birebir eşitliğini denetler: açık tema bloğu da **üç dosyaya birlikte** eklenir. Pencere ilk boyanış rengi (`window-options.js` `backgroundColor`) ve `nativeTheme.themeSource` seçilen temaya uyar.
- Sohbet ekranları **sunucudan** gelir (0.6.1 sınırı): açık tema yalnızca sunucu da güncellenmişse görünür; eski sunucuda masaüstü sayfaları (bağlantı/ilk açılış) seçilen temada, sohbet ekranları koyu kalır. Release notunda ve README'de yazılır.

## 5. Kararlar (uygulayıcıya sınırlar)
- **Seçim değerleri:** `koyu`, `acik`, `otomatik`. `data-theme` her zaman **çözülmüş** değeri (`koyu`/`acik`) taşır; Otomatik, `prefers-color-scheme` ile çözülür ve işletim sistemi ayarı değişince canlı güncellenir.
- **Saklama:** tarayıcı/web: `localStorage` (anahtar `ipchat-theme`, her okuma/yazma try/catch). Masaüstü: seçim ayrıca ana sürecin `config.json`'una (`theme`) yazılır ve masaüstü sayfaları (`connect.html`, `welcome.html`) ile pencere arka planı onu kullanır. Web uygulaması masaüstünde çalışırken seçimi köprü (`window.ipchat`) üzerinden ana sürece bildirir ve ilk açılışta oradan okur; köprü yoksa (tarayıcı) yalnızca `localStorage`. İki yer çelişirse masaüstünde `config.json` kazanır.
- **Yanıp sönme yok:** doğru tema ilk boyanıştan önce uygulanır (`web/index.html` içinde küçük satır içi betik; masaüstünde pencere `backgroundColor` değeri seçilen temadan gelir). Yanlış temada kısa parlama kabul edilmez; ölçülemeyen kısım (gerçek Electron) rapora yazılır.
- **Menü:** kenar çubuğu başlığında Çıkış'ın yanında; klavyeyle ulaşılır, `aria-label="Tema"`, seçili seçenek işaretli (`aria-checked`/`aria-current`), Esc kapatır; dokunma alanı ≥ 32 px; seçince hemen uygular, ayrıca onay yok. Metinler: "Tema", "Koyu", "Açık", "Otomatik".
- **Açık temanın paleti:** koyu temadaki rol adları aynı kalır; zemin saf beyaz değil (soğuk açık gri-mavi), yüzeyler birbirinden ince kenarlıkla ayrılır, vurgu camgöbeği koyulaştırılarak (zeminde ≥ 4,5:1 yazı, ≥ 3:1 sınır) kullanılır; balonlar ve avatarlar aynı ton ailesinde; dış parlama, `backdrop-filter`, çok renkli degrade yok. Seçilen değerler **ölçülerek** belirlenir.
- **Test:** saf mantık (`resolveTheme(choice, prefersDark)`, geçerli değer denetimi, `localStorage` bozuk/yok durumları) `node:test` ile; kontrast ve kopya eşitliği mevcut testlerle; arayüz Playwright ile **her iki temada** ölçülür (tüm ekranlar: giriş, PIN, boş durum, sohbet, hesaplar, görüntüleyici, grup penceresi, dosya kartları, ipuçları).

## 6. Riskler
- Açık tema CSS'te yazılmamış sabit renk bulursa (ör. SVG içi, satır içi stil) görünmez kalabilir: tema testi blok dışı renk sabitini zaten yasaklar; yine de tüm ekranlarda gözle bakılır.
- Gerçek Electron'da başlık çubuğu rengi (`nativeTheme.themeSource`) ve ilk boyanış **ölçülemez**; kullanıcı denemesi gerekir.
- Mac'te hiçbir şey denenmedi (okulda Mac yok).
