# Gruptan üye çıkarma ve grup silme

Durum: KODLANDI (9 Aralık 2026, 0.9.1; "Gruptan ayrıl" 0.9.3'te eklendi ile `main`'e alındı; sunucu 379, web 306 test geçti; gerçek Windows/Mac ve gerçek arayüz DENENMEDİ; bağımsız inceleme yok). Kullanıcı isteği 9 Aralık (CLAUDE.md "Sıradaki işler" 7b); karar: **grup silinince mesajlar da silinir.**

## Kurallar
- Yetki: grubu kuran kişi ve sunucu yöneticisi (üye olmasa da). Yetki her çağrıda sunucuda denetlenir (`authorize`, `server/src/sockets/groups.js`).
- `group:removeMember {groupId, userId}`: üyeliği siler, grupta "X, Y'yi gruptan çıkardı" bilgi satırı (`kind='system'`) yazar. **Kurucu çıkarılamaz.** Çıkarılan kişi odadan düşer, `group:removed` alır, grubu listede, geçmişi ve okunmamışı artık görmez (üyelik sorguları zaten üyeliğe bakar). Kalanlara `group:updated` ve bilgi satırı gider. Aynı kişi sonradan yeniden eklenirse eski mesajları görmez (`joined_message_id` yeniden yazılır).
- `group:delete {groupId}`: grup, üyelikler, **grubun tüm mesajları** ve grubun temizlik önerileri (`cleanup_proposals`, onaylar CASCADE) tek işlemde silinir; üyelere `group:removed` gider.
- Üyenin kendi kendine çıkması (0.9.3, kullanıcı isteği 9 Aralık): `group:leave {groupId}`; yetki gerekmez, yalnızca üyelik. **Kurucu ayrılamaz** (grubu silebilir). Bilgi satırı "X gruptan ayrıldı" (`kind='system'`), ayrılan `group:removed` alır, kalanlara `group:updated` ve satır gider; yeniden eklenirse eski mesajları görmez. Web: Grup ayarları penceresinde kurucu olmayan her üyeye onaylı **Gruptan ayrıl**. Gerçek Windows/Mac'te DENENMEDİ; Chromium'da gerçek sunucuyla ayrılma akışı denendi.
- Grup mesajlarındaki dosyalar diskte kalır (başka mesajlara iletilmiş olabilir); mevcut "sahipsiz dosyaları sil" temizliği 7 günden eski olanları toplar.
- Web: Grup ayarları penceresinde yetkili için her üyenin yanında satır içi onaylı **Çıkar**, altta onaylı **Grubu sil** (onay metni: "Grup ve içindeki tüm mesajlar herkes için silinecek. Bu geri alınamaz."). `group:removed` olayı grubu listeden düşürür, açık sohbet o grupsa kapatır (`removeGroup`).

## Bilinen sınırlar
- Silinen grubun mesajı bildirim/okunmamış olarak zaten gelmişse, istemci sayacı bir sonraki yenilemede düzelir.
- Eski istemci + yeni sunucu: `group:removed` olayını tanımaz, grup listeden bir sonraki bağlanmada kalkar. Önce sunucu güncellenmeli.
