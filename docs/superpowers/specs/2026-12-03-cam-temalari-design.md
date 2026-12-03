# Cam temaları (4 yeni tema) ve Yanıtla/alıntıla ile birlikte tasarım

**Durum:** taslak (3 Aralık 2026). Kullanıcı onayladı: tema menüsünün gruplanması (Düz / Cam / Otomatik) ve Otomatik'in yalnızca Koyu/Açık arasında kalması. **Renk paleti onayı bekliyor** (önizleme gönderildi). Kod yazılmadı. Renkler **hesaplandı** (aşağıdaki oranlar), gerçek tarayıcıda/Electron'da **ölçülmedi**; gerçek bilgisayarda hiçbir şey denenmedi.

## 1. İstek ve kararlar

Kullanıcı (3 Aralık): "gözü yormayacak şekilde 2 farklı açık koyu seçeneği olan tema hazırla, ardından sıradaki iş ile bağdaştır" ve `ipchat-glass-ui` becerisini (Liquid Glass) verdi. Seçimler (AskUserQuestion):
- **Mevcut temalar kalır** (Koyu, Açık, Otomatik). Üstüne **2 koyu + 2 açık cam ailesi tema** eklenir (toplam 6 seçim + Otomatik).
- **Cam efekti yalnızca cam temalarda** (bulanıklık + yumuşak geçiş). Düz Koyu/Açık aynen kalır; 0.6.1'in "parlama, `backdrop-filter`, çok renkli degrade yok" kuralı onlar için geçerliliğini korur.
- "Sıradaki iş" = **Yanıtla/alıntıla** (CLAUDE.md "Sıradaki işler" 1). Bu belge yalnızca ona hazırlık yapar (§6); kendisi ayrı tasarım belgesi ister.

## 2. Yeni temalar

Beceri paletinden, doygunluğu düşürülmüş (göz yormasın) dört tema. Kimlikler `cam-okyanus`, `cam-gece` (koyu), `cam-buz`, `cam-lavanta` (açık). Arka plan: tek yönlü, iki duraklı degrade (mevcut test kuralıyla uyumlu: en çok iki durak). Cam yüzey: yarı saydam renk + `backdrop-filter: blur(14px) saturate(140%)` (beceri 22px/180% der; okul bilgisayarlarında yavaşlamamak için kısıldı, §4).

| Tema | Aile | Zemin degradesi | Cam yüzey | Yazı | Soluk yazı | Vurgu |
|---|---|---|---|---|---|---|
| Okyanus camı | koyu | `#0b1620` → `#0e2230` | `rgba(18,36,50,.62)` | `#e4eef4` | `#9db3c2` | `#5cc7d6` |
| Gece camı | koyu | `#121326` → `#1a1b36` | `rgba(28,29,56,.60)` | `#e8e9f4` | `#a7a9c4` | `#9aa5f0` |
| Buz camı | açık | `#e3edf5` → `#d5e4f0` | `rgba(255,255,255,.55)` | `#16222e` | `#4a5c6c` | `#0b6b86` |
| Lavanta camı | açık | `#ebe6f4` → `#dcd4ee` | `rgba(255,255,255,.55)` | `#231d33` | `#55496b` | `#5b43a8` |

**Hesaplanan kontrast** (yarı saydam yüzey, zemin degradesinin **iki ucuna** ayrı ayrı bindirilerek; en kötü değer yazıldı; tarayıcıda ölçülmedi):

| Tema | Yazı | Soluk yazı | Vurgu | Kendi balonum üstünde yazı |
|---|---|---|---|---|
| Okyanus camı | 13,65 | 7,39 | 8,11 | 8,79 |
| Gece camı | 13,72 | 7,19 | 7,11 | 9,00 |
| Buz camı | 14,39 | 6,17 | 5,41 | 11,82 |
| Lavanta camı | 13,91 | 7,06 | 6,40 | 11,49 |

Hepsi ≥ 4,5:1. Kalan belirteçler (`--danger`, `--online`, `--offline-ring`, çip renkleri, kenarlık, `--input-border` ≥ 3:1) uygulamada ölçülerek her tema için seçilir; mevcut `theme-contrast.test.js` her bloğu otomatik denetler.

## 3. Belirteç ve test değişiklikleri

