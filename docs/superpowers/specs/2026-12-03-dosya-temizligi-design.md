# Eski dosyaların onaylı temizliği (3 ay)

**Durum:** onaylandı (3 Aralık 2026, kullanıcı: "onaylandı"); Dosya temizliği: onaylandı (sabit 90 gün, tüm taraflar onaylar, kart kalır). Uygulama sırası CLAUDE.md "Sıradaki işler". Kod henüz yazılmadı ya da yazılıyor; gerçek ortamda denenmedi.

## 1. İstek
"Yüklenen dosyaların temizliği: sunucu ve istemcilere, aynı konuşma üzerinde 3 ay geçmişse dosya temizliği yapılacağı bildirimi yap ve kullanıcılardan onay alındığında temizle."

## 2. Kurallar
1. **Uygun dosya:** mesajı **90 günden eski** bir yüklemedir. Aynı dosya (aynı `file_url`) İlet ile birden çok mesajda/konuşmada kullanıldıysa, o dosyaya bağlı **tüm** mesajlar 90 günden eski olmalıdır ve **o dosyanın geçtiği her konuşmanın** teklifi tam onaylanmış olmalıdır (aksi halde bir konuşmada silinen dosya başka konuşmada bozuk kart bırakırdı).
2. **Teklif (öneri kaydı):** sunucu günde bir kez, her konuşma (birebir çift ya da grup) için uygun dosyaları bir **anlık görüntü** olarak toplar: mesaj numaraları, dosya sayısı, toplam boyut, en eski tarih. Teklifin kapsamı sonradan değişmez; yeni eskiyen dosyalar sonraki teklife girer. Aynı konuşmada açık teklif varken yenisi açılmaz.
3. **Onaylayacaklar:** birebirde iki kişi; grupta, teklifteki dosya mesajlarından **en az birini görebilen** üyeler (sonradan eklenen üye `joined_message_id` yüzünden görmediği dosyayı onaylamak zorunda değildir). Kapatılmış hesaplar sayılmaz. Hepsi onaylayınca silinir; **biri onaylamazsa dosya kalır** (7 günde bir banner yeniden hatırlatır; yönetici kimlerin beklediğini görür ama onaysız silemez).
4. **Silme:** yalnızca sunucuda, yalnızca `isUploadUrl` biçimine uyan ve `lstat` ile düz dosya olan yollar, `server-data/uploads` dışına çıkamaz. Önce `messages.file_cleaned_at` yazılır (tek işlemde), sonra dosya silinir; silme başarısız olursa kayıt "temizlendi" kalır ve sonraki turda yeniden denenir. Ad, tür ve boyut kayıtlı kalır; arayüzde kart **"Dosya temizlendi"** der, indirme/büyütme/İlet kapanır. Eski satırlar ve `file_size` `NULL` olan dosyalar da aynı yolla işlenir.
5. **Yetim dosyalar** (hiçbir mesajın göstermediği, 7 günden eski yüklemeler): konuşması olmadığı için onaylayacak kimse yoktur. Yönetici ekranında sayı + boyut gösterilir ve **yönetici düğmeyle** siler (otomatik silme yok).

## 3. Bildirim
- **İstemci:** konuşma açıkken üstte banner: "3 aydan eski N dosya (X MB) temizlenecek. Tüm taraflar onaylayınca silinir." + **Onayla** / **Şimdi değil**; Onayladıysa "Diğer tarafların onayı bekleniyor (k/n)". Kişi/grup listesinde ilgili satırda küçük "Temizlik onayı" etiketi. **İşletim sistemi bildirimi, okunmamış sayısı, rozet ve sayfa başlığı değişikliği yok** (sistem satırı kuralı gibi). Çevrimdışıyken gelen teklif, kullanıcı girince görünür.
- **Sunucu / yönetici:** Hesaplar ekranında "Dosya temizliği" bölümü: bekleyen teklif sayısı, geri kazanılacak toplam boyut, `uploads` klasör boyutu, yetim dosya sayısı/boyutu, kimlerin onay beklediği.
- Banner, konuşmanın dosya mesajlarında görünür olmayan kişilere gösterilmez.

## 4. Sunucu tasarımı
- Tablolar: `cleanup_proposals(id, conv_key, created_at, status, message_ids_json, file_count, total_bytes, oldest_at)`, `cleanup_approvals(proposal_id, user_id, approved_at)`; `messages.file_cleaned_at` göçü (idempotent `ALTER TABLE`).
- Zamanlayıcı: açılışta ve her 24 saatte bir (`setInterval`, ağ gerekmez). Test için saat enjekte edilir.
- Olaylar (kimlik ve yetki her çağrıda veritabanından okunur): `cleanup:list` (kullanıcının görebildiği açık teklifler), `cleanup:approve {proposalId}` (idempotent; yalnızca onaylayacaklar), yayınlar `cleanup:updated`. Yönetici uçları `/api/admin/cleanup` (özet, yetim silme).
- Grup görünürlüğü kuralı (`id > joined_message_id`) ve `kind='system'` dışlaması teklif toplamada da uygulanır.
- Web: her asenkron yanıt `sameSession` ile korunur; `FileCard` ve `ImageViewer` temizlenmiş durumu bilir; `isCurrentUploadUrl` kuralı İlet'te temizlenmiş dosya için düğmeyi gizler.

## 5. Test planı (önce başarısız test)
Saf mantık: uygunluk (90 gün sınırı, İlet'le çok konuşmalı dosya), onaylayacak kümesi (sonradan eklenen üye, kapatılmış hesap), teklif anlık görüntüsünün değişmezliği, yol güvenliği (sembolik bağ, `..`, yabancı biçim), idempotent onay, yetkisiz onay reddi. Gerçek sunucu + geçici veri: zamanı ileri alınmış teklif akışı, silme sonrası kartın durumu, silme hatasında yeniden deneme. Playwright: banner, onay, "bekleniyor", temizlenmiş kart, rozet/başlık değişmemesi. **Gerçek ağda ve Electron'da denenmedi** olarak raporlanır.

## 6. Riskler
- Silme geri alınamaz; bu yüzden tüm tarafların onayı ve anlık görüntü kapsamı. Yedekler eski dosyaları tutabilir.
- Hiç onaylamayan tek kullanıcı temizliği süresiz bekletebilir (bilinçli; yönetici görünürlüğü var).
- Eski istemci banner'ı göremez; teklif tamamlanmaz (zararsız). **Önce sunucu güncellenmeli.**
- Kapsam dışı: yaş/boyut eşiğinin ayarlanabilir olması (ilk sürümde sabit 90 gün), otomatik silme, kullanıcı başına kota.
