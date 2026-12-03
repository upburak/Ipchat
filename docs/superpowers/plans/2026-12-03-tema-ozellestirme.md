# Tema özelleştirme ("Özel" tema): uygulama planı

Tasarım: `docs/superpowers/specs/2026-12-03-tema-ozellestirme-design.md`. Her adım önce başarısız test, sonra kod, sonra küçük commit.

## Kararlar (spec'in belirsiz bıraktığı yerler, en basit/güvenli yorum)
- `ozel` seçimi sayfaya **taban temanın adıyla** (`data-theme="koyu|acik"`) yazılır; türetilmiş belirteçler `documentElement.style` üzerine satır içi yazılır. Böylece `:root[data-theme]` blokları, `color-scheme` ve cam kuralları aynen çalışır, taban belirteçler kopyalanmaz.
- Saklanan belirteç değerleri `#rrggbb` ya da `#rrggbbaa` (yarı saydam belirteçler için; `rgba()` JS'te sabit renk denetimine takılır).
- Sabit renk değerleri yalnızca `web/src/lib/theme-custom-base.js` içinde durur (avatar.js gibi izinli dosya); değerlerin CSS ile birebir eşitliği testle denetlenir.
- Canlı önizleme yalnızca okunurluğu geçen renklerde uygulanır (pencerenin kendisi okunmaz hale gelmesin).
- Durum renkleri (tehlike, çevrimiçi, çipler) tabandan gelir ve türetilen yüzeye karşı otomatik açılır/koyulaştırılır; yüzeyi tonlayan arka planlar yüzeyden türetilir.

## Adımlar
1. `theme-custom-base.js` + `theme-custom.js` (saf): renk yardımcıları, `deriveTokens`, `checkContrast`, `summarizeFailures`, `autoFix`, `sanitizeCustom`/`normalizeCustom`. Testler: taban eşitliği, varsayılanlar eşiği geçer, özellik testi (rastgele renk, "geçti" ise tüm çiftler geçer), autoFix, sanitize.
2. `theme.js`: `ozel` seçimi, `applyTheme(..., custom)`, depolama, köprü (`getCustom/setCustom`), önizleme, kaydetme; bekleyen köprü yazımı bayrağı (config.json yazma hatası). `web/index.html` erken betik (`ozel`, `ipchat-theme-custom`, masaüstü eşzamanlı köprü). `store.js` `localStorage` koruması.
3. Arayüz: `ThemeMenu` (Özel grubu + Özelleştir…), `ThemeCustomizeDialog.jsx`, CSS (yalnızca `var(--…)`).
4. Masaüstü: `theme.js` (`ozel`, `themeCustom` sanitize, `themeSourceFor`, `pageThemeFor`), `window-options.js` (`backgroundFor('ozel', custom)`), `main.js` IPC (`theme:getCustom/setCustom/getSync`), `preload.cjs`.
5. Doğrulama: üç takım + build; Playwright (gerçek Chromium) ile menü, canlı önizleme, kalıcılık, kontrast engeli, geri dönüş.