- `web/src/style.css`: dört yeni `:root[data-theme='cam-…']` bloğu, **mevcut belirteç adlarıyla** (+ §6'daki yeni üç ad **tüm** temalara). Cam belirteçleri: `--glass-blur` (blok içinde `blur(14px) saturate(140%)`; düz temalarda `none`), `--page-bg` (degrade, düz temalarda `var(--bg)`). Bileşen kuralları `backdrop-filter: var(--glass-blur)` kullanır; yalnızca **kenar çubuğu, sohbet başlığı, yazı alanı, pencereler (modal), emoji paneli, tema menüsü**nde. Mesaj listesi ve satırlarda blur yok (performans).
- **Geri dönüş:** `@supports not (backdrop-filter: blur(1px))` ve `@media (prefers-reduced-transparency: reduce)` içinde cam yüzeyler **opak** olur (yarı saydam renk, zeminin üstüne bindirilmiş opak karşılığı). `prefers-reduced-motion`: geçişler kapalı (zaten ilke).
- `web/test/theme-contrast.test.js`: "`backdrop-filter` yok" ve "gradient en çok iki durak" kuralları **yalnızca `data-theme` değeri `cam-` ile başlayan bloklar ve onlara bağlı kurallar için** gevşer; düz temalar için aynen sürer. Yarı saydam yüzeyler artık kontrast hesabına **bindirilerek** girer (zemin degradesinin iki ucu). Yeni test: her cam temada yüzey rengi + blur belirteci tanımlı, opak geri dönüş bloğu var.
- `web/src/lib/theme.js`, `ThemeMenu.jsx`, `web/index.html` satır içi betik: geçerli değer listesi 3 → 7 (`koyu`, `acik`, `cam-okyanus`, `cam-gece`, `cam-buz`, `cam-lavanta`, `otomatik`). **Otomatik yalnızca Koyu/Açık arasında çözülür** (değişmez). Menü, mevcut anlamsız tek simge yerine gruplanmış liste verir: "Düz: Koyu, Açık" / "Cam: Okyanus, Gece, Buz, Lavanta" / "Otomatik" (aynı zamanda 1b'deki "keşfedilebilirlik" kaygısına küçük bir cevap: menüye "Tema" başlığı eklenir; simge düğmesi korunur, kullanıcı kararı).
- Masaüstü: `connect.html` ve `welcome.html` dört cam temasının **düz (bulanıksız) kopyasını** taşır (bu sayfalar tam ekran kart; cam anlamsız ve gerçek pencerede ölçülmedi); `theme-sync.test.js` her tema için eşitliği denetler. `window-options.js` `backgroundFor(theme)`: her cam temanın degradesinin **üst rengi**; `theme.js` (masaüstü) geçerli liste; `nativeTheme.themeSource` aileye göre `dark`/`light` (cam-okyanus/cam-gece → `dark`, cam-buz/cam-lavanta → `light`).
- Avatar paleti: `--avatar-fg` her cam temada avatar arka planlarıyla ≥ 4,5:1 olmalı (açık cam temalarda `avatar.js` PALETTE'i koyu zeminlere göre; ölçülüp gerekirse temaya özel avatar zemini).

## 4. Riskler (açıkça)

- **Performans:** `backdrop-filter` zayıf okul bilgisayarlarında (Intel ekran kartı, eski Electron GPU yolu) yavaşlık/yırtılma yapabilir. Azaltma: blur 14px, yalnızca 6 sabit bileşen, mesaj listesinde yok, `prefers-reduced-transparency` ve `@supports` yedekleri. **Gerçek bilgisayarda ölçülmedi**; ilk denemede kullanıcıdan "kaydırma akıcı mı" diye bakması istenir. Sorun çıkarsa cam temalar tek commit'te kaldırılır (yalnızca eklenti, düz temalara dokunmaz).
- **Okunurluk:** yarı saydam yüzeyin altı değiştiği için (bir resim/görüntüleyici arkada) kontrast zemin degradesine göre hesaplanır; resim görüntüleyici `--viewer-scrim` ile kapalı kalır, etkilenmez.
- **Eski masaüstü istemcisi + yeni sunucu:** bilinmeyen `cam-…` değerini yok sayar ve Koyu'ya düşer (kod `normalizeTheme` zaten böyle); "tema sunucudan gelir" sınırı sürer (önce sunucu güncellenir).
- **Sunucu adresi (origin) değişiminde yanıp sönme** (1b) bu işte ele alınmaz.

## 5. Kapsam dışı

Renk temasına göre Otomatik (ör. "Otomatik cam"), sınırsız kullanıcı renkleri, `web/src/state/store.js` `localStorage` koruması (1b), resim arka plan. İstenirse ayrı iş.

## 6. Yanıtla/alıntıla ile bağdaştırma

Yanıtla/alıntıla (ayrı tasarım belgesi, onay gerekir) mesajın üstünde küçük bir "alıntı bloğu" gösterecek. Cam temaları iki kez boyamamak için **şimdiden** üç yeni belirteç **tüm yedi tema bloğuna** eklenir; yanıt özelliği yalnızca bunları kullanır:

- `--quote-bg` (alıntı bloğunun arka planı; baloncuk üstünde hafif ayrışan ton),
- `--quote-bar` (sol çizgi; vurgu ailesi, ≥ 3:1),
- `--quote-text` (alıntı yazısı; baloncuk rengine göre ≥ 4,5:1; kendi balonumda ve gelen balonda ayrı çiftler testle denetlenir).

Yanıtla düğmesi İlet düğmesinin yanına, aynı küçük düğme stilinde gelir (cam temada da aynı belirteçler). Sunucu tarafında yanıt, `messages.reply_to_id` olacak; **grup görünürlüğü kuralı (`id > joined_message_id`) alıntılanan mesaja da uygulanmalı** (sonradan eklenen üye, görmediği eski mesajın metnini alıntıdan öğrenmemeli) ve `kind='system'` satırlar alıntılanamaz. Bu iki kural yanıt tasarımında zorunlu madde olarak yazılacak.

## 7. Sıra ve test planı

1. Bu belgeyi kullanıcı onaylar (renkleri önizlemeden seçer; değiştirmek isterse §2 güncellenir).
2. Plan → TDD: önce başarısız kontrast/eşitlik/geçerli-değer testleri, sonra CSS, `theme.js`, menü, masaüstü kopyaları.
3. Bağımsız inceleme; Playwright ölçümü (4 tema × giriş, sohbet, hesaplar, pencereler, emoji paneli; blur'lu ve blur'suz geri dönüş), başsız Chromium'da (**gerçek Electron değil**).
4. Sürüm 0.6.7. Gerçek denemede kullanıcıdan istenecekler: Windows'ta cam görünümü, kaydırma akıcılığı, tepsi/başlık çubuğu rengi, "Saydamlığı azalt" ayarı açıkken yedek görünüm.
