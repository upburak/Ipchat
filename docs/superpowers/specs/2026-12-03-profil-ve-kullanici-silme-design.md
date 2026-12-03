# Profil düzenleme (ad, ünvan, resim) ve yönetici "Kullanıcıyı sil"

**Durum:** onaylandı (3 Aralık 2026, kullanıcı: "onaylıyorum başla"). **Sunucu tarafı ve web arayüzü kodlandı, bağımsız incelemeden geçti, bulgular düzeltildi (0.6.8)** (dal `claude/funny-mccarthy-x885lo`; yalnızca Linux'ta otomatik testlerle, curl ve başsız Chromium'la (Playwright) denendi; gerçek Electron, Windows ve Mac'te denenmedi). Web: `web/src/lib/profile.js`, `Avatar.jsx`, `ProfileDialog.jsx`; Hesaplar'da Profil ve Sil düğmeleri.

## 1. İstek ve kararlar
Kullanıcı (3 Aralık, test sırasında): hem sunucu (yönetici) hem kullanıcı tarafında **profil düzenleme** (isim, resim/avatar, ünvan gibi seçenekler); sunucu tarafında ayrıca "kullanıcıyı kapat"ın yanında **"kullanıcıyı sil"**. AskUserQuestion yanıtları (hepsi önerilen seçenek):
- **Silinen kullanıcının mesajları kalır;** adı "Silinmiş kullanıcı" görünür.
- **Giriş adı sabit, ayrı "görünen ad"** vardır.
- **Fotoğraf yükleme + harf avatarı** (yüklemezse bugünkü renkli harf avatarı).
- **Yönetici başkasının görünen ad, ünvan ve resmini de düzenleyebilir.**

## 2. Veri
`users` tablosuna üç sütun (göç `ALTER TABLE`, hepsi `NULL`lanabilir): `display_name`, `title`, `avatar_url`. Giriş adı (`username`, benzersiz) değişmez; sohbetlerde gösterilen ad `display_name || username`.
- Görünen ad 1–40, ünvan 0–40 kod noktası; baştaki/sondaki boşluk kırpılır, denetim ve biçim karakterleri atılır (grup adı temizleyicisiyle aynı kural). Boş görünen ad = giriş adına dön.
- Görünen ad benzersiz DEĞİL (kimse "Ali"yi önceden kapamasın); sahtecilik riskini azaltmak için profil kartında ve yönetici listesinde **giriş adı da** gösterilir (§6).

## 3. Resim
- İstemci seçilen resmi tuval (canvas) ile **256×256'ya kırpıp küçültür** ve JPEG (≈0,85) olarak yollar; sunucuda yeni bağımlılık yok.
- `POST /api/profile/avatar` (oturumlu, `multipart`, alan `file`): en çok **512 KB**, ilk baytlara bakılarak **yalnızca JPEG/PNG/WebP** kabul edilir (uzantı/MIME'a güvenilmez); `server-data/uploads/avatars/<32 hex>.<uzantı>` olarak saklanır, `avatar_url` = `/uploads/avatars/<dosya>`. Yeni resim ya da silme: **eski dosya diskten silinir.**
- `DELETE /api/profile/avatar` resmi kaldırır (harf avatarına döner).
- `/uploads` zaten herkese açık statik; avatar adresi de öyle (tahmin edilemez ad). Yükleme adresi biçimi denetimi (`isUploadUrl`, CLAUDE.md "üç yerde denetlenir") **avatar yolunu kapsamaz**; avatar için ayrı, kendi regex'i olur (`^/uploads/avatars/[0-9a-f]{32}\.(jpg|png|webp)$`) ve dosya mesajlarında `fileUrl` olarak kabul EDİLMEZ.

## 4. Uçlar ve olaylar
- Kullanıcı: `PATCH /api/profile` `{ displayName, title }`, avatar uçları (yukarıda). Yalnızca kendi profili.
- Yönetici: `PATCH /api/admin/users/:id/profile` `{ displayName, title }` ve `DELETE /api/admin/users/:id/avatar` (uygunsuz resmi kaldırmak için; yönetici başkası adına resim **yüklemez**). `requireAdmin`.
- `GET /api/users`, grup üye listeleri ve `/admin/users` yanıtlarına `displayName`, `title`, `avatarUrl` eklenir.
- Her değişiklikte sunucu `profile:updated` `{ id, displayName, title, avatarUrl }` olayını **tüm bağlı oturumlara** yayar; web kişi listesi, grup üyeleri ve açık sohbeti yerinde günceller. Yeniden bağlanmada kullanıcı listesi zaten yeniden çekilir (0.6.6).
- Kimlik koruması: her yeni `fetch`/ack `sameSession` korumalıdır (CLAUDE.md).

## 5. Kullanıcıyı sil (yönetici)
- Yeni eylem `delete` (`POST /api/admin/users/:id/delete`, mevcut `applyAction` yapısına eklenir). **Her durumdaki hesap silinebilir** (bekleyen, reddedilmiş, kapalı, onaylı) **ama:** kendi hesabını silemez; **son yönetici silinemez**; yönetici olan hesap önce yöneticilikten alınmadan silinemez.
- `messages.sender_id` yabancı anahtarı olduğundan satır **silinmez, "mezar taşı"na çevrilir** (mesajlar kalır): `status = 'deleted'`, `password_hash`/`pin_hash` boşaltılır, `display_name`/`title`/`avatar_url` temizlenir (resim dosyası silinir), `username` benzersizliği için `silinmis-<id>` yapılır (**eski giriş adı yeniden kullanılabilir**), oturumlar ve cihaz kayıtları silinir (`revokeUser`: bağlı soketler düşer), **tüm grup üyelikleri silinir** (grup bilgi satırı eklenmez; kullanıcının yazdığı eski grup mesajları kalır). Kullanıcının kurduğu gruplar silinmez (`created_by` mezar taşını gösterir; grup yönetimi yine yöneticidedir).
- Mezar taşı kişi listesine, yönetici Hesaplar listesine, aramaya, İlet listesine **girmez**; ona yeni mesaj gönderilemez (sunucu `recipient` durumunu zaten `active` ister; planda test edilir). Eski mesajlarında gönderen adı **"Silinmiş kullanıcı"**, harf avatarı "?" gri ton (`GET /api/users` yanıtında `deleted: true` taşıyan hafif bir `people` listesi ya da eşdeğeri; plan karar verir).
- Arayüz: Hesaplar satırında **Sil** (tehlike renginde, **Kapat**'tan ayrı); onay penceresi kullanıcının görünen adı **ve giriş adıyla** sorar, metin "Hesap, giriş ve profil silinir; mesajları kalır, 'Silinmiş kullanıcı' görünür. Geri alınamaz." **varsayılan Vazgeç** (mevcut Reddet/Kapat onay penceresiyle aynı bileşen).
- **Geri alınamaz.** Geri almak isteyen için "Kapat" kalır.

## 6. Arayüz
- **Kullanıcı:** kenar çubuğu başlığında kendi avatarı + adı; tıklayınca **Profilim** penceresi (`role="dialog"`, `useDialogFocus`): önizleme, **Resim seç / Resmi kaldır**, görünen ad, ünvan, Kaydet/Vazgeç; giriş adı salt okunur gösterilir ("Giriş adın: ali"). Hata satırı sessiz kalmaz.
- **Yönetici:** Hesaplar satırında **Profil** düğmesi → aynı pencere, başkası adına (resim yükleme yok, "Resmi kaldır" var); giriş adı her zaman görünür.
- **Her yerde** (kişi listesi, sohbet başlığı, grup gönderen adı, grup üyeleri, İlet, arama sonucu, bildirim başlığı) `display_name || username`; ünvan kişi satırında soluk ikinci satır ve sohbet başlığında; avatar resmi harf avatarının yerine geçer (`FileIcon`/`avatar.js` mantığı: resim yüklenemezse harfe döner).
- Renkler yalnızca `style.css` belirteçleri; 6 temada kontrast testleri geçmeli (yeni belirteç gerekmez, gerekirse tüm bloklara).

## 7. Testler (önce başarısız)
Sunucu: ad/ünvan temizleme ve sınırlar, yalnızca kendi profili, yönetici başkasını düzenler/sıradan kullanıcı düzenleyemez (403), avatar: boyut sınırı, sihirli bayt (sahte `.jpg` metin dosyası reddedilir), eski dosyanın silinmesi, yol atlatma yok; silme: kendini/son yöneticiyi/yönetici hesabı silememe, mezar taşı alanları, giriş adı yeniden alınabilir, oturum/cihaz/üyelik gitti, mesajlar durdu, silinene mesaj gönderilemiyor, gruplar/kişi listesi/arama/İlet'te görünmüyor, `profile:updated` yayını. Web: gösterim adı çözümü (`displayName || username`, silinmiş), avatar yedeği. Playwright ölçümü (başsız Chromium; gerçek Electron değil): iki tarayıcıyla canlı güncelleme, resim seçme-küçültme, silme akışı.

## 8. Riskler / sınırlar
- **Taklit:** görünen ad benzersiz olmadığı için biri başkasının adını yazabilir; azaltma: giriş adı profil kartında/yönetici listesinde görünür, yönetici adı/resmi düzeltebilir. Tam çözüm değildir.
- Küçültme istemcide yapıldığı için kötü niyetli istemci 512 KB'a kadar büyük ölçülü resim yükleyebilir (zararsız; dosya boyutu sınırlı).
- Kaldırılan/değiştirilen avatar `/uploads` altında bir süre önbellekte görünebilir (tarayıcı önbelleği).
- **Sürüm uyumu:** profil arayüzü sunucudan gelen web'in parçasıdır; **önce sunucu güncellenmeli.** Eski istemci yeni sunucuda `username` görür (zararsız).
- "Silinmiş kullanıcı" mezar taşları veritabanında kalır (kasıtlı).
- Yüklenen dosya temizliği (ayrı spec) avatar dosyalarını kapsamaz.

## 9. Sıra
Kullanıcı bunu test sırasında istedi; **öneri: Yanıtla/alıntıla'dan önce, sıradaki iş olarak yapılsın** (daha küçük ve yanıt bloğu gönderen adı/avatarını kullanacağı için profilden sonra gelmesi işi kolaylaştırır). Onay bekliyor.

## 10. Sunucu sözleşmesi (uygulandı; web bunu kullanır)
Tüm uçlar oturumlu (`Authorization: Bearer`). Hata gövdesi `{ error }`. **Gösterim adı = `displayName || username`** (web karar verir); `displayName`, `title`, `avatarUrl` boş olunca `null`.
- `PATCH /api/profile` `{ displayName?, title? }` (gelmeyen alan değişmez; `''`/yalnız görünmez karakter/`null` = alanı boşalt; metin dışı değer, 40 kod noktasından uzun = 400). Yanıt: `{ id, username, displayName, title, avatarUrl }`.
- `POST /api/profile/avatar` çok parçalı, alan **`file`**; en çok 512 KB (fazlası 413), yalnız JPEG/PNG/WebP sihirli bayt (aksi 400). Yanıt: yukarıdaki profil. Eski dosya silinir. `DELETE /api/profile/avatar` aynı yanıtı verir (resim yoksa da 200).
- Yönetici: `PATCH /api/admin/users/:id/profile` `{ displayName?, title? }` ve `DELETE /api/admin/users/:id/avatar`; yanıt aynı profil biçimi; sıradan kullanıcı 403, bilinmeyen ya da silinmiş hesap 404, geçersiz id 400. Yönetici başkası adına resim **yükleyemez**.
- Silme: `POST /api/admin/users/:id/delete` (mevcut eylem ucu; yanıt `{ ok: true }`). 400 nedenleri: kendini, son yöneticiyi, hâlâ yönetici olan hesabı (önce `demote`), zaten silinmiş hesabı silme. Silinmiş hesapta başka hiçbir eylem (approve, enable, ...) çalışmaz (400).
- `GET /api/users` ve grup üyeleri (`GET /api/groups`, `group:created`, `group:updated`): her kişi `{ id, username, displayName, title, avatarUrl }` (+ `/users`'ta `online`). `GET /api/admin/users` ek olarak `status, isAdmin, createdAt, online`; silinmişler listelenmez. Giriş yanıtları ve `GET /api/me` kendi `displayName, title, avatarUrl`'ını da taşır.
- **`GET /api/people`**: `active`, `disabled` ve `deleted` hesapların hafif listesi (bekleyen/reddedilen yok): `{ id, username, displayName, title, avatarUrl, deleted }`. Silinmişte `username/displayName/title/avatarUrl` **`null`**, `deleted: true` (mezar taşı adı `silinmis-<id>` dışarı verilmez); web "Silinmiş kullanıcı" yazar. Eski mesajlarda `sender_id` bu listeden çözülür.
- Olay **`profile:updated`** (tüm bağlı oturumlara): `{ id, displayName, title, avatarUrl }`. Silmede `{ id, displayName: null, title: null, avatarUrl: null, deleted: true }`. Henüz onaylanmamış hesabın profil değişikliği yayınlanmaz. Silme ayrıca kalan üyelere `group:updated` (güncel üye listesi) yollar.
- Avatar adresi `/uploads/avatars/<32hex>.(jpg|png|webp)`; yanıt başlığı `Content-Disposition: attachment` olsa da `<img>` bunu yok sayar. Avatar adresi `message:send`'de `fileUrl` olarak kabul edilmez (`isUploadUrl` alt klasör kabul etmez).
- Veri: `users.status` CHECK'i `'deleted'` içerecek biçimde göçle yeniden kuruldu (eski veritabanları açılışta otomatik; tablo yeniden kurulur, satır ve ilişkili tablolar korunur).
