// Eski dosyaların onaylı temizliği (tasarım 2026-12-03-dosya-temizligi-design.md).
// SİLME GERİ ALINAMAZ. Değişmezler:
//  - Dosya yalnızca bağlı TÜM mesajları 90 günden eskiyse ve bu mesajların HEPSİ tam onaylı tekliflerde
//    yer alıyorsa (yani dosyanın geçtiği her konuşma onayladıysa) silinir.
//  - Teklif kapsamı (message_ids_json) oluşturulduktan sonra değişmez.
//  - Önce messages.file_cleaned_at yazılır, sonra dosya silinir; silme başarısızsa sonraki turda yeniden denenir.
//  - Disk işlemi yalnızca uploads.js removeUploadFile üzerinden yapılır (biçim + düz dosya + uploads dışına çıkamama).
//  - Dosya adresi büyük/küçük harfe DUYARSIZ tek dosyadır (NTFS/APFS'de `.png` ile `.PNG` aynı dosyadır): gruplama,
//    uygunluk, işaretleme ve silme kararlarının hepsi urlKey / lower(file_url) ile yapılır; sunucu gerçek disk
//    davranışına bakmadan en güvenli (birleştiren) yorumu kullanır. Silme kararının TEK kapısı removeCleanedFile'dır.
//  - Yetki her çağrıda veritabanından okunur; istemcinin söylediğine güvenilmez.
import fs from 'node:fs';
import path from 'node:path';
import { db } from './db.js';
import { uploadsDir, isUploadUrl, uploadFileSize, removeUploadFile } from './uploads.js';

export const MAX_AGE_DAYS = 90;
export const ORPHAN_AGE_DAYS = 7;
export const CYCLE_MS = 24 * 3600 * 1000;
const DAY_MS = 86400000;

// SQLite datetime('now') biçimi (UTC): 'YYYY-MM-DD HH:MM:SS'. Karşılaştırmalar bu metin sırasıyla yapılır.
export function sqlTime(ms) {
  return new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
}
const cutoffFor = (nowMs, days = MAX_AGE_DAYS) => sqlTime(nowMs - days * DAY_MS);

// Saat: işlemler `now` (ms) alır; verilmezse bu saat kullanılır. Testler setClock ile ileri alır.
let clock = () => Date.now();
export function setClock(fn) {
  clock = typeof fn === 'function' ? fn : () => Date.now();
}
const nowOf = (opts) => (Number.isFinite(opts?.now) ? opts.now : clock());

// Dosya adresinin kanonik anahtarı (SQL'deki lower(file_url) ile aynı). Başka hiçbir yerde adres karşılaştırılmaz.
export const urlKey = (url) => String(url).toLowerCase();

export function convKeyOf(m) {
  if (m.recipient_type === 'group') return `group:${m.recipient_id}`;
  const [lo, hi] = [m.sender_id, m.recipient_id].sort((x, y) => x - y);
  return `user:${lo}:${hi}`;
}

// ---- onaylayacaklar ----
// Birebir: iki kişi. Grup: teklifteki dosya mesajlarından en az birini görebilen (en büyük mesaj numarası >
// joined_message_id) üyeler. Yalnızca SİLİNMİŞ hesaplar sayılmaz; geçici KAPATILAN ('disabled') hesap küme içinde
// kalır (kapatma geri alınabilir, silme alınamaz: hesap açılıp onaylayana ya da silinene kadar dosya bekler).
export function requiredApprovers(convKey, messageIds) {
  const parts = String(convKey).split(':');
  if (parts[0] === 'user' && parts.length === 3) {
    const pair = [...new Set([Number(parts[1]), Number(parts[2])])];
    return pair.filter((id) => Number.isInteger(id) && db.prepare("SELECT 1 FROM users WHERE id = ? AND status IN ('active', 'disabled')").get(id));
  }
  if (parts[0] === 'group' && parts.length === 2) {
    const maxId = Math.max(0, ...messageIds.filter(Number.isInteger));
    return db
      .prepare(
        `SELECT gm.user_id AS id FROM group_members gm JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = ? AND u.status IN ('active', 'disabled') AND ? > gm.joined_message_id ORDER BY gm.user_id`
      )
      .all(Number(parts[1]), maxId)
      .map((r) => r.id);
  }
  return [];
}

