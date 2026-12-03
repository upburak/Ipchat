# Yanıtla / alıntıla uygulama planı

Tasarım: `docs/superpowers/specs/2026-12-03-yanitla-alintila-design.md`. Her adım önce başarısız test.

1. **Göç:** `messages.reply_to_id INTEGER NULL` (`migrate.js` + `db.js` CREATE TABLE); eski veritabanında test.
2. **Sunucu `server/src/reply.js`:** `parseReplyToId`, `findReplyTarget` (aynı konuşma, `kind='message'`, `id > joined_message_id`), `previewFor(row, viewerId)` (izleyici başına önizleme; görünmezse yalnızca `{id, unavailable:true}`), `attachReplies(rows, viewerId)`.
3. **`message:send`:** `replyToId` doğrulaması; geçersizse ack hatası, mesaj gitmez. `message:new` izleyici başına (grupta her üyenin `user:<id>` odasına ayrı).
4. **Geçmiş / around / arama:** `attachReplies` uygulanır (arama satırlarına `reply_to_id` eklenir).
5. **Web `lib/reply.js` (saf):** önizleme metni, `canReply`, durum sıfırlama kuralı, alıntı kutusu verisi. Testli.
6. **Web arayüz:** Yanıtla düğmesi, yanıt çubuğu (Vazgeç, Esc), alıntı kutusu, alıntıya tıklayınca mesaja git (arama mantığı), sohbet değişince kapanma, yükleme sırasında yalnızca ilk dosyaya ekleme. Yalnızca `--quote-*` belirteçleri.
7. **Doğrulama:** üç takım + build; Playwright ile iki kullanıcı + grup senaryosu, ağ yanıtlarında sızıntı taraması, dört temada okunurluk.
