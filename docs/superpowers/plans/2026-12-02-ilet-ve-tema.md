# İlet ve Tema Menüsü Planı

Spec'ler: `docs/superpowers/specs/2026-11-27-dosya-gonderimi-gorunumu-design.md` §7.10 (İlet) ve `docs/superpowers/specs/2026-12-02-tema-menusu-design.md`. Yeni bağımlılık yok; testler `node:test`; renkler yalnızca belirteçler.

### Task 1: İlet (web, sunucu değişikliği yok)
Dosya mesajlarında İlet düğmesi + alıcı seçici (`web/src/components/ForwardDialog.jsx`, saf yardımcı `web/src/lib/forward.js` testli: alıcı listesi süzme/arama, hedef biçimi), `ChatWindow.jsx` bağlantısı (mevcut `sendFileMessage`/kimlik/soket korumaları), CSS belirteçleriyle, Playwright ölçümü (resim ve kart, aynı sohbete ve başka kişiye/gruba iletme, sunucuda iki mesaj ve aynı dosya adresi, boyut diskten, klavye/Esc/odak, arama, hata yolu: soket kesik).

### Task 2: Tema menüsü
Açık tema bloğu (`web/src/style.css`, `desktop/src/connect.html`, `desktop/src/welcome.html` üç dosyada eşit), saf `web/src/lib/theme.js` (+ testleri), `web/index.html` erken uygulama, kenar çubuğu menüsü, masaüstü köprüsü ve `config.json` saklaması, `window-options.js`/`main.js` arka plan ve `nativeTheme`. Playwright ölçümü iki temada tüm ekranlar.

### Task 3: Belgeler ve sürüm 0.6.5
README, CLAUDE.md, spec Durum, sürüm numarası.