function evaluate(p) {
  const messageIds = JSON.parse(p.message_ids_json);
  const required = requiredApprovers(p.conv_key, messageIds);
  const approvedAll = new Set(db.prepare('SELECT user_id FROM cleanup_approvals WHERE proposal_id = ?').all(p.id).map((r) => r.user_id));
  const approved = required.filter((id) => approvedAll.has(id));
  // Onaylayacak kimse yoksa "herkes onayladı" sayılmaz (boş küme sessizce silmeye yol açmasın).
  return { messageIds, required, approved, complete: required.length > 0 && approved.length === required.length };
}

// ---- teklif oluşturma ----
function proposedMessageIds() {
  const set = new Set();
  for (const r of db.prepare("SELECT message_ids_json FROM cleanup_proposals WHERE status IN ('open', 'approved')").all()) {
    for (const id of JSON.parse(r.message_ids_json)) set.add(id);
  }
  return set;
}

// Uygun dosya (kanonik adres): aynı dosyaya bağlı TÜM mesajlar (harf varyantları dahil) 90 günden eski ve hiçbiri
// temizlenmemiş. Tek sorgu: dizin üzerinden gruplanır, uygun dosyaların mesajları birleştirilerek tek geçişte okunur.
function eligibleMessages(nowMs) {
  return db
    .prepare(
      `WITH elig AS (
         SELECT lower(file_url) AS k FROM messages WHERE file_url IS NOT NULL GROUP BY lower(file_url)
         HAVING MAX(created_at) < ? AND SUM(CASE WHEN file_cleaned_at IS NOT NULL THEN 1 ELSE 0 END) = 0
       )
       SELECT m.* FROM messages m JOIN elig ON lower(m.file_url) = elig.k WHERE m.kind = 'message' ORDER BY m.id`
    )
    .all(cutoffFor(nowMs))
    .filter((m) => isUploadUrl(urlKey(m.file_url)));
}

// Yeni teklifler açar; açılan teklif numaralarını döner. Aynı konuşmada açık teklif varken yenisi açılmaz.
export function createProposals(nowMs = clock()) {
  const taken = proposedMessageIds();
  const openConvs = new Set(db.prepare("SELECT conv_key FROM cleanup_proposals WHERE status = 'open'").all().map((r) => r.conv_key));
  const byConv = new Map();
  for (const m of eligibleMessages(nowMs)) {
    if (taken.has(m.id)) continue;
    const key = convKeyOf(m);
    if (openConvs.has(key)) continue;
    if (!byConv.has(key)) byConv.set(key, []);
    byConv.get(key).push(m);
  }
  const created = [];
  for (const [convKey, msgs] of byConv) {
    const messageIds = msgs.map((m) => m.id).sort((x, y) => x - y);
    if (requiredApprovers(convKey, messageIds).length === 0) continue;
    const { count, bytes, oldest } = statsOf(msgs);
    const info = db
      .prepare(
        `INSERT INTO cleanup_proposals (conv_key, created_at, status, message_ids_json, file_count, total_bytes, oldest_at)
         VALUES (?, ?, 'open', ?, ?, ?, ?)`
      )
      .run(convKey, sqlTime(nowMs), JSON.stringify(messageIds), count, bytes, oldest);
    created.push(Number(info.lastInsertRowid));
  }
  return created;
}

