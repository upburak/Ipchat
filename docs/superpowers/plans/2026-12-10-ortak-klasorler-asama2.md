# Ortak klasörler, aşama 2 (PC klasörü) uygulama planı

Tasarım: `docs/superpowers/specs/2026-12-09-ortak-klasorler-design.md` §12. Kapsam: okuma, bırakma, silme; yetkiyi yalnızca sunucudaki yönetici verir. Her adım önce başarısız test.

## Protokol (karar)
- Ajan, ana süreçten sunucuya ayrı Socket.IO bağlantısı açar: `auth: { token, agent: true }`. Sohbet/varlık olayları kaydedilmez, kullanıcı "çevrimiçi" sayılmaz.
- Ajan → sunucu: `agent:hello { folders: [{ key, name }] }` (bağlanınca, ack), `agent:share { key, name }`, `agent:unshare { key }`.
- Sunucu → ajan (`emitWithAck`, 10 sn zaman aşımı): `host:list { key }`, `host:read { key, name, offset, length }` (en çok 512 KB), `host:write { key, tmpId, offset, data }`, `host:commit { key, tmpId, name, overwrite }`, `host:abort { tmpId }`, `host:delete { key, name }`.
- `shared_folders.host_user_id` (NULL = sunucu klasörü), `host_key` (ajanın ürettiği 32 hex). `folder_files` PC klasöründe listeleme önbelleğidir: her listelemede ajan yanıtıyla eşitlenir; `stored_name=''`, bırakanı bilinmeyen dosyada `owner_id=0`.
- Sunucu yetkiyi mevcut `effectiveLevel`/`can` ile denetler; ajan yetki kararı vermez. Hiçbir PC dosyası sunucuda kalmaz (yükleme geçici dosyadan akıtılır ve silinir).

## Adımlar
1. **Sunucu M1:** göç (`host_user_id`, `host_key`), `server/src/host-registry.js` (ajan kaydı, çevrimiçi durumu, `hostRequest`), `folders.js` PC dalı (eşitleme, listeleme), rotalarda dal: liste, indirme (parça parça akıtma, kesilince dur), bırakma, silme; çevrimdışı → 503 "PC şu an çevrimdışı" + kayıt. Test: sahte ajanla (`folders-host.test.js`).
2. **Sunucu M2:** `sockets/agent.js` (`agent:*` olayları, bağlantı/kopma), `agent:share` ile klasör oluşturma (ad çakışmasında "ad (PC adı)"), `index.js` bağlantısı.
3. **Masaüstü M3:** `desktop/src/host-fs.js` (saf: yol normalleştirme, `lstat`/`realpath`, sembolik bağ reddi, liste/okuma/yazma/silme/geçici ad), testli.
4. **Masaüstü M4:** `folder-agent.js` + `main.js` bağlantısı (belirteç IPC'si), tepsi "Klasör paylaş…", ayar `config.json` `sharedFolders`.
5. **Web M5:** klasör listesinde "PC: ad" etiketi ve çevrimdışı durumu, yönetici ekranında sunan kişi.
6. Belgeler, Yardım menüsü sorusu, bağımsız inceleme (güvenlik açısından zorunlu), sürüm turu.
