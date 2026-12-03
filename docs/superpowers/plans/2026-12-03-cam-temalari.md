# Plan: cam temaları + gruplu tema menüsü (0.6.7 parçası)

Spec: `docs/superpowers/specs/2026-12-03-cam-temalari-design.md` (onaylı). TDD: her adımda önce başarısız test.

1. **Test (kırmızı):** `web/test/theme.test.js` ve `theme-contrast.test.js`: geçerli değerler `koyu, acik, cam-okyanus, cam-gece, cam-buz, cam-lavanta, otomatik`; her cam blokta REQUIRED belirteçler + `--glass-blur`, `--page-bg`, `--quote-bg`, `--quote-bar`, `--quote-text` (düz temalarda da quote belirteçleri; `--glass-blur: none`); cam bloklarda yarı saydam yüzey zemin degradesinin iki ucuna bindirilerek kontrast hesabı (yazı/soluk/vurgu ≥ 4,5, kenar ≥ 3); `backdrop-filter` ve 2'den çok duraklı gradient yasağı yalnızca `cam-` blokları ve onlara bağlı kurallar dışında geçerli; opak yedek (`@supports not`, `prefers-reduced-transparency`) var; `web/index.html` betiği yeni değerleri tanıyor.
2. **CSS:** `style.css` 4 yeni blok (spec §2 paleti; kalan belirteçler ölçülerek), quote belirteçleri 6 temaya, `--page-bg`/`--glass-blur` kullanımı yalnızca kenar çubuğu, sohbet başlığı, yazı alanı, modal, emoji paneli, tema menüsü; yedekler.
3. **JS:** `theme.js` listeleri/etiketleri, Otomatik koyu/açık ile aynı, bilinmeyen değer → Koyu; `ThemeMenu.jsx` grup başlıkları (Düz / Cam / Otomatik), klavye gezinmesi korunur; `index.html` satır içi betik.
4. **Masaüstü:** `connect.html`/`welcome.html` dört temanın düz kopyası; `theme-sync.test.js`; `window-options.js` `backgroundFor`; `desktop/src/theme.js` geçerli liste; `main.js` `themeSource` aileye göre.
5. **Avatar:** `--avatar-fg` her cam temada avatar zeminleriyle ≥ 4,5:1 (gerekirse temaya özel).
6. **Doğrulama:** `npm test -w server/web/desktop`, `npm run build` gerçek çıkış kodlarıyla; Playwright ile 4 tema × (giriş, sohbet, hesaplar, pencere, emoji paneli, tema menüsü), blur'lu ve yedek (opak) görünüm; gerçek Electron DEĞİL.
7. Bağımsız inceleme → düzeltme → belge (README sürüm satırı yalnızca sürüm yayınlanırken).