// Mesaj kümesinin özeti: kanonik adrese göre benzersiz dosya sayısı, boyut (kayıtlı ya da diskten), en eski tarih.
function statsOf(msgs) {
  const sizeByKey = new Map();
  for (const m of msgs) {
    const size = Number.isInteger(m.file_size) ? m.file_size : (uploadFileSize(m.file_url) ?? 0);
    const k = urlKey(m.file_url);
    sizeByKey.set(k, Math.max(sizeByKey.get(k) ?? 0, size));
  }
  const bytes = [...sizeByKey.values()].reduce((a, b) => a + b, 0);
  const oldest = msgs.length ? msgs.map((m) => m.created_at).sort()[0] : '';
  return { count: sizeByKey.size, bytes, oldest };
}

// ---- görünümler ----
function peerOf(convKey, viewerId) {
  const parts = convKey.split(':');
  if (parts[0] === 'group') return { peerType: 'group', peerId: Number(parts[1]) };
  const [a, b] = [Number(parts[1]), Number(parts[2])];
  return { peerType: 'user', peerId: a === viewerId ? b : a };
}

// Dosya sayısı, boyut ve en eski tarih İZLEYİCİNİN görebildiği mesajlardan hesaplanır (grupta sonradan eklenen
// üye, kendinden önceki dosyaların sayısını/boyutunu/tarihini öğrenmez ve onayı yalnızca gördüğü dosyalar içindir).
// Herkes her mesajı görüyorsa teklifin kayıtlı özeti aynen kullanılır.
function statsFor(p, ev, viewerId) {
  const stored = { fileCount: p.file_count, totalBytes: p.total_bytes, oldestAt: p.oldest_at };
  const parts = p.conv_key.split(':');
  if (parts[0] !== 'group') return stored;
  const joined = db.prepare('SELECT joined_message_id AS j FROM group_members WHERE group_id = ? AND user_id = ?').get(Number(parts[1]), viewerId)?.j ?? 0;
  if (ev.messageIds.every((id) => id > joined)) return stored;
  const msgs = db
    .prepare('SELECT file_url, file_size, created_at FROM messages WHERE id IN (SELECT value FROM json_each(?)) AND id > ? AND file_url IS NOT NULL')
    .all(p.message_ids_json, joined);
  const { count, bytes, oldest } = statsOf(msgs);
  return { fileCount: count, totalBytes: bytes, oldestAt: oldest };
}

// İzleyiciye gösterilen teklif: kimin onayladığı/beklediği AÇIKLANMAZ (yalnızca k/n ve "ben onayladım mı").
function viewFor(p, ev, viewerId) {
  return {
    id: p.id,
    convKey: p.conv_key,
    ...peerOf(p.conv_key, viewerId),
    status: p.status,
    ...statsFor(p, ev, viewerId),
    createdAt: p.created_at,
    approvedCount: ev.approved.length,
    requiredCount: ev.required.length,
    approvedByMe: ev.approved.includes(viewerId),
  };
}

function activeUser(userId) {
  return Number.isInteger(userId) ? db.prepare("SELECT id FROM users WHERE id = ? AND status = 'active'").get(userId) : null;
}

export function listForUser(userId, _nowMs) {
  if (!activeUser(userId)) return [];
  const out = [];
  for (const p of db.prepare("SELECT * FROM cleanup_proposals WHERE status = 'open' ORDER BY id").all()) {
    const ev = evaluate(p);
    if (ev.required.includes(userId)) out.push(viewFor(p, ev, userId));
  }
  return out;
}

// ---- olay yayını (io yoksa sessizce atlanır) ----
function emitProposal(io, proposalId) {
  if (!io) return;
  const p = db.prepare('SELECT * FROM cleanup_proposals WHERE id = ?').get(proposalId);
  if (!p) return;
  const ev = evaluate(p);
  for (const uid of ev.required) io.to(`user:${uid}`).emit('cleanup:updated', viewFor(p, ev, uid));
}

