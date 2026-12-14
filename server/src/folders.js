// Ortak klasörler (tasarım 2026-12-09, aşama 1): veri, yetki ve kayıt mantığı tek yerde.
// Dosyalar diskte rastgele adla durur (<dataDir>/shared/<klasör>/<32hex><.uzantı>); özgün ad yalnızca veritabanındadır.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, dataDir } from './db.js';
import { cleanGroupName } from './group-text.js';
import { isHostOnline } from './host-registry.js';

export const LEVELS = ['read', 'write', 'full'];
export const FOLDER_MAX_BYTES = Number(process.env.IPCHAT_FOLDER_MAX_BYTES) || 200 * 1024 * 1024; // env: yalnızca testler için
export const EVERYONE = 0;
export const FOLDER_NAME_MAX = 60;
const FILE_NAME_MAX = 200;
const STORED_NAME = /^[0-9a-f]{32}(\.[a-z0-9]{1,10})?$/;

export class FolderError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const levelRank = (level) => LEVELS.indexOf(level);

// null = klasörü görmez. Yönetici her klasörde full; diğerlerinde kendi kaydı ile "herkes" kaydının büyüğü.
export function effectiveLevel(userId, isAdmin, folderId) {
  if (isAdmin) return 'full';
  const rows = db
    .prepare('SELECT user_id, level FROM folder_access WHERE folder_id = ? AND user_id IN (?, ?)')
    .all(folderId, userId, EVERYONE);
  // Kişiye özel satır "herkes" satırının önüne geçer (yönetici bir kişiyi "herkes"ten düşük de ayarlayabilsin).
  return rows.find((r) => r.user_id === userId)?.level ?? rows.find((r) => r.user_id === EVERYONE)?.level ?? null;
}

export function can(level, action, { ownerId, userId } = {}) {
  const rank = levelRank(level);
  if (rank < 0) return false;
  switch (action) {
    case 'list':
    case 'download':
      return true;
    case 'upload':
    case 'mkdir':
      return rank >= 1;
    case 'rmdir':
      return rank === 2;
    case 'delete':
      return rank === 2 || (rank === 1 && ownerId === userId);
    case 'overwrite':
      return rank === 2;
    default:
      return false;
  }
}

const sharedRoot = path.join(dataDir, 'shared');
export const folderDir = (folderId) => path.join(sharedRoot, String(Number(folderId)));

// Diskteki dosya adı: rastgele hex + (güvenliyse) küçük harfli uzantı.
export function newStoredName(originalName) {
  const e = path.extname(String(originalName ?? ''));
  const ext = /^\.[A-Za-z0-9]{1,10}$/.test(e) ? e.toLowerCase() : '';
  return `${crypto.randomBytes(16).toString('hex')}${ext}`;
}

// Veritabanından gelen depolama adı biçime uymazsa ya da klasör dışına çıkarsa null.
function storedPathOf(folderId, storedName) {
  if (typeof storedName !== 'string' || !STORED_NAME.test(storedName)) return null;
  const dir = folderDir(folderId);
  const file = path.resolve(dir, storedName);
  return path.dirname(file) === dir ? file : null;
}

// Düz dosyaysa siler (sembolik bağ ve klasöre dokunmaz); yoksa sessiz.
function unlinkSafe(file) {
  if (!file) return;
  try {
    if (fs.lstatSync(file).isFile()) fs.unlinkSync(file);
  } catch {}
}

function cleanFolderName(raw) {
  if (typeof raw !== 'string') throw new FolderError(400, 'Klasör adı gerekli');
  const name = cleanGroupName(raw);
  if (name !== raw.trim()) throw new FolderError(400, 'Klasör adında geçersiz karakter var');
  if (!name) throw new FolderError(400, 'Klasör adı gerekli');
  if ([...name].length > FOLDER_NAME_MAX) throw new FolderError(400, `Klasör adı en çok ${FOLDER_NAME_MAX} karakter olabilir`);
  return name;
}

