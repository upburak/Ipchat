# Emoji Seçici (kısa tasarım)

Tarih: 2026-12-02
Durum: kullanıcı istedi (2 Aralık 2026: "emojiler yok, konuşmada kullanmak için"); tasarımı kullanıcıya yazıyla sunuldu ve itiraz gelmedi (açık "onaylıyorum" sözü yok); uygulandı (0.6.6, dalda); yalnızca Linux'ta başsız tarayıcıda ölçüldü, gerçek ortamda denenmedi
İlgili: `2026-12-02-grup-yonetimi-design.md` (aynı sürüm), CLAUDE.md "Sıradaki işler" (eski not: "Emoji seçici ... kullanıcı 'şu an yok' dedi", 2 Aralık'ta kullanıcı istedi)

## 1. Amaç ve neden
Kullanıcı sohbet yazarken emoji kullanmak istiyor; arayüzde hiç emoji girişi yoktu (Windows'un kendi paneli dışında).

## 2. Karar (kontrolcü önerisi, kullanıcı itiraz etmedi)
- Yazı alanında, ataç düğmesinin yanında bir **yüz simgesi** (SVG, emoji karakteri değil; `aria-label="Emoji ekle"`). Tıklayınca yukarıda açılan, **modal olmayan** küçük bir panel: üstte **Türkçe arama** (büyük/küçük harf ve Türkçe işaretlere duyarsız; "kalp", "gülen", "ates"), **Son kullanılanlar** satırı (bilgisayar başına `localStorage` `ipchat-recent-emoji`, en çok 24, `try/catch`'li) ve altı kategori sekmesi: Yüzler, Eller ve insanlar, Hayvanlar ve doğa, Yiyecek ve içecek, Etkinlik ve nesneler, Semboller.
- Seçilen emoji yazı alanında **imlecin olduğu yere** (seçili metin varsa onun yerine) eklenir, imleç emojinin arkasına geçer, panel açık kalır.
- Kendi listemiz (`web/src/lib/emoji-data.js`): yaklaşık 455 emoji, Türkçe ad ve anahtar kelimelerle; **bayrak yok** (Windows'ta harf görünür), **ten rengi çeşidi yok**, **Unicode 12'den yeni yok**. Yeni bağımlılık yok; çizim işletim sisteminin emoji yazı tipiyle.
- Fare/klavye odağı: fareyle açılınca odak yazı alanında kalır (yazmaya ve Enter ile göndermeye devam edilir); klavyeyle açılınca odak arama kutusuna gider; Esc kapatır ve odağı yazı alanına döndürür; yükleme sürerken düğme pasif.
- Renkler yalnızca tema belirteçleriyle (Koyu ve Açık temada okunur).

## 3. Kapsam dışı
Bayrak ve ten rengi çeşitleri, emoji ile tepki verme (mesaja emoji bırakma), GIF/çıkartma, sunucu tarafı değişiklik (emoji düz metindir), Windows'un kendi emoji paneliyle (Win+.) tümleşik çalışma garantisi.

## 4. Riskler
- Emoji görünümü işletim sistemine bağlıdır (Windows 10 ile 11 farklı çizer); gerçek bilgisayarda denenmedi.
- 375 px'te uygulamanın dar ekran düzeni olmadığı için ek düğme "Gönder"i daha da sağa iter (önceden de bir sınırdı).