// Temizlenen dosyanın mesaj numaraları yalnızca o mesajı görebilenlere gider (grup görünürlük kuralı).
function emitCleaned(io, messageIds, cleanedAt) {
  if (!io || messageIds.length === 0) return;
  const perUser = new Map();
  const add = (uid, id) => perUser.set(uid, [...(perUser.get(uid) || []), id]);
  for (const id of messageIds) {
    const m = db.prepare('SELECT sender_id, recipient_type, recipient_id FROM messages WHERE id = ?').get(id);
    if (!m) continue;
    if (m.recipient_type === 'user') {
      add(m.sender_id, id);
      if (m.recipient_id !== m.sender_id) add(m.recipient_id, id);
    } else {
      for (const r of db.prepare('SELECT user_id FROM group_members WHERE group_id = ? AND ? > joined_message_id').all(m.recipient_id, id)) add(r.user_id, id);
    }
  }
  for (const [uid, list] of perUser) io.to(`user:${uid}`).emit('cleanup:done', { messageIds: list, cleanedAt });
}

// ---- onay ----
export function approveProposal(userId, proposalId, opts = {}) {
  const now = nowOf(opts);
  if (!activeUser(userId)) return { error: 'Bunun için yetkin yok' };
  if (!Number.isSafeInteger(proposalId) || proposalId <= 0) return { error: 'Teklif bulunamadı' };
  const p = db.prepare('SELECT * FROM cleanup_proposals WHERE id = ?').get(proposalId);
  // Yok, kapalı ya da kullanıcı onaylayacaklardan değil: aynı yanıt (teklifin varlığı sızmaz).
  if (!p) return { error: 'Teklif bulunamadı' };
  const mine = db.prepare('SELECT 1 FROM cleanup_approvals WHERE proposal_id = ? AND user_id = ?').get(p.id, userId);
  if (p.status !== 'open') {
    // Kapanmış teklifte önceden onaylamış kişinin tekrarı zararsızdır.
    return mine ? { ok: true, closed: true } : { error: 'Teklif bulunamadı' };
  }
  const ev = evaluate(p);
  if (!ev.required.includes(userId)) return { error: 'Teklif bulunamadı' };
  db.prepare('INSERT OR IGNORE INTO cleanup_approvals (proposal_id, user_id, approved_at) VALUES (?, ?, ?)').run(p.id, userId, sqlTime(now));
  const result = settle({ now, io: opts.io, remove: opts.remove, touched: [p.id], sweep: false });
  const fresh = db.prepare('SELECT * FROM cleanup_proposals WHERE id = ?').get(p.id);
  return { ok: true, proposal: viewFor(fresh, evaluate(fresh), userId), cleaned: result.cleanedMessageIds.length };
}

// Grup teklifinde HER dosyayı (kanonik adres) en az bir onaylayan görebilmelidir: görmediği dosyanın silinmesine
// yalnızca sonradan eklenen bir üyenin onayı sayılamaz (o dosyayı görebilenlerin hepsi silinmiş hesapsa teklif açık
// kalır). Birebir konuşmada iki kişi de her mesajı görür.
function everyFileHasViewer(p, required) {
  const parts = p.conv_key.split(':');
  if (parts[0] !== 'group') return true;
  const maxByKey = new Map();
  const urlOf = db.prepare('SELECT file_url FROM messages WHERE id = ? AND file_url IS NOT NULL');
  for (const id of JSON.parse(p.message_ids_json)) {
    const r = urlOf.get(id);
    if (r) maxByKey.set(urlKey(r.file_url), Math.max(maxByKey.get(urlKey(r.file_url)) ?? 0, id));
  }
  const joinedOf = db.prepare('SELECT joined_message_id AS j FROM group_members WHERE group_id = ? AND user_id = ?');
  const joined = required.map((uid) => joinedOf.get(Number(parts[1]), uid)?.j ?? 0);
  for (const maxId of maxByKey.values()) {
    if (!joined.some((j) => maxId > j)) return false;
  }
  return true;
}

