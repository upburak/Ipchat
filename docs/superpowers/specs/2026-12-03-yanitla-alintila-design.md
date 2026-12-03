# Yanıtla / alıntıla (tasarım)

**Durum (3 Aralık 2026 sonu): kodlandı ve bağımsız incelemeden geçti (0.7.0); gerçek bilgisayarda DENENMEDİ.** Önceki durum: kullanıcı genel olarak onayladı ("olabildiğince az onay iste, işi bitir", 3 Aralık 2026); ayrıntı kararları aşağıda ve uygulayıcı kararıdır. Kodlanmadı.

## 1. Amaç
Bir mesaja **yanıt** verirken yanıtın üstünde o mesajın kısa **alıntısı** görünsün; alıntıya tıklayınca asıl mesaja gidilsin. Alıntı ile yanıt ayrı özellik değil, tek özelliktir. Metin mesajlarını ve dosya/resim mesajlarını yanıtlayabilirsin. İlet (0.6.5) ayrı kalır; metin mesajı iletme bu işe girmez.

## 2. Kullanıcı davranışı
- Her mesajda (gelen/giden, metin/dosya) **İlet'in yanında "Yanıtla"** düğmesi. Grup bilgi satırlarında (`kind='system'`) yoktur.
- Düğmeye basınca yazı alanının üstünde **yanıt çubuğu**: "<ad> kişisine yanıt: <kısa metin>" ve **Vazgeç (X)**. Yazı alanına odak gider. Esc çubuğu kapatır (alan boşsa; alan doluysa yalnızca çubuk kapanır, metin silinmez).
- Gönderince mesaj, balonun üstünde **alıntı kutusu** (sol çizgi `--quote-bar`, zemin `--quote-bg`, yazı `--quote-text`; belirteçler her temada zaten var) ile görünür: gönderen adı + en çok 140 karakter metin (üç noktayla kesilir) ya da dosya için tür ikonu + dosya adı.
- Alıntıya tıklayınca/Enter ile asıl mesaja kayar ve kısaca vurgulanır (aramadaki "mesaja git" mantığı yeniden kullanılır: yüklü değilse `/api/messages/around` ile çevresi yüklenir, "En yeni mesajlara dön" bandı çıkar).
- Yanıtlanan mesaj artık görünmüyorsa (kullanıcı silindi → ad "Silinmiş kullanıcı"; grupta sonradan eklenen üye için görünmeyen eski mesaj) alıntı kutusu "Bu mesaj görüntülenemiyor" der, içerik gösterilmez, tıklanmaz.
- Sohbet değişince yanıt çubuğu kapanır (başka sohbete sızmaz). Yükleme sürerken de yanıt seçilebilir; dosya gönderimi yanıtla birlikte giderse yanıt yalnızca **ilk** dosyaya eklenir.

## 3. Sunucu
- Göç: `messages.reply_to_id INTEGER NULL` (`ALTER TABLE`, yabancı anahtar YOK: users göçündeki gibi tablo yeniden kurmaktan kaçın; tutarlılık kodda).
- `message:send` yeni alan `replyToId` (yalnızca tamsayı/sayısal metin). Doğrulama: hedef mesaj var, `kind='message'`, **aynı konuşmada** (1:1'de iki kişi arasında; grupta aynı grup) ve göndericinin görebildiği (`id > joined_message_id` kuralı) olmalı. Aksi halde ack hatası "Yanıtlanan mesaj bulunamadı" ve mesaj **gönderilmez**. Geçersiz tür (`{}`, dizi) → yok sayılmaz, hata.
- **Alıntı önizlemesi sunucuda üretilir, istemciye güvenilmez** ve **her izleyici için ayrı** hesaplanır: `reply: { id, senderId, senderName, text (≤140), fileName, fileType, unavailable }`. `unavailable=true` olduğunda yalnızca `{ id, unavailable: true }` döner (içerik sızmaz).
  - Geçmiş (`GET /api/messages`), `around`, arama sonuçları ve `message:new` bu alanı taşır.
  - **Grup yayını kritik:** aynı yük bütün üyelere gitmez; yanıtlı mesajda sunucu her üyeye kendi `user:<id>` odasından, o üyenin `joined_message_id` sınırına göre hesaplanmış önizlemeyle yollar (yanıtsız mesajlarda eski oda yayını sürer). `id > joined_message_id` kuralı önizleme sorgusunda da uygulanır: grup mesajı döndüren her yeni yol bu kuralı uygular (CLAUDE.md).
  - Silinmiş kullanıcının mesajı: ad `Silinmiş kullanıcı`, içerik görünür kalır (mesajlar kalır kararı); yalnızca ad maskelenir.
- Okunmamış sayımı, bildirim, rozet: değişmez (yanıt normal mesajdır; bildirim metni yine `Yeni mesaj`, alıntı bildirime girmez).
- `reply_to_id` istemci tarafından başka alıcıya taşınamaz (konuşma eşleşmesi zorunlu).

## 4. Web
- `web/src/lib/reply.js` (saf, testli): `replyPreviewText`, `canReply(message)`, yanıt durumu sıfırlama kuralı (sohbet/oturum değişimi), alıntı kutusu görünüm verisi.
- `ChatWindow.jsx`: Yanıtla düğmesi, yanıt çubuğu, `message:send`'e `replyToId`; `MessageBubble`'da alıntı kutusu. Kimlik/oturum korumaları (`sameSession`) uygulanır; gönderim hatasında çubuk kalır, hata satırı çıkar.
- Renkler yalnızca mevcut `--quote-*` belirteçleri; yeni belirteç gerekirse **tüm temalarda** (cam ve özel tema dahil) eklenir, kontrast testi çiftleri genişletilir.

## 5. Testler
Sunucu: geçerli yanıt, başka konuşmadan/system satırından/yok mesajdan yanıt reddi, `joined_message_id` ile görünmeyen asıl mesajın içeriğinin sızmaması (geçmiş, around, canlı yayın, arama), silinmiş kullanıcı adı maskesi, bozuk `replyToId` türleri, göç eski veritabanında. Web: `reply.js` saf mantığı. Playwright (başsız): çubuk, gönderim, alıntıya tıklayınca kayma, sohbet değişince çubuğun kapanması, görünmeyen alıntı.

## 6. Kapsam dışı / bilinen sınırlar
Mesaj düzenleme/silme yok (alıntı hiç bayatlamaz). Alıntı zinciri (yanıtın yanıtı) yalnızca bir seviye gösterilir. İlet'te alıntı taşınmaz. Eski sunucu + yeni istemci: Yanıtla düğmesi hata verir ("sunucu eski sürümdeyse güncellenmeli"); yeni sunucu + eski istemci: alıntı görünmez, mesaj normal görünür. Sunucu önce güncellenmeli.
