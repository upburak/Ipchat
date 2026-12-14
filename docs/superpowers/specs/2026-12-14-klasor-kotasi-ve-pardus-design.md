# Klasör kotası ve Pardus (Linux) sürümü: tasarım

**Durum:** onaylandı ve uygulandı, 0.9.13 (14 Aralık 2026). Kaynak: kullanıcı isteği. Bağımsız güvenlik incelemesi ayrı iştir (rapor çıkınca bulgular bu belgeden bağımsız, testle düzeltilir).

## 1. Klasör kotası

**Karar (kullanıcı):** kotayı yalnızca sunucudaki **yönetici** belirler; başlangıç değeri **1 GB**.

- `shared_folders.quota_bytes INTEGER NOT NULL DEFAULT 1073741824` (göç `ALTER TABLE`, mevcut klasörler de 1 GB alır).
- Kota **klasör başına** ve hem sunucu hem PC klasörlerine uygulanır (ikisi de diskte yer tutar; tek kural). Kullanılan = `folder_files` içindeki `size` toplamı (alt klasörler dahil). PC klasöründe bu toplam, listeleme önbelleğinden (`syncHostFiles`) gelir; yani PC'ye yerelde eklenen dosyalar bir sonraki listelemeden sonra sayılır.
- Denetim yükleme **gövde okunmadan** yapılır (`Content-Length` ile): `kullanılan + gelen > kota` ise `413 "Klasör dolu (kota: X GB)"`, diske hiçbir şey yazılmaz, kayda `basarisiz / Klasör dolu` yazılır. `Content-Length` yoksa yazım bittikten sonra aynı denetim yapılır ve geçici dosya silinir.
- Yönetici arayüzü (`FolderAdminDialog`): "Kota (GB)" alanı (ondalık olabilir, 0,1–1000), `PATCH /api/admin/folders/:id` `{ quotaGb }` kabul eder; geçersiz değer reddedilir. Klasör listesinde ve panelde "X / Y GB" gösterilir.
- 200 MB dosya başı sınırı aynen kalır. Kota yükseltilince hemen geçerlidir; düşürülürse mevcut dosyalar silinmez, yalnızca yeni yükleme reddedilir.
- Kapsam dışı: PC'nin gerçek boş disk alanı ölçülmez (kota bunun yerine geçer; PC'de başka şeyler diski doldurursa yazma hatası 502 olarak zaten dönüyor).

**Test (önce başarısız):** kota dolunca 413; kota içinde başarılı; kota yükseltince başarılı; yönetici olmayan değiştiremez; geçersiz değer 400; PC klasöründe de aynı; yarım dosya kalmaz.

## 2. Pardus sürümü

**Karar (kullanıcı):** Pardus 25, hem XFCE hem GNOME. Pardus Debian tabanlıdır; paket **`.deb`** (`electron-builder` `linux` hedefi `deb`, x64). Çift tıklayıp Yazılım Merkezi/`apt` ile kurulur, `apt remove ipchat` ile kaldırılır.

- `desktop/package.json`: `build.linux` (`target: deb`, `category: Network;InstantMessaging`, `icon`, bağımlılıklar varsayılan); script `dist:linux` = `node scripts/prepare-bundle.js && electron-builder --linux`.
- CI: yeni `linux` işi (ubuntu-latest, aynı adımlar), `publish` işi `needs: [windows, mac, linux]`, Release notuna Pardus satırı. İş akışı adı "Windows, Mac ve Pardus" olur.
- **Linux'a özel davranış (kod):**
  - *Tepsi:* XFCE'de tepsi vardır; GNOME'da varsayılan olarak yoktur. Pencere kapatılınca, tepsi garanti değilse (`XDG_CURRENT_DESKTOP` XFCE değilse) uygulama **tepsiye gizlenmek yerine simge durumuna küçülür**; böylece pencere kaybolup erişilmez olmaz. Gerçek çıkış için yedek yol: Ctrl+Q.
  - *Otomatik başlatma:* Linux'ta `setLoginItemSettings` çalışmaz; tepsi kutusu Linux'ta gösterilmez (varsayılan zaten kapalı).
  - *Kaldırma:* "Ipchat'i tamamen kaldır…" Linux'ta gösterilmez; kaldırma `apt remove ipchat` ile yapılır, veri (`~/.config/ipchat-desktop`) kalır, README'de silme komutu yazılır.
  - *Güvenlik duvarı:* kod değişmez (`restricted: false`); `.deb` `postinst` betiği **yalnızca `ufw` kuruluysa ve etkinse** TCP 3000 ve UDP 41234 kurallarını ekler, `postrm` kaldırır; aksi hâlde dokunmaz.
  - `removalRule('linux')` metni, `uninstall.js`/`cleanup.js` Linux dalı (hiçbir şey silmez, null döner).
- **Doğrulanabilenler (burada):** paket derlenir, `dpkg-deb -I/-c` ile içerik ve `postinst` denetlenir, saf mantık testleri. **Doğrulanamayanlar:** gerçek Pardus 25'te kurulum, XFCE/GNOME tepsi davranışı, `ufw` adımı, sunucu modu, UDP keşif, bildirim. Bunları kullanıcı dener.
- Kullanıcıya görünen değişiklik olduğu için bittikten sonra Yardım menüsünün güncellenip güncellenmeyeceği sorulur.

## 3. Sıra ve doğrulama

1. Güvenlik incelemesi (salt okunur, çalışıyor) → bulgular testle düzeltilir.
2. Kota (TDD) → bağımsız inceleme.
3. Pardus paketi (CI'da derleme) → `.deb` içeriği denetimi.
Her adım sonunda `npm test -w server/web/desktop` ve `npm run build`; `main`'e ve Release'e yalnızca kullanıcı isteğiyle.