// Silme kararının TEK kapısı: anahtardaki (tüm harf varyantları) HER mesaj temizlenmiş işaretliyse, adresin her
// yazılışı diske silme isteği olarak gider (diskteki gerçek ad hangisiyse; büyük/küçük harfe duyarsız diskte biri
// siler, diğerleri 'missing' döner). Biri bile işaretsizse hiçbir şey silinmez.
// Dönüş: 'removed' | 'missing' | 'unsafe' | 'error' | 'kept'.
function removeCleanedFile(key, remove) {
  const rows = db.prepare('SELECT file_url, file_cleaned_at FROM messages WHERE lower(file_url) = ?').all(key);
  if (rows.length === 0 || rows.some((r) => r.file_cleaned_at === null)) return 'kept';
  const results = [...new Set(rows.map((r) => r.file_url))].map((url) => remove(url));
  if (results.includes('error')) return 'error';
  if (results.includes('removed')) return 'removed';
  return results.includes('unsafe') ? 'unsafe' : 'missing';
}

// ---- tam onaylı teklifleri kapat, dosyaları temizle, kalıntıları yeniden dene ----
export function settle(opts = {}) {
  const now = nowOf(opts);
  const remove = opts.remove || removeUploadFile;
  const io = opts.io;
  const touched = new Set(opts.touched || []);

  // 1) Tam onaylı açık teklifler 'approved' olur.
  for (const p of db.prepare("SELECT * FROM cleanup_proposals WHERE status = 'open'").all()) {
    const ev = evaluate(p);
    if (ev.complete && everyFileHasViewer(p, ev.required)) {
      db.prepare("UPDATE cleanup_proposals SET status = 'approved' WHERE id = ? AND status = 'open'").run(p.id);
      touched.add(p.id);
    }
  }

  // 2) Dosyanın TÜM mesajları (harf varyantları dahil) onaylı tekliflerdeyse ve hepsi 90 günden eskiyse işaretle (önce yaz).
  const approvedIds = new Set();
  for (const r of db.prepare("SELECT message_ids_json FROM cleanup_proposals WHERE status = 'approved'").all()) {
    for (const id of JSON.parse(r.message_ids_json)) approvedIds.add(id);
  }
  const cutoff = cutoffFor(now);
  const cleanedMessageIds = [];
  const justCleaned = [];
  const candidates = new Set();
  const urlOfId = db.prepare('SELECT file_url FROM messages WHERE id = ? AND file_url IS NOT NULL AND file_cleaned_at IS NULL');
  for (const id of approvedIds) {
    const m = urlOfId.get(id);
    if (m && isUploadUrl(urlKey(m.file_url))) candidates.add(urlKey(m.file_url));
  }
  const cleanedAt = sqlTime(now);
  const rowsOf = db.prepare('SELECT id, created_at, file_cleaned_at FROM messages WHERE lower(file_url) = ?');
  for (const key of candidates) {
    const rows = rowsOf.all(key);
    const ok = rows.length > 0 && rows.every((r) => r.file_cleaned_at === null && r.created_at < cutoff && approvedIds.has(r.id));
    if (!ok) continue;
    let began = false;
    try {
      db.exec('BEGIN IMMEDIATE');
      began = true;
      db.prepare('UPDATE messages SET file_cleaned_at = ? WHERE lower(file_url) = ? AND file_cleaned_at IS NULL').run(cleanedAt, key);
      db.exec('COMMIT');
    } catch {
      // BEGIN başarısızsa (kilit) açık işlem yoktur; onay kaydı korunur, sonraki tur yeniden dener.
      if (began) {
        try {
          db.exec('ROLLBACK');
        } catch {
          /* işlem zaten yok */
        }
      }
      continue;
    }
    cleanedMessageIds.push(...rows.map((r) => r.id));
    justCleaned.push(key);
  }

  // 3) Temizlenmiş dosyaları diskten sil; başarısızlar sonraki turda yeniden denenir. Karar removeCleanedFile'dadır.
  let removed = 0;
  let failed = 0;
  // Tek onay yolu (sweep:false) yalnızca bu çağrıda temizlenenleri siler; geçmişte silinemeyenleri yeniden deneme
  // günlük turun işidir (tüm temizlenmiş adresleri taramak her onayı yavaşlatırdı).
  const keys =
    opts.sweep === false
      ? justCleaned
      : db
          .prepare('SELECT lower(file_url) AS k FROM messages WHERE file_url IS NOT NULL AND file_cleaned_at IS NOT NULL GROUP BY lower(file_url)')
          .all()
          .map((r) => r.k);
  for (const key of keys) {
    const res = removeCleanedFile(key, remove);
    if (res === 'removed') removed += 1;
    else if (res === 'error') failed += 1;
  }

  // 4) Onaylı teklifler: tüm mesajları temizlendiyse 'done'; kalan bir dosya yeniden iletilip hâlâ kullanımdaysa
  // (90 günden yeni bir kopyası var) 'skipped' (açık son durum: taraflara "silinmedi" bilgisi gider).
  const recent = db.prepare('SELECT 1 FROM messages WHERE lower(file_url) = ? AND created_at >= ? LIMIT 1');
  const stillOpen = db.prepare('SELECT file_url FROM messages WHERE id = ? AND file_url IS NOT NULL AND file_cleaned_at IS NULL');
  for (const p of db.prepare("SELECT * FROM cleanup_proposals WHERE status = 'approved'").all()) {
    const left = JSON.parse(p.message_ids_json).map((id) => stillOpen.get(id)).filter(Boolean);
    if (left.length === 0) {
      db.prepare("UPDATE cleanup_proposals SET status = 'done' WHERE id = ?").run(p.id);
      touched.add(p.id);
    } else if (left.some((m) => recent.get(urlKey(m.file_url), cutoff))) {
      db.prepare("UPDATE cleanup_proposals SET status = 'skipped' WHERE id = ? AND status = 'approved'").run(p.id);
      touched.add(p.id);
    }
  }

  for (const id of touched) emitProposal(io, id);
  emitCleaned(io, cleanedMessageIds, cleanedAt);
  return { cleanedMessageIds, removed, failed };
}