const folderRow = (id) =>
  db.prepare('SELECT id, name, host_user_id AS hostUserId, host_key AS hostKey FROM shared_folders WHERE id = ?').get(id);
const taken = (name, exceptId = -1) =>
  !!db.prepare('SELECT 1 FROM shared_folders WHERE lower(name) = lower(?) AND id != ?').get(name, exceptId);

export function createFolder(rawName, creatorId = null) {
  const name = cleanFolderName(rawName);
  if (taken(name)) throw new FolderError(409, 'Bu adda bir klasör zaten var');
  const info = db.prepare('INSERT INTO shared_folders (name, created_by) VALUES (?, ?)').run(name, creatorId);
  return { id: Number(info.lastInsertRowid), name };
}

// PC klasörü: aynı (sahip, anahtar) için tek kayıt; ad çakışırsa "ad (sahip)" ve gerekirse sayı eklenir.
export const HOST_FOLDERS_MAX = 20; // kullanıcı başına; sınırsız paylaşım tabloyu ve ad döngüsünü şişirirdi
export function createHostFolder(hostUserId, hostKey, rawName) {
  const had = db.prepare('SELECT id, name FROM shared_folders WHERE host_user_id = ? AND host_key = ?').get(hostUserId, hostKey);
  if (had) return { id: had.id, name: had.name };
  if (typeof hostKey !== 'string' || !/^[0-9a-f]{32}$/.test(hostKey)) throw new FolderError(400, 'Klasör kimliği geçersiz');
  if (db.prepare('SELECT COUNT(*) AS n FROM shared_folders WHERE host_user_id = ?').get(hostUserId).n >= HOST_FOLDERS_MAX) {
    throw new FolderError(400, `Bilgisayarından en çok ${HOST_FOLDERS_MAX} klasör paylaşabilirsin. Yenisi için önce kullanmadığın bir paylaşımı kaldır.`);
  }
  let name = cleanFolderName(rawName);
  if (taken(name)) {
    const owner = db.prepare('SELECT COALESCE(display_name, username) AS n FROM users WHERE id = ?').get(hostUserId)?.n ?? 'PC';
    const base = `${name} (${owner})`;
    name = base;
    for (let n = 2; taken(name); n++) name = `${base} ${n}`;
  }
  const info = db.prepare('INSERT INTO shared_folders (name, host_user_id, host_key, created_by) VALUES (?, ?, ?, ?)').run(name, hostUserId, hostKey, hostUserId);
  return { id: Number(info.lastInsertRowid), name };
}

// Sunumu kaldır: klasör ve yetkileri silinir (kayıtlar kalır). Yalnızca kendi klasörü.
export function removeHostFolder(hostUserId, hostKey) {
  const r = db.prepare('SELECT id FROM shared_folders WHERE host_user_id = ? AND host_key = ?').get(hostUserId, hostKey);
  if (r) db.prepare('DELETE FROM shared_folders WHERE id = ?').run(r.id);
}

