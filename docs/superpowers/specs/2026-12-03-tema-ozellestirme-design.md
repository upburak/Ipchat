# Tema özelleştirme ("Özel" tema)

**Durum (9 Aralık 2026): ÖZELLİK KALDIRILDI (0.8.2, kullanıcı isteği); aşağıdaki belge tarihsel kayıttır.** Önceki durum: **(3 Aralık 2026 sonu): kodlandı ve bağımsız incelemeden geçti (0.7.0); gerçek bilgisayarda DENENMEDİ.** Önceki durum: onaylandı (3 Aralık 2026, kullanıcı: "onaylandı"); Tema özelleştirme: onaylandı (altı renk, Koyu/Açık taban, okunurluk koruması). Uygulama sırası CLAUDE.md "Sıradaki işler". Kod henüz yazılmadı ya da yazılıyor; gerçek ortamda denenmedi.

## 1. İstek
Kullanıcı: "tema konusunda ince renk ayarları yapılabilmesi için tema içine özelleştirme kısmı ekle; kullanıcı kendine göre temayı uyarlayabilsin."

## 2. Karar (öneri; itiraz yoksa böyle)
- Tema menüsüne **Özel** seçeneği ve **"Özelleştir…"** maddesi gelir (menü gruplu: Düz / Cam / Özel / Otomatik).
- Özel tema bir **taban** (yalnızca **Koyu** ya da **Açık**) ile başlar; cam temalar özelleştirilemez (yarı saydam yüzey renk seçimiyle karışırdı; ilk sürümde kapsam dışı).
- Kullanıcı **altı rengi** seçer: Zemin, Yüzey, Yazı, Vurgu, Kendi balonum, Soluk yazı. Diğer bütün belirteçler (yükseltilmiş yüzey, kenarlık, üstüne gelme, vurgu varyantları, `--on-accent`, `--input-border`, `--own-text`, `--own-time`, alıntı renkleri, `--avatar-fg`) bu altı renkten **otomatik türetilir**. Durum renkleri (tehlike, çevrimiçi, çip renkleri, okunmamış) tabandan alınır ve yüzeye karşı ayrıca denetlenir.
- Pencerede her renk için renk seçici + onaltılık kutu, **canlı önizleme** (sayfa anında değişir, Vazgeç eski haline döner), **Sıfırla** (tabana döner).
- **Okunurluk koruması (zorunlu):** türetilmiş her yazı/zemin çifti ≥ 4,5:1, arayüz kenarları ≥ 3:1. Sağlanmıyorsa ilgili satırda oran ve kırmızı uyarı çıkar, **Kaydet pasif** olur; "Otomatik düzelt" düğmesi rengi en yakın uyan tona çeker. Amaç: kullanıcı kendini okunmaz bir arayüzde kilitlemesin.

## 3. Depolama ve uygulama
- Kaydedilen: `{ base, colors: {6 renk}, tokens: {türetilmiş tam belirteç haritası} }`, yalnızca `#rrggbb` değerleri; okunurken her değer doğrulanır, bilinmeyen anahtar atılır, bozuksa taban temaya düşülür. Web: `localStorage` `ipchat-theme-custom` (`try/catch`); masaüstü: `config.json` içinde `themeCustom` (IPC `theme:getCustom`/`theme:setCustom`, gönderen denetimli; masaüstü değeri önceliklidir), seçim değeri `ozel`.
- Türetme **kayıt anında bir kez** yapılır ve tam belirteç haritası saklanır; böylece `web/index.html` içindeki sayfa boyanmadan çalışan satır içi betik türetme kodunu tekrarlamadan haritayı `documentElement.style.setProperty` ile uygular (ilk boyanışta yanıp sönme yok).
- Masaüstü sayfaları (`connect.html`, `welcome.html`) taban temanın renklerini gösterir (özel renkler bu sayfalara taşınmaz; bilinçli kapsam sınırı). Pencere ilk rengi `backgroundFor('ozel')` = seçilen Zemin; `nativeTheme.themeSource` tabana göre `dark`/`light`.
- Otomatik, özel temayı seçmez (Koyu/Açık arasında çözülür).
- Yeni dosyalar: `web/src/lib/theme-custom.js` (saf: `deriveTokens`, `checkContrast`, `autoFix`, `sanitizeCustom`), `web/src/components/ThemeCustomizeDialog.jsx` (`useDialogFocus`), `desktop/src/theme.js` genişler.

## 4. Test planı (önce başarısız test)
- `deriveTokens`: her taban için varsayılan altı renkten türeyen harita, **gerçek Koyu/Açık belirteçleriyle** ≥ 4,5:1 / ≥ 3:1 kuralına uyar; rastgele geçerli altı renkte, koruma "geçti" diyorsa **tüm** çiftler eşiği sağlar (özellik testi).
- `sanitizeCustom`: bozuk JSON, `#12`, `javascript:`, uzun metin, fazladan anahtar reddedilir.
- `autoFix` sonucu eşiği sağlar ve renk tonunu korur.
- Depolama `try/catch`, masaüstü IPC gönderen denetimi, `theme-sync` testinin `ozel` ile bozulmaması.
- Playwright (başsız Chromium): iki tabanda, uç renk seçimleriyle (siyah/beyaz zemin, aynı renk yazı+zemin) Kaydet'in pasif kalması, canlı önizleme, Sıfırla, yeniden yüklemede kalıcılık, ilk boyanışta yanıp sönme yok. **Gerçek Electron ve Windows'ta denenmedi** olarak raporlanır.

## 5. Riskler ve sınırlar
- Native `<input type="color">` Electron'da çalışır (Chromium); Mac'te görünümü farklı olabilir, denenmedi.
- Türetme formülü her zevke uymayabilir: ilk denemede kullanıcıdan "hangi türetilmiş renk kötü" geri bildirimi beklenir; gerekirse yükseltilmiş yüzey/kenarlık için ayrı seçici (v2).
- Sunucudan gelen sohbet ekranları sunucuda çalışan web sürümüne bağlıdır; **önce sunucu güncellenmeli**. Eski sunucu + yeni istemci: `ozel` bilinmeyen değer, Koyu'ya düşer.
- Kapsam dışı: cam temaların özelleştirilmesi, tema dışa/içe aktarma, sunucu çapında ortak tema.
- Eski "tema ince ayarları" maddesinin (origin değişiminde yanıp sönme, `config.json` yazma hatası, `store.js` `localStorage` koruması) üçü bu işe **dahil edilir**, çünkü aynı depolama koduna dokunulur.
