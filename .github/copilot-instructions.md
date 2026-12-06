# Ipchat: Copilot için talimatlar

Ayrıntılı proje notları `CLAUDE.md` dosyasındadır; işe başlamadan önce onu oku.

- Ipchat yerel ağda çalışan MSN tarzı bir mesajlaşma uygulamasıdır. Arayüz metinleri, commit mesajları ve belgeler **Türkçe**dir.
- Yapı: `server/` (Node.js, Express, Socket.IO, `node:sqlite`), `web/` (React + Vite + zustand), `desktop/` (Electron 45.3.2, sürüm sabit).
- Test: yalnızca `node:test`. Yeni test kütüphanesi ekleme. Komutlar: `npm test -w server`, `npm test -w web`, `npm test -w desktop`, `npm run build`.
- Hata düzeltirken önce hatayı yakalayan başarısız bir test yaz, sonra en küçük doğru değişikliği yap, sonra ilgili testleri çalıştır.
- Renkler yalnızca `web/src/style.css` başındaki belirteç bloklarındadır; bileşen kurallarında renk değeri yazma, `var(--…)` kullan.
- Yüklenen dosya adresi biçimi üç yerde denetlenir (`server/src/uploads.js`, `web/src/lib/files.js` iki işlev); birini değiştirirsen üçünü birlikte değiştir.
- Sürüm numarasını (`desktop/package.json`), `main` dalını, Release'i ve README sürüm geçmişini değiştirme; bunları proje sahibi yapar.
- Gizli bilgi, parola, hesap verisi ekleme (repo herkese açık).
- Doğrulamadığın şeyi doğrulanmış gibi yazma. PR açıklamasında hangi testi çalıştırdığını ve sonucunu açıkça yaz; gerçek Windows/Mac'te denenmeyen şeyi "denenmedi" diye belirt.
- Kısa ve sade yaz. Proje sahibi yazılımcı değildir; açıklamaları Türkçe ve anlaşılır tut.