// Günlük tur: yeni teklifler + kapanış/temizlik + yeniden deneme.
export function runCycle(opts = {}) {
  const now = nowOf(opts);
  const created = createProposals(now);
  for (const id of created) emitProposal(opts.io, id);
  const res = settle({ ...opts, now });
  return { created, ...res };
}

// İlk tur sunucu açılışından hemen sonra değil, kısa bir gecikmeyle çalışır: büyük veritabanında tur uzun sürebilir
// ve bağlantı kabulünü/ilk istekleri kilitlememelidir (SQLite eşzamanlıdır, tur ana iş parçacığında koşar).
export const FIRST_RUN_DELAY_MS = 5000;

export function startCleanupScheduler(
  io,
  {
    now = () => Date.now(),
    intervalMs = CYCLE_MS,
    setIntervalFn = setInterval,
    clearIntervalFn = clearInterval,
    firstRunDelayMs = FIRST_RUN_DELAY_MS,
    setTimeoutFn = setTimeout,
    clearTimeoutFn = clearTimeout,
  } = {}
) {
  const run = () => {
    try {
      runCycle({ io, now: now() });
    } catch (err) {
      console.error('Dosya temizliği turu başarısız:', err?.message || err);
    }
  };
  const first = setTimeoutFn(run, firstRunDelayMs);
  first?.unref?.();
  const timer = setIntervalFn(run, intervalMs ?? CYCLE_MS);
  timer?.unref?.();
  return () => {
    clearTimeoutFn(first);
    clearIntervalFn(timer);
  };
}

