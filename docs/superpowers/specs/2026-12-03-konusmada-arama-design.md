# Konuşmada arama

**Durum:** onaylandı (3 Aralık 2026, kullanıcı: "evet"). Kod yazılıyor; gerçek ortamda denenmedi.

## 1. İstek ve kapsam
Kullanıcı (3 Aralık): "konuşmalarda arama yapma seçeneğini ekle". Kapsam sorusu yanıtsız kaldı; **varsayılan: yalnızca açık konuşmada arama** (kişi ya da grup). Tüm konuşmalarda arama kapsam dışı (istenirse ayrı iş).

## 2. Davranış
- Sohbet başlığında arama simgesi (`aria-label` "Konuşmada ara"); tıklayınca başlığın altında arama çubuğu açılır, odak kutuda. Esc ya da Kapat çubuğu kapatır.
- Yazdıkça (300 ms bekleyerek) en yeni eşleşmeden eskiye doğru sonuç listesi: gönderen, gün-saat, eşleşen kelime vurgulu kısa parça. **Daha eski sonuçları göster** düğmesi sonraki sayfayı getirir.
- Sonuca tıklayınca sohbet o mesajın çevresini yükler, mesaj kaydırılıp vurgulanır (kısa süre). Yüklü geçmişte yoksa `around` ile çevresi çekilir.
- Arama Türkçe duyarlıdır: büyük/küçük harf ve "ı/İ/i/I" farkı yok sayılır, ş-s, ğ-g, ç-c, ö-o, ü-u eşlenir (`foldText` mantığı, `web/src/lib/emoji.js`). Birden çok sözcük yazılırsa hepsi mesajda geçmelidir (sırasız).
- Dosya mesajlarında dosya adı da aranır; mesaj gövdesi boş olabilir.

## 3. Sunucu
`GET /api/messages/search?withUser=<id>|withGroup=<id>&q=<metin>&before=<id>&limit=<≤50>` ve `GET /api/messages/around?…&id=<id>`.
- **Kurallar (zorunlu):** grup aramasında üyelik denetlenir ve `id > joined_message_id` uygulanır (sonradan eklenen üye eski mesajı aramayla öğrenemez); `kind = 'system'` satırlar sonuca girmez; kişi aramasında yalnızca iki tarafın mesajları. `around` da aynı görünürlük kuralını uygular.
- SQLite `LIKE` yalnızca ASCII büyük/küçük harfi katlar, Türkçe katlamaz. Bu yüzden sunucu konuşmayı `id DESC` ile 500'lük gruplar halinde okur, JS'te katlayıp süzer, `limit` sonuç dolunca ya da 20 000 mesaj taranınca durur (okul ölçeğinde yeterli; dizin/FTS gerekmez). Tarama sınırına varılırsa yanıt `truncated: true` döner ve arayüz "Daha eskilere bakılmadı" der.
- `q` en çok 100 karakter, en az 2 karakter; string olmayan/bozuk girdi 400 döner.
- Yanıt: `[{ id, sender_id, body, file_name, created_at }]` (başka alan sızdırılmaz).

## 4. Web
`web/src/lib/search.js` (saf: `foldText` yeniden kullanımı, `highlightParts`), `SearchBar.jsx`, `ChatWindow.jsx` bağlantısı. Her asenkron yanıt `sameSession` + sohbet kimliği korumalıdır (sohbet değişince eski yanıt atılır).

## 5. Testler (önce başarısız)
Sunucu: Türkçe katlama (İ/ı/ş), üyelik reddi, `joined_message_id` sınırı (eski mesaj bulunmaz), `system` satırı bulunmaz, `around` aynı sınır, kısa/uzun/bozuk `q`, `truncated`. Web: `highlightParts`, ardışık sayfa birleştirme. Playwright ile ölçüm (başsız Chromium; gerçek Electron değil).

## 6. Riskler / bilinen sınır
Çok büyük konuşmalarda tarama sınırı; `/uploads` dosyalarının içeriği aranmaz; sürüm uyumu: arama sunucudan gelen web arayüzüne bağlıdır, önce sunucu güncellenir.
