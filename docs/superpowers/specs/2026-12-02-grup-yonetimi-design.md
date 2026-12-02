# Grup Yönetimi: Üye Ekleme ve Ad Değiştirme (kısa tasarım)

Tarih: 2026-12-02
Durum: kullanıcı onayladı (2 Aralık 2026); uygulandı (0.6.6, `main`'de); gerçek ortamda denenmedi (yalnızca Linux'ta başsız tarayıcıda ölçüldü)
İlgili: `2026-11-27-dosya-gonderimi-gorunumu-design.md` (mesaj/dosya kuralları), 0.3.0 okunmamış sayımı (CLAUDE.md "Okunmamış sayımı baseline'a dayanır")

## 1. Amaç ve neden
Kullanıcı (2 Aralık): *"açılmış bir grup konuşmasına kullanıcı eklemesin ve grup adının değiştirilebilmesi seçeneklerini ekle."* Bugün bir grup oluşturulurken üyeler bir kez seçilir; sonradan ne üye eklenebilir ne ad değişir (`groups.created_by` var, başka yönetim yok).

## 2. Kararlar (kullanıcı seçti, 2 Aralık)
- **Yetki:** grubun **oluşturanı** ve sunucu **yöneticisi** (admin) üye ekleyebilir ve adı değiştirebilir. Diğer üyeler yalnızca görür.
- **Eski mesajlar:** sonradan eklenen üye grubun **eklenmeden önceki mesajlarını ve dosyalarını görmez**; yalnızca eklendikten sonrakini görür. (Grubu oluştururken seçilen ilk üyeler her şeyi görür, bugünkü gibi.)
- **Bilgi satırı:** üye eklenince ve ad değişince grup sohbetinde kısa gri bir bilgi satırı çıkar (örn. "Ali gruba eklendi", "Grup adı "Matematik 9A" oldu"); kim yaptığı satırda yazar ("Burki, Ali'yi gruba ekledi").

## 3. Kapsam dışı
Üye çıkarma/gruptan ayrılma, grup silme, oluşturan değiştirme, grup resmi, eski mesajları sonradan açma, birden çok yönetici seçme.

## 4. Davranış
**Sunucu:**
- `group_members` tablosuna `joined_message_id INTEGER NOT NULL DEFAULT 0` eklenir (`migrate.js`, mevcut veriye zarar vermeden; mevcut üyeler 0 = her şeyi görür). Sonradan eklenen üyede değer, ekleme anındaki en büyük mesaj numarasıdır; o üye için grup mesaj listesi, okunmamış sayımı ve canlı akış `id > joined_message_id` kuralıyla sınırlanır.
- Bilgi satırı **mesaj olarak saklanır** (`messages.kind TEXT NOT NULL DEFAULT 'message'`, bilgi için `'system'`; `body` insan okunur metin, `sender_id` işlemi yapan kullanıcı). Bilgi satırları okunmamış sayımına **girmez** ve bildirim üretmez; dosya alanları boştur. Eski istemciler `kind`'ı bilmez ve satırı sıradan mesaj gibi gösterir (bilinen sınır).
- Yeni soket olayları (hepsi `ack` döner, bozuk tipli girdi sunucuyu düşürmez, bkz. 0.6.2 sertleştirmesi): `group:rename` `{ groupId, name }` ve `group:addMembers` `{ groupId, userIds }`. Yetki: işlemi yapan oturum grubun `created_by`'ı ya da `isAdmin` olmalı, aksi halde hata ack'i ("Bunun için yetkin yok"). Ad: `trim`, boş olmaz, en çok 60 karakter. Üyeler: yalnızca `active` kullanıcılar, zaten üye olanlar sessizce atlanır, en çok 100 kişi/çağrı; geçersiz/onaysız kullanıcı varsa hiçbiri eklenmez ve hata döner.
- Canlı yayın: grup odasındaki herkese `group:updated` `{ group, members }` ve bilgi satırı mesajı (`message:new`) gider; yeni eklenen üyelerin açık soketleri gruba katılır (`socket.join`) ve onlara grubun kendisi (`group:created` benzeri) gönderilir ki listelerinde görünsün. Geçmiş listesi (`GET /api/messages/...`) sınırlamayı uygular.
- `GET /api/groups` (varsa) üyeleri ve `created_by` döndürür; istemci yetkiyi `created_by === currentUser.id || currentUser.isAdmin` ile gösterir, ama **asıl denetim sunucudadır**.

**Arayüz:**
- Grup sohbeti başlığında (grup adının yanında) küçük bir **"Grup ayarları"** düğmesi (`aria-label="Grup ayarları"`, tüm üyelerde görünür). Açılan pencere (`role="dialog"`): grup adı alanı + Kaydet (yalnızca yetkilide etkin; yetkisiz için salt okunur ve açıklama "Adı yalnızca grubu oluşturan ya da yönetici değiştirebilir"), **üye listesi** (herkes görür; kim oluşturan işaretli), **Üye ekle** bölümü (yalnızca yetkilide; grupta olmayan onaylı kişiler arama kutusuyla listelenir, birden çok seçilip Ekle'ye basılır). Esc/Kapat ile kapanır, odak geri döner; sonuç ve hata satırları (`role="alert"`) görünür; tema belirteçleri (Koyu ve Açık temada okunur).
- Bilgi satırı sohbet listesinde ortalanmış, soluk, tek satır olarak çizilir (kendi balonu/saat/İlet yok).
- Kenar çubuğundaki grup adı ve açık sohbet başlığı `group:updated` ile anında güncellenir.

## 5. Güvenlik ve sertleştirme
- Yetki yalnızca sunucuda; istemcideki gizleme kolaylık içindir.
- Grup olmayan kimlik, olmayan grup, grubun üyesi olmayan oturum: hata ack'i, çökme yok.
- Eski mesaj sınırı yalnızca arayüzde değil **sunucuda** uygulanır (geçmiş listesi, canlı olay, okunmamış sayımı, `message:send` alıcısı olarak üyelik kontrolü zaten var).
- Dosya iletme (İlet) ve diğer yollarla eski mesajlara erişim: yeni üye, eski dosya adresini bilmediği sürece göremez (adresler tahmin edilemez, `/uploads` herkese açık statik kalır; bu bilinen bir sınırdır ve README'de yazılır).

## 6. Riskler
- `messages.kind` ve `group_members.joined_message_id` göçleri mevcut veritabanında çalışmalıdır (testle; 0.6.1'den gelen bir veritabanı simüle edilir).
- Okunmamış sayımı ve `unread_baseline_id` mantığı değişmemeli (CLAUDE.md).
- Eski sunucu + yeni istemci: yeni olaylar bilinmez (düğme hata ack'i/zaman aşımı gösterir); yeni sunucu + eski istemci: bilgi satırı sıradan mesaj gibi görünür. Gerçek Electron/Windows/Mac'te denenmez, Playwright ile ölçülür.
