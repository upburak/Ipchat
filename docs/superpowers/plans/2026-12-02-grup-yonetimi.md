# Grup Yönetimi Planı

Spec: `docs/superpowers/specs/2026-12-02-grup-yonetimi-design.md` (onaylı, kelimesi kelimesine). Yeni bağımlılık yok; testler `node:test`; renkler yalnızca belirteçler.

### Task 1: Sunucu
`migrate.js`/`db.js`: `group_members.joined_message_id`, `messages.kind`; `server/src/sockets/groups.js`: `group:rename`, `group:addMembers` (yetki, doğrulama, bozuk tip sertleştirme, bilgi satırı mesajı, canlı yayın, yeni üyenin sokete katılması); geçmiş listesi, okunmamış sayımı ve canlı akışta `joined_message_id` sınırı ve `kind='system'` satırlarının sayıma/bildirime girmemesi; testler önce (RED): yetki (oluşturan, yönetici, sıradan üye, üye olmayan), ad doğrulama, üye ekleme (yeni, zaten üye, onaysız, devasa liste, bozuk tip), eski mesajların yeni üyeden gizlenmesi (liste, sayım, canlı), bilgi satırının sayıma girmemesi, göçün eski veritabanında çalışması, sunucunun çökmemesi.

### Task 2: Web arayüzü
Grup başlığında "Grup ayarları" düğmesi ve `GroupSettingsDialog.jsx` (ad değiştirme, üye listesi, üye ekleme), `store`/`ChatApp` içinde `group:updated` ve yeni gruba katılma olayları, bilgi satırı çizimi, pure yardımcılar testli (yetki gösterimi, aday listesi/arama), her iki temada Playwright ölçümü.

### Task 3: Belgeler ve sürüm 0.6.6