// ---- yetim dosyalar: hiçbir mesajın göstermediği, 7 günden eski; otomatik silinmez ----
export function findOrphans(nowMs = clock()) {
  const limit = nowMs - ORPHAN_AGE_DAYS * DAY_MS;
  const out = [];
  let entries;
  try {
    entries = fs.readdirSync(uploadsDir, { withFileTypes: true });
  } catch {
    return out;
  }
  const referenced = db.prepare('SELECT 1 FROM messages WHERE lower(file_url) = lower(?) LIMIT 1');
  for (const e of entries) {
    const url = `/uploads/${e.name}`;
    if (!isUploadUrl(url)) continue; // avatars/ klasörü ve yabancı adlar burada elenir
    let st;
    try {
      st = fs.lstatSync(path.join(uploadsDir, e.name));
    } catch {
      continue;
    }
    if (!st.isFile() || st.mtimeMs >= limit) continue;
    if (referenced.get(url)) continue;
    out.push({ name: e.name, url, size: st.size });
  }
  return out;
}

export function deleteOrphans(nowMs = clock()) {
  let deleted = 0;
  let bytes = 0;
  let failed = 0;
  for (const o of findOrphans(nowMs)) {
    const res = removeUploadFile(o.url);
    if (res === 'removed') {
      deleted += 1;
      bytes += o.size;
    } else if (res === 'error') failed += 1;
  }
  return { deleted, bytes, failed };
}

// ---- yönetici özeti ----
function uploadsBytes() {
  let total = 0;
  try {
    for (const e of fs.readdirSync(uploadsDir, { withFileTypes: true })) {
      try {
        const st = fs.lstatSync(path.join(uploadsDir, e.name));
        if (st.isFile()) total += st.size;
      } catch {
        /* yok say */
      }
    }
  } catch {
    /* klasör yok */
  }
  return total;
}

export function adminSummary(nowMs = clock()) {
  const nameOf = (id) => {
    const u = db.prepare('SELECT username, display_name FROM users WHERE id = ?').get(id);
    return u ? u.display_name || u.username : `#${id}`;
  };
  const open = db.prepare("SELECT * FROM cleanup_proposals WHERE status = 'open' ORDER BY id").all();
  const waiting = open.map((p) => {
    const ev = evaluate(p);
    const person = (id) => {
      const u = db.prepare('SELECT id, username, display_name AS displayName FROM users WHERE id = ?').get(id);
      return u ? { id: u.id, username: u.username, displayName: u.displayName } : { id, username: `#${id}`, displayName: null };
    };
    const parts = p.conv_key.split(':');
    const isGroup = parts[0] === 'group';
    const label = isGroup
      ? db.prepare('SELECT name FROM groups WHERE id = ?').get(Number(parts[1]))?.name || `Grup #${parts[1]}`
      : `${nameOf(Number(parts[1]))} ↔ ${nameOf(Number(parts[2]))}`;
    return {
      id: p.id,
      convType: isGroup ? 'group' : 'user',
      label,
      fileCount: p.file_count,
      totalBytes: p.total_bytes,
      createdAt: p.created_at,
      approvedCount: ev.approved.length,
      requiredCount: ev.required.length,
      waitingFor: ev.required.filter((id) => !ev.approved.includes(id)).map(person),
    };
  });
  const orphans = findOrphans(nowMs);
  return {
    openCount: open.length,
    reclaimBytes: open.reduce((a, p) => a + p.total_bytes, 0),
    uploadsBytes: uploadsBytes(),
    orphans: { count: orphans.length, bytes: orphans.reduce((a, o) => a + o.size, 0) },
    waiting,
  };
}

// message:send için: dosyanın herhangi bir mesajı temizlenmişse (dosya silindi ya da silinmek üzere) adres kullanılamaz.
export function isCleanedFile(fileUrl) {
  return Boolean(db.prepare('SELECT 1 FROM messages WHERE lower(file_url) = lower(?) AND file_cleaned_at IS NOT NULL LIMIT 1').get(fileUrl));
}
