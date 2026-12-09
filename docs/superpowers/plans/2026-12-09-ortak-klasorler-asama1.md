# Ortak Klasörler, Aşama 1 (sunucu klasörleri) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Yöneticinin tanımladığı, dosyaları sunucuda duran ortak klasörler: kişi/herkes bazlı üç yetki seviyesi, göz atma, bırakma, indirme, silme, kayıt (log) ve yönetici ekranı.

**Architecture:** Yeni sunucu modülü `server/src/folders.js` (veri ve yetki mantığı, tek yer) ve `server/src/routes/folders.js` (kullanıcı ve yönetici uçları). Dosyalar diskte rastgele adla (`<dataDir>/shared/<folderId>/<32hex><.uzantı>`) durur, özgün ad veritabanındadır (yol atlatma yüzeyi yok). Web tarafında `FoldersPanel` (kullanıcı) ve `FolderAdminDialog` (yönetici); kimlik gereken indirme `fetch` + blob ile yapılır.

**Tech Stack:** Node.js, Express, multer, `node:sqlite`, `node:test`; React + zustand.

**Spec:** `docs/superpowers/specs/2026-12-09-ortak-klasorler-design.md` (aşama 1; PC klasörleri/ajan aşama 2'dir ve bu planda YOK).

## Global Constraints

- Türkçe arayüz metinleri, hata mesajları ve commit. Yeni test kütüphanesi eklenmez (`node:test`).
- Yetki yalnızca sunucuda belirlenir; yalnızca yönetici (`req.user.isAdmin`) yetki verir. Varsayılan "kimse": erişim kaydı olmayan kullanıcı klasörü **görmez** (listede çıkmaz, doğrudan adrese 404 döner). Yönetici her klasörde `full` sayılır.
- Seviyeler: `read` (görür, indirir), `write` (ayrıca bırakır, **yalnızca kendi bıraktığını** siler), `full` (herkesinkini siler, aynı adlı dosyanın üzerine yazar). Sıra `read < write < full`; bir kullanıcının etkin seviyesi kendi kaydı ile "herkes" kaydının büyüğüdür.
- Aynı özgün ad (büyük/küçük harf duyarsız) bir klasörde zaten varsa: `full` değilse yeni dosyanın adı `ad (2).uzantı`, `(3)`… olur; `full` ise mevcut dosyanın yerine geçer (üzerine yazma, kayıtta `uzerine-yazma`).
- Kayıt: her işlem (görme = dosya listesi açma, indirme, birakma, silme, uzerine-yazma) ve **reddedilen/başarısız denemeler** tabloya yazılır; kullanıcı arayüzünden silinemez/değiştirilemez (silme ucu yoktur). Yönetici tüm kayıtları, diğer kullanıcılar yalnızca kendi işlemlerini görür.
- Aşama 1'de klasörler **düz**dür (alt klasör yok). Klasör adı 1–60 kod noktası, denetim/biçim karakterleri yok, büyük/küçük harf duyarsız benzersiz. Yükleme sınırı `FOLDER_MAX_BYTES = 200 * 1024 * 1024`.
- Mesaj dosyaları (`/uploads`, `uploads.js`, temizlik) bu özellikten **ayrıdır**; onlara dokunulmaz.
- Web: renkler yalnızca token bloklarında (bileşen CSS'inde `var(--…)`); yeni asenkron yanıtlarda kimlik koruması (`sameSession` / `identityOf`); yeni belirteç eklenirse 11 tema bloğuna ve kontrast testlerine eklenir.
- Doğrulanmayanı doğrulanmış yazma; gerçek Windows/Mac'te denenmeyenler raporda "denenmedi" diye yazılır.

## Review Focus

1. Dosya adı `../x`, `..\\x`, çok uzun ad, denetim karakteri taşıyan yükleme: diske hiç yansımaz, indirme başlığı `contentDisposition` ile temizlenir (test: kötü adlı yükleme, indirmede başlık ve disk yolu).
2. Başka klasörün `fileId`'sini kendi klasör adresiyle çağırma (kimlik yoklama): 404, kayıtta `reddedildi`.
3. Yetkisiz kullanıcı: listede klasör yok, `GET /api/folders/:id/files` 404, kayıt düşer.
4. Yükleme yarıda kesilirse ya da reddedilirse diskte yarım dosya kalmaz; klasör silinince diskteki dosyalar da silinir.
5. Aynı adlı iki eşzamanlı yükleme ve büyük/küçük harf farkı (`Rapor.PDF` / `rapor.pdf`): ikisi de ayrı, çakışmasız adla kalır (`full` değilse).
6. Kapatılan/silinen hesap: oturumu zaten düşer; silinen kullanıcının erişim satırları temizlenir, bıraktığı dosyalar kalır ve sahibi "silinmiş kullanıcı" görünür.

---

### Task 1: Veri katmanı ve yetki mantığı (`folders.js`)

**Files:**
- Modify: `server/src/migrate.js` (tablolar), `server/src/db.js` yalnızca gerekiyorsa
- Create: `server/src/folders.js`
- Test: `server/test/folders.test.js`

**Interfaces:**
- Produces (`server/src/folders.js`):
  - `export const LEVELS = ['read','write','full']; export const FOLDER_MAX_BYTES; export const EVERYONE = 0;`
  - `export class FolderError extends Error { constructor(status, message) }`
  - `export function levelRank(level): number`
  - `export function effectiveLevel(userId, isAdmin, folderId): 'read'|'write'|'full'|null` (null = görmez)
  - `export function can(level, action, { ownerId, userId }): boolean` — action: `'list'|'download'|'upload'|'delete'|'overwrite'`
  - `export function folderDir(folderId): string` (`<dataDir>/shared/<folderId>`)
  - `export function createFolder(name): {id,name}`; `renameFolder(id, name)`; `deleteFolder(id)` (diskteki dosyaları ve satırları siler)
  - `export function setAccess(folderId, entries: {userId:number, level}[])` (hepsini değiştirir; `userId = EVERYONE` herkes; geçersiz kullanıcı/seviye `FolderError(400)`)
  - `export function listFoldersFor(userId, isAdmin): {id,name,level,fileCount}[]`
  - `export function adminFolders(): {id,name,fileCount,access:{userId,level}[]}[]`
  - `export function listFiles(folderId): {id,name,size,ownerId,ownerName,createdAt}[]` (silinmiş sahip: `ownerName` "Silinmiş kullanıcı")
  - `export function addFile(folderId, { originalName, storedPath, size, ownerId, level }): { file, overwritten: boolean }` (ad çakışma kuralı Global Constraints'teki gibi; `storedPath` zaten diskte)
  - `export function removeFile(folderId, fileId): {name,size}` (diskten de siler); `getFile(folderId, fileId): {id,name,size,ownerId,storedPath}|null`
  - `export function logAction({ userId, folderId, folderName, fileName, size, action, result, reason }): void`; `listLog({ userId?, limit }): entry[]` (en yeni önce; `limit` 1–500, varsayılan 100). Entry: `{id, at, userId, username, folderId, folderName, fileName, size, action, result, reason}`; `result` ∈ `basarili|reddedildi|basarisiz`.
- Tablolar (göçle, tekrar çalışınca zarar vermez): `shared_folders(id, name, created_at)` + benzersiz küçük harfli ad indeksi; `folder_access(folder_id REFERENCES shared_folders ON DELETE CASCADE, user_id INTEGER NOT NULL, level TEXT CHECK in LEVELS, PRIMARY KEY(folder_id, user_id))` (user_id 0 = herkes, yabancı anahtar YOK); `folder_files(id, folder_id REFERENCES shared_folders ON DELETE CASCADE, name, name_key (küçük harf), size, owner_id, stored_name, created_at)` + `(folder_id, name_key)` benzersiz indeks; `folder_log(id, at, user_id, username, folder_id, folder_name, file_name, size, action, result, reason)` (`username` o anki kullanıcı adının kopyası).

- [ ] **Step 1: Write the failing tests** in `server/test/folders.test.js` (geçici veri klasörü/`:memory:` kurulumu `server/test/status.test.js` başındaki desenle): `levelRank` sırası; `effectiveLevel` (erişim yok → null; herkes `read` + kişi `write` → `write`; admin → `full`); `can` matrisi (read: list/download evet, upload/delete hayır; write: upload evet, delete yalnızca `ownerId === userId`, overwrite hayır; full: hepsi evet); `createFolder` ad doğrulama (boş, 61 kod noktası, denetim karakteri → `FolderError(400)`, `Rapor` varken `rapor` → 409); `setAccess` geçersiz seviye/olmayan kullanıcı → 400 ve eski erişim bozulmaz; `addFile` çakışma: `full` değil → `rapor (2).pdf`, ardından `(3)`, `Rapor.PDF` ile `rapor.pdf` çakışır; `full` → `overwritten: true` ve eski diskteki dosya silinir; `deleteFolder` diskteki dosyaları siler; `listFoldersFor` yetkisiz klasörü göstermez; `logAction`/`listLog` (kullanıcı filtresi, sıra, limit sınırı); göç tekrar çalışınca hata vermez.
- [ ] **Step 2: Run** `npm test -w server -- test/folders.test.js` → FAIL (modül yok).
- [ ] **Step 3: Implement** `migrate.js` tabloları ve `folders.js` imzalarıyla. Diskte dosya adı `crypto.randomBytes(16).toString('hex')` + `/^\.[A-Za-z0-9]{1,10}$/` uzantısı (küçük harf), `uploadFilePath` benzeri yol çözümü `path.join(folderDir(id), stored_name)`; yol bileşenlerini veritabanından gelen `stored_name` regex'iyle (`^[0-9a-f]{32}(\.[a-z0-9]{1,10})?$`) doğrula.
- [ ] **Step 4: Run** `npm test -w server` → hepsi PASS (başlangıç 346 + yeniler, hiçbiri başarısız değil).
- [ ] **Step 5: Commit** `git add server && git commit -m "Ortak klasörler: veri katmanı ve yetki mantığı"`.

### Task 2: Uçlar (kullanıcı ve yönetici) ve kayıt

**Files:**
- Create: `server/src/routes/folders.js`
- Modify: `server/src/index.js` (`app.use('/api', createFoldersRouter(io))`), gerekirse `server/src/admin.js`/`profile.js` kullanıcı silmede `folder_access` temizliği
- Test: `server/test/folders-routes.test.js`

**Interfaces:**
- Consumes: Task 1'deki tüm `folders.js` işlevleri; `requireAuth` (`routes/auth.js`), `contentDisposition` (`content-disposition.js`; imzasını oku ve indirme adı için kullan).
- Produces (JSON; hata `{ error }` + durum kodu; geçersiz/görünmeyen klasör **404**, yetki yetersiz **403**):
  - `GET /api/folders` → `[{id,name,level,fileCount}]`
  - `GET /api/folders/:id/files` → `{ folder:{id,name,level}, files:[{id,name,size,ownerId,ownerName,createdAt}] }` (kayıt: `listeleme`)
  - `POST /api/folders/:id/files` (multipart alan `file`; multer disk depolama doğrudan `folderDir(id)`; limit `FOLDER_MAX_BYTES`) → `{ file:{…}, overwritten:boolean }`; 413 `Dosya çok büyük (en çok 200 MB)`
  - `GET /api/folders/:id/files/:fileId/download` → dosya akışı (`Content-Disposition` temizlenmiş özgün ad, `X-Content-Type-Options: nosniff`)
  - `DELETE /api/folders/:id/files/:fileId` → `{ ok:true }`
  - `GET /api/folders/log?limit=` → kendi işlemlerim
  - Yönetici (`/api/admin/folders…`, yalnızca `isAdmin`): `GET /api/admin/folders` → `adminFolders()`; `POST /api/admin/folders {name}` → `{id,name}`; `PATCH /api/admin/folders/:id {name}`; `DELETE /api/admin/folders/:id`; `PUT /api/admin/folders/:id/access {entries:[{userId,level}]}` (`userId` 0 = herkes) → `adminFolders()` satırı; `GET /api/admin/folders/log?limit=` → tüm kayıtlar.
- Sıra uyarısı: `/api/folders/log` yolu `/api/folders/:id/...` ile çakışmasın (log önce tanımlanır).

- [ ] **Step 1: Write the failing tests** (`server/test/folders-routes.test.js`, gerçek Express + `fetch`, `status.test.js` deseni): oturumsuz 401; yönetici dışı yönetici ucu 403; klasör oluştur → yetkisiz kullanıcı listede görmez, `GET /files` 404 ve kayıtta `reddedildi`; `read` kullanıcı listeler/indirir (içerik byte byte aynı), yükleyemez 403, silemez 403; `write` yükler, kendi dosyasını siler, başkasınınkini silemez (403); `full` başkasınınkini siler ve aynı adlıyı üzerine yazar; çakışmada otomatik `(2)`; kötü adlı yükleme (`../../x.txt`, denetim karakteri) diskte yalnızca `shared/<id>/<hex>` altında ve indirmede başlık temiz; başka klasörün `fileId`'si → 404 + kayıt; 201 MB dosya → 413 ve diskte kalıntı yok (limit testte küçük bir test sabitiyle düşürülebilir: `FOLDER_MAX_BYTES` değerini ortam değişkeniyle ya da dışa açık ayarla); yarıda kesilen yükleme dosya bırakmaz; klasör silinince diskteki dizin gider; her işlem tablosunda doğru `action`/`result`; kullanıcı `GET /log` yalnızca kendini görür, yönetici hepsini; silinen kullanıcının erişim satırları temizlenir ve onun dosyaları kalır (`ownerName` "Silinmiş kullanıcı").
- [ ] **Step 2: Run** `npm test -w server -- test/folders-routes.test.js` → FAIL.
- [ ] **Step 3: Implement** `routes/folders.js`; multer `diskStorage` hedefini `folderDir(id)` yapmadan önce klasör ve yetkiyi (`can(level,'upload',…)`) **yükleme gövdesi okunmadan** denetle (yetkisiz istek diske hiçbir şey yazmasın); hata/iptalde yazılan dosyayı sil. Yönetici uçları tek `requireAdmin` ara katmanıyla (`routes/admin.js` içindeki işlevin aynısı; paylaşımlı hale getirmek yerine küçük kopya kabul).
- [ ] **Step 4: Run** `npm test -w server` → hepsi PASS.
- [ ] **Step 5: Commit** `git add server && git commit -m "Ortak klasörler: uçlar, yönetici uçları ve kayıt"`.

### Task 3: Web kullanıcı arayüzü (klasör gezgini)

**Files:**
- Create: `web/src/lib/folders.js` (saf mantık), `web/src/components/FoldersPanel.jsx`, `web/test/folders.test.js`
- Modify: `web/src/lib/api.js`, `web/src/pages/ChatApp.jsx` (kenar çubuğu başlığına "Klasörler" düğmesi; `showFolders` görünümü `showAdmin` gibi sohbetin yerine geçer), `web/src/style.css`

**Interfaces:**
- Consumes: Task 2 uçları (şekiller yukarıda).
- Produces: `web/src/lib/folders.js`: `LEVEL_LABELS = { read:'Okuma', write:'Okuma ve yazma', full:'Tam yetki' }`, `canUpload(level)`, `canDeleteFile(level, file, myId)`, `describeLog(entry)` (Türkçe tek satır), `formatFolderSize` (varsa `files.js`'teki `formatSize`'ı kullan). `api.js`: `listFolders()`, `folderFiles(id)`, `deleteFolderFile(id, fileId)`, `folderLog()`, `downloadFolderFile(id, file)` (`fetch` + Bearer → blob → `a[download]` ile özgün ad; 401'de `api.js`'teki mevcut çıkış davranışı), `uploadFolderFile(id, file, { onProgress })` (mevcut `uploadFile` yükleyicisi ve `serverUrl`/`token`).

- [ ] **Step 1: Write the failing tests** (`web/test/folders.test.js`): `canUpload` (read hayır, write/full evet), `canDeleteFile` (read hayır; write yalnızca `ownerId === myId`; full evet; null seviye hayır), `describeLog` her `action`/`result` için beklenen Türkçe cümle (örn. `Ali, "Taramalar" klasörüne rapor.pdf dosyasını bıraktı`; reddedilende `reddedildi: <neden>`), `LEVEL_LABELS` anahtarları; `ChatApp.jsx` kaynağında Klasörler görünümünün `showAdmin` ile aynı anda açılmadığı (kaynak okuyan test, `chat-window-keys.test.js` deseni).
- [ ] **Step 2: Run** `npm test -w web -- test/folders.test.js` → FAIL.
- [ ] **Step 3: Implement** `folders.js`, `api.js` yöntemleri, `FoldersPanel.jsx`: sol/üstte klasör listesi (seviye etiketiyle), seçilince dosya tablosu (ad, boyut, bırakan, tarih; indir ve yetkiye göre sil düğmesi onay penceresiyle `ConfirmDialog`), yükleme alanı (yalnızca `canUpload`), "Kayıtlarım" sekmesi (`describeLog`; kullanıcıya "yönetici tüm kayıtları görebilir" notu), boş/hata/yükleniyor durumları, çoklu dosya sıralı yükleme için mevcut `upload-queue.js`'i **kullanma** (YAGNI: tek tek seçim, `multiple` ile sıralı döngü yeterli); her `fetch` sonrası `sameSession` koruması.
- [ ] **Step 4: Run** `npm test -w web` ve `npm run build` → PASS.
- [ ] **Step 5: Commit** `git add web && git commit -m "Ortak klasörler: web klasör gezgini"`.

### Task 4: Web yönetici ekranı

**Files:**
- Create: `web/src/components/FolderAdminDialog.jsx`
- Modify: `web/src/lib/api.js` (yönetici yöntemleri), `web/src/components/AdminPanel.jsx` veya `ChatApp.jsx` (yöneticiye "Klasör yönetimi" girişi), `web/src/lib/folders.js` (eklemeler), `web/test/folders.test.js`

**Interfaces:**
- Consumes: Task 2 yönetici uçları; `api.adminListUsers()` (kişi seçimi için).
- Produces: `api.adminFolders()`, `adminCreateFolder(name)`, `adminRenameFolder(id,name)`, `adminDeleteFolder(id)`, `adminSetFolderAccess(id, entries)`, `adminFolderLog()`; `folders.js`: `accessRows(folderAccess, users)` (kişi + "Herkes" satırları, seviye `null` = erişim yok) ve `entriesFromRows(rows)` (yalnızca seviyesi olanlar → `[{userId, level}]`).

- [ ] **Step 1: Write the failing tests:** `accessRows` ("Herkes" ilk satır, kullanıcı adı sırası, seviyesiz kullanıcı `null`), `entriesFromRows` (seviyesizler çıkar, `Herkes` `userId: 0`), gidiş-dönüş eşitliği.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** yönetici penceresi: klasör listesi + oluştur/yeniden adlandır/sil (silme `ConfirmDialog`, "dosyalar da silinir" uyarısı), seçilen klasör için erişim tablosu (satır başına açılır liste: Erişim yok / Okuma / Okuma ve yazma / Tam yetki; "Herkes" satırı), Kaydet, ve tüm kayıtlar sekmesi (`describeLog`). Yönetici olmayanlara hiç gösterilmez.
- [ ] **Step 4: Run** `npm test -w web` ve `npm run build` → PASS; mümkünse gerçek Chromium'da sahte yanıtlarla (koyu ve açık tema) ekran görüntüsü kontrolü.
- [ ] **Step 5: Commit** `git add web && git commit -m "Ortak klasörler: yönetici ekranı"`.

### Task 5: Belgeler ve bütünleşik doğrulama

**Files:** Modify `README.md`, `CLAUDE.md`, `docs/superpowers/specs/2026-12-09-ortak-klasorler-design.md` (Durum), `docs/superpowers/specs/2026-11-13-…` değişmez.

- [ ] **Step 1:** Üç test takımını ve `npm run build`'i çalıştır; sayıları not et.
- [ ] **Step 2:** Gerçek sunucu + gerçek `curl`/Chromium ile uçtan uca: yönetici klasör açar, kullanıcıya `write` verir, dosya bırakılır/indirilir, `read` kullanıcı silemez, kayıt görünür (Linux, gerçek Windows/Mac DEĞİL).
- [ ] **Step 3:** CLAUDE.md "Güncel durum"a aşama 1'i ve bilinen sınırları ("düz klasör", 200 MB, PC klasörü yok, yedek `server-data` + `shared/`) yaz; spec Durum satırını güncelle. README sürüm satırı yalnızca sürüm turunda eklenir (bu planda yok).
- [ ] **Step 4: Commit** `git add -A && git commit -m "Ortak klasörler aşama 1: belgeler"`.