// Alt klasör yolu ('' = kök, 'a/b'): her parça güvenli bir ad olmalı; en çok 8 derinlik.
export const DEPTH_MAX = 8;
// PC klasörü Windows olabilir: orada aygıt açan adlar (CON, COM¹, "con .txt", CONIN$…) ve < > " | ? * yasak.
const WIN_DEVICE = /^(con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])\s*(\.|$)/i;
export const winUnsafeName = (name) => WIN_DEVICE.test(name) || /[<>"|?*\x00-\x1f]/.test(name);
export function cleanSeg(raw) {
  if (typeof raw !== 'string' || raw === '' || raw === '.' || raw === '..') return null;
  if ([...raw].length > FILE_NAME_MAX || /[\\/\0:]/.test(raw) || raw.toLowerCase().startsWith('.ipchat-tmp-') || winUnsafeName(raw)) return null;
  return cleanGroupName(raw) === raw ? raw : null;
}
export function cleanDirPath(raw) {
  if (raw == null || raw === '') return '';
  if (typeof raw !== 'string') throw new FolderError(400, 'Klasör yolu geçersiz');
  const parts = raw.split('/');
  if (parts.length > DEPTH_MAX || parts.some((p) => cleanSeg(p) === null)) throw new FolderError(400, 'Klasör yolu geçersiz');
  return parts.join('/');
}
const joinPath = (dir, name) => (dir ? `${dir}/${name}` : name);
const parentOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
export const dirExists = (folderId, dir) =>
  dir === '' || !!db.prepare('SELECT 1 FROM folder_dirs WHERE folder_id = ? AND path_key = ?').get(folderId, dir.toLowerCase());
const nameBusy = (folderId, dir, name) =>
  !!db.prepare('SELECT 1 FROM folder_files WHERE folder_id = ? AND name_key = ?').get(folderId, joinPath(dir, name).toLowerCase()) ||
  !!db.prepare('SELECT 1 FROM folder_dirs WHERE folder_id = ? AND path_key = ?').get(folderId, joinPath(dir, name).toLowerCase());

// Klasör satırını ekler (yol yoksa/dolu ise hata). Sunucu klasöründe ve ajan başarılı olduktan sonra PC klasöründe kullanılır.
// Yeni klasör adı/yolu geçerli mi? Diske (PC ajanına) dokunmadan ÖNCE çağrılır; temizlenmiş {dir, name} döner.
export function checkNewDir(folderId, rawDir, rawName) {
  const dir = cleanDirPath(rawDir);
  const name = cleanSeg(typeof rawName === 'string' ? rawName.trim() : rawName);
  if (!name) throw new FolderError(400, 'Klasör adı geçersiz. Yol ayırıcı ve : karakteri kullanılamaz.');
  if (dir.split('/').filter(Boolean).length >= DEPTH_MAX) throw new FolderError(400, 'Klasör çok derine iniyor');
  if (!dirExists(folderId, dir)) throw new FolderError(404, 'Klasör bulunamadı');
  if (nameBusy(folderId, dir, name)) throw new FolderError(409, 'Bu adda bir dosya ya da klasör zaten var');
  return { dir, name };
}

export function createDir(folderId, rawDir, rawName, ownerId) {
  const { dir, name } = checkNewDir(folderId, rawDir, rawName);
  const p = joinPath(dir, name);
  db.prepare('INSERT INTO folder_dirs (folder_id, path, path_key, parent, name, owner_id) VALUES (?, ?, ?, ?, ?, ?)').run(folderId, p, p.toLowerCase(), dir, name, ownerId);
  return { name, path: p };
}

// Klasörü ve altındaki her şeyi siler; sunucu klasöründe diskteki dosyalar da silinir.
export function deleteDir(folderId, rawDir) {
  const dir = cleanDirPath(rawDir);
  if (dir === '') throw new FolderError(400, 'Kök klasör silinemez');
  if (!dirExists(folderId, dir)) throw new FolderError(404, 'Klasör bulunamadı');
  const key = dir.toLowerCase();
  const under = "(lower(dir) = ? OR substr(lower(dir), 1, ?) = ?)";
  const args = [folderId, key, key.length + 1, `${key}/`];
  const files = db.prepare(`SELECT stored_name FROM folder_files WHERE folder_id = ? AND ${under}`).all(...args);
  db.prepare(`DELETE FROM folder_files WHERE folder_id = ? AND ${under}`).run(...args);
  db.prepare('DELETE FROM folder_dirs WHERE folder_id = ? AND (path_key = ? OR substr(path_key, 1, ?) = ?)').run(folderId, key, key.length + 1, `${key}/`);
  if (folderRow(folderId)?.hostUserId == null) for (const f of files) unlinkSafe(storedPathOf(folderId, f.stored_name));
  return { files: files.length };
}

export function listDirs(folderId, dir = '') {
  return db
    .prepare(
      `SELECT d.name, d.path, d.owner_id AS ownerId, d.created_at AS createdAt,
        CASE WHEN d.owner_id = 0 THEN 'Bilinmiyor' ELSE COALESCE((SELECT CASE WHEN u.status = 'deleted' THEN 'Silinmiş kullanıcı' ELSE COALESCE(u.display_name, u.username) END FROM users u WHERE u.id = d.owner_id), 'Silinmiş kullanıcı') END AS ownerName,
        (SELECT COUNT(*) FROM folder_files ff WHERE ff.folder_id = d.folder_id AND (lower(ff.dir) = d.path_key OR substr(lower(ff.dir), 1, length(d.path_key) + 1) = d.path_key || '/')) AS fileCount
       FROM folder_dirs d WHERE d.folder_id = ? AND d.parent = ? ORDER BY lower(d.name)`
    )
    .all(folderId, dir)
    .map((r) => ({ ...r }));
}

// Listeleme önbelleği: ajanın gerçek dosya listesiyle eşitle; bilinen dosyanın bırakanı korunur, yenisi sahipsiz (0).
export function syncHostFiles(folderId, files, dirs = [], rawDir = '') {
  const dir = cleanDirPath(rawDir);
  const seen = new Set();
  const get = db.prepare('SELECT id FROM folder_files WHERE folder_id = ? AND name_key = ?');
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const raw of files.slice(0, 5000)) {
      const name = cleanFileName(raw?.name);
      const size = Number.isInteger(raw?.size) && raw.size >= 0 ? raw.size : 0;
      const key = keyOf(joinPath(dir, name));
      seen.add(key);
      const hit = get.get(folderId, key);
      if (hit) db.prepare('UPDATE folder_files SET size = ?, name = ? WHERE id = ?').run(size, name, hit.id);
      else db.prepare("INSERT INTO folder_files (folder_id, name, name_key, size, owner_id, stored_name, dir) VALUES (?, ?, ?, ?, 0, '', ?)").run(folderId, name, key, size, dir);
    }
    for (const r of db.prepare('SELECT id, name_key FROM folder_files WHERE folder_id = ? AND dir = ?').all(folderId, dir)) {
      if (!seen.has(r.name_key)) db.prepare('DELETE FROM folder_files WHERE id = ?').run(r.id);
    }
    const seenDirs = new Set();
    for (const raw of dirs.slice(0, 2000)) {
      const name = cleanSeg(raw?.name);
      if (!name) continue;
      const p = joinPath(dir, name);
      seenDirs.add(p.toLowerCase());
      db.prepare('INSERT OR IGNORE INTO folder_dirs (folder_id, path, path_key, parent, name, owner_id) VALUES (?, ?, ?, ?, ?, 0)').run(folderId, p, p.toLowerCase(), dir, name);
    }
    for (const r of db.prepare('SELECT path FROM folder_dirs WHERE folder_id = ? AND parent = ?').all(folderId, dir)) {
      if (!seenDirs.has(r.path.toLowerCase())) deleteDir(folderId, r.path);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// Ajan dosyayı kaydettikten sonra: gerçek adı/boyutu ve bırakanı yaz (aynı ad varsa güncelle).
export function recordHostFile(folderId, { name, size, ownerId, dir = '' }) {
  const clean = cleanFileName(name);
  const d = cleanDirPath(dir);
  const key = keyOf(joinPath(d, clean));
  db.prepare(
    `INSERT INTO folder_files (folder_id, name, name_key, size, owner_id, stored_name, dir) VALUES (?, ?, ?, ?, ?, '', ?)
     ON CONFLICT (folder_id, name_key) DO UPDATE SET size = excluded.size, name = excluded.name, owner_id = excluded.owner_id`
  ).run(folderId, clean, key, size, ownerId, d);
  return fileView(folderId, db.prepare('SELECT id FROM folder_files WHERE folder_id = ? AND name_key = ?').get(folderId, key).id);
}

export function renameFolder(id, rawName) {
  if (!folderRow(id)) throw new FolderError(404, 'Klasör bulunamadı');
  const name = cleanFolderName(rawName);
  if (taken(name, id)) throw new FolderError(409, 'Bu adda bir klasör zaten var');
  db.prepare('UPDATE shared_folders SET name = ? WHERE id = ?').run(name, id);
  return { id, name };
}

// ---- Kota (tasarım 2026-12-14 §1): kullanılan = klasördeki (alt klasörler dahil) dosya boyutları toplamı ----
const GB = 1073741824;
export const QUOTA_MIN_GB = 0.1;
export const QUOTA_MAX_GB = 1000;
const USED = '(SELECT COALESCE(SUM(ff.size), 0) FROM folder_files ff WHERE ff.folder_id = f.id)';

export function folderUsage(folderId) {
  const r = db.prepare(`SELECT f.quota_bytes AS quotaBytes, ${USED} AS usedBytes FROM shared_folders f WHERE f.id = ?`).get(folderId);
  return r ? { quotaBytes: r.quotaBytes, usedBytes: r.usedBytes } : null;
}

export function quotaExceeded(folderId, incomingBytes) {
  const u = folderUsage(folderId);
  return !!u && u.usedBytes + incomingBytes > u.quotaBytes;
}

const gbText = (bytes) => String(Math.round((bytes / GB) * 100) / 100).replace('.', ',');
export const quotaMessage = (quotaBytes) => `Klasör dolu (kota: ${gbText(quotaBytes)} GB)`;

export function setQuota(id, quotaGb) {
  if (typeof quotaGb !== 'number' || !Number.isFinite(quotaGb) || quotaGb < QUOTA_MIN_GB || quotaGb > QUOTA_MAX_GB) {
    throw new FolderError(400, `Kota ${String(QUOTA_MIN_GB).replace('.', ',')} ile ${QUOTA_MAX_GB} GB arasında bir sayı olmalı`);
  }
  if (!folderRow(id)) throw new FolderError(404, 'Klasör bulunamadı');
  const quotaBytes = Math.round(quotaGb * GB);
  db.prepare('UPDATE shared_folders SET quota_bytes = ? WHERE id = ?').run(quotaBytes, id);
  return { id, quotaBytes };
}

export function deleteFolder(id) {
  if (!folderRow(id)) throw new FolderError(404, 'Klasör bulunamadı');
  db.prepare('DELETE FROM shared_folders WHERE id = ?').run(id); // dosya ve erişim satırları CASCADE
  fs.rmSync(folderDir(id), { recursive: true, force: true });
}

export function setAccess(folderId, entries) {
  if (!folderRow(folderId)) throw new FolderError(404, 'Klasör bulunamadı');
  if (!Array.isArray(entries) || entries.length > 1000) throw new FolderError(400, 'Erişim listesi okunamadı. Yeniden düzenleyip tekrar dene.');
  const seen = new Set();
  for (const e of entries) {
    if (!e || typeof e !== 'object' || !Number.isInteger(e.userId) || e.userId < 0) throw new FolderError(400, 'Kullanıcı bulunamadı. Listeyi yenileyip tekrar dene.');
    if (!LEVELS.includes(e.level)) throw new FolderError(400, 'Yetki seviyesi tanınmadı. Listeden bir seviye seç.');
    if (seen.has(e.userId)) throw new FolderError(400, 'Aynı kullanıcı birden çok kez verilmiş');
    seen.add(e.userId);
    if (e.userId !== EVERYONE && !db.prepare("SELECT 1 FROM users WHERE id = ? AND status != 'deleted'").get(e.userId)) {
      throw new FolderError(400, 'Kullanıcı bulunamadı');
    }
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('DELETE FROM folder_access WHERE folder_id = ?').run(folderId);
    const ins = db.prepare('INSERT INTO folder_access (folder_id, user_id, level) VALUES (?, ?, ?)');
    for (const e of entries) ins.run(folderId, e.userId, e.level);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// Oluşturan kişinin adı: kayıtlı oluşturan, yoksa PC klasörünün sahibi; ikisi de yoksa null (eski sunucu klasörü).
const CREATOR = `(SELECT CASE WHEN u.status = 'deleted' THEN 'Silinmiş kullanıcı' ELSE COALESCE(u.display_name, u.username) END
  FROM users u WHERE u.id = COALESCE(f.created_by, f.host_user_id)) AS createdBy, f.created_at AS createdAt`;
const COUNT = `(SELECT COUNT(*) FROM folder_files ff WHERE ff.folder_id = f.id) AS fileCount, f.quota_bytes AS quotaBytes, ${USED} AS usedBytes`;

// Sunan kişi ve çevrimiçi durumu (yalnızca PC klasöründe).
function hostInfo(hostUserId) {
  if (hostUserId == null) return {};
  const u = db.prepare("SELECT COALESCE(display_name, username) AS n FROM users WHERE id = ? AND status != 'deleted'").get(hostUserId);
  return { host: { userId: hostUserId, name: u?.n ?? 'Silinmiş kullanıcı', online: isHostOnline(hostUserId) } };
}

export function listFoldersFor(userId, isAdmin) {
  const rows = db.prepare(`SELECT f.id, f.name, f.host_user_id AS hostUserId, ${COUNT}, ${CREATOR} FROM shared_folders f ORDER BY lower(f.name), f.id`).all();
  const out = [];
  for (const r of rows) {
    const level = effectiveLevel(userId, isAdmin, r.id);
    if (level) out.push({ id: r.id, name: r.name, level, fileCount: r.fileCount, quotaBytes: r.quotaBytes, usedBytes: r.usedBytes, createdBy: r.createdBy ?? null, createdAt: r.createdAt, ...hostInfo(r.hostUserId) });
  }
  return out;
}

export function adminFolders() {
  const access = db.prepare('SELECT folder_id, user_id, level FROM folder_access ORDER BY user_id');
  const all = access.all();
  return db
    .prepare(`SELECT f.id, f.name, f.host_user_id AS hostUserId, ${COUNT}, ${CREATOR} FROM shared_folders f ORDER BY lower(f.name), f.id`)
    .all()
    .map((r) => ({
      id: r.id,
      name: r.name,
      fileCount: r.fileCount,
      quotaBytes: r.quotaBytes,
      usedBytes: r.usedBytes,
      createdBy: r.createdBy ?? null,
      createdAt: r.createdAt,
      ...hostInfo(r.hostUserId),
      access: all.filter((a) => a.folder_id === r.id).map((a) => ({ userId: a.user_id, level: a.level })),
    }));
}

const FILE_SELECT = `SELECT f.id, f.name, f.dir, f.size, f.owner_id AS ownerId, f.created_at AS createdAt,
  CASE WHEN f.owner_id = 0 THEN 'Bilinmiyor' WHEN u.id IS NULL OR u.status = 'deleted' THEN 'Silinmiş kullanıcı' ELSE COALESCE(u.display_name, u.username) END AS ownerName
  FROM folder_files f LEFT JOIN users u ON u.id = f.owner_id`;

export function listFiles(folderId, dir = '') {
  return db.prepare(`${FILE_SELECT} WHERE f.folder_id = ? AND f.dir = ? ORDER BY lower(f.name), f.id`).all(folderId, dir).map((r) => ({ ...r }));
}

export function fileView(folderId, fileId) {
  const r = db.prepare(`${FILE_SELECT} WHERE f.folder_id = ? AND f.id = ?`).get(folderId, fileId);
  return r ? { ...r } : null;
}

// Özgün ad: yol parçaları, görünmez/denetim karakterleri atılır, en çok 200 karakter (uzantı korunur).
export function cleanFileName(raw) {
  let name = cleanGroupName(String(raw ?? '').split(/[\\/]/).pop());
  if (name.replace(/[.\s]/g, '') === '') name = 'dosya';
  const chars = [...name];
  if (chars.length > FILE_NAME_MAX) {
    const ext = path.extname(name);
    const keep = ext.length <= 11 ? [...ext] : [];
    name = chars.slice(0, FILE_NAME_MAX - keep.length).join('') + keep.join('');
  }
  return name;
}

const keyOf = (name) => name.toLowerCase();

export function addFile(folderId, { originalName, storedPath, size, ownerId, level, dir: rawDir = '' }) {
  const storedName = path.basename(String(storedPath));
  if (storedPathOf(folderId, storedName) !== path.resolve(String(storedPath))) {
    throw new FolderError(400, 'Dosya bulunamadı. Klasörü yenileyip tekrar dene.');
  }
  const dir = cleanDirPath(rawDir);
  if (!dirExists(folderId, dir)) throw new FolderError(404, 'Klasör bulunamadı');
  let name = cleanFileName(originalName);
  const busy = (n) => nameBusy(folderId, dir, n);
  if (busy(name)) {
    const ext = path.extname(name);
    const base = ext && ext.length <= 11 ? name.slice(0, -ext.length) : name;
    const suffix = ext && ext.length <= 11 ? ext : '';
    for (let n = 2; busy(name); n++) name = `${base} (${n})${suffix}`;
  }
  const info = db
    .prepare('INSERT INTO folder_files (folder_id, name, name_key, size, owner_id, stored_name, dir) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(folderId, name, keyOf(joinPath(dir, name)), size, ownerId, storedName, dir);
  return { file: fileView(folderId, Number(info.lastInsertRowid)), overwritten: false };
}

export function getFile(folderId, fileId) {
  const r = db.prepare('SELECT id, name, dir, size, owner_id, stored_name FROM folder_files WHERE folder_id = ? AND id = ?').get(folderId, fileId);
  if (!r) return null;
  const isHost = folderRow(folderId)?.hostUserId != null; // PC klasöründe dosya sunucu diskinde değildir
  const storedPath = isHost ? null : storedPathOf(folderId, r.stored_name);
  if (!isHost && !storedPath) return null;
  return { id: r.id, name: r.name, dir: r.dir, size: r.size, ownerId: r.owner_id, storedPath };
}

export function removeFile(folderId, fileId) {
  const f = getFile(folderId, fileId);
  if (!f) throw new FolderError(404, 'Dosya bulunamadı');
  db.prepare('DELETE FROM folder_files WHERE id = ?').run(fileId);
  unlinkSafe(f.storedPath);
  return { name: f.name, size: f.size };
}

export function logAction({ userId, folderId, folderName, fileName, size, action, result, reason }) {
  const u = userId == null ? null : db.prepare('SELECT username FROM users WHERE id = ?').get(userId);
  db.prepare(
    `INSERT INTO folder_log (user_id, username, folder_id, folder_name, file_name, size, action, result, reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(userId ?? null, u?.username ?? null, folderId ?? null, folderName ?? null, fileName ?? null, size ?? null, action, result, reason ?? null);
}

export function listLog({ userId, limit } = {}) {
  const n = Math.min(500, Math.max(1, Math.trunc(Number(limit)) || 100));
  const where = userId == null ? '' : 'WHERE user_id = ?';
  const args = userId == null ? [n] : [userId, n];
  return db
    .prepare(
      `SELECT id, at, user_id AS userId, username, folder_id AS folderId, folder_name AS folderName,
              file_name AS fileName, size, action, result, reason
       FROM folder_log ${where} ORDER BY id DESC LIMIT ?`
    )
    .all(...args)
    .map((r) => ({ ...r }));
}

export const getFolder = (id) => folderRow(id) ?? null;
