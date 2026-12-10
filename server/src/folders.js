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
    .prepare('SELECT level FROM folder_access WHERE folder_id = ? AND user_id IN (?, ?)')
    .all(folderId, userId, EVERYONE);
  let best = null;
  for (const r of rows) if (levelRank(r.level) > levelRank(best)) best = r.level;
  return best;
}

export function can(level, action, { ownerId, userId } = {}) {
  const rank = levelRank(level);
  if (rank < 0) return false;
  switch (action) {
    case 'list':
    case 'download':
      return true;
    case 'upload':
      return rank >= 1;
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

export function createFolder(rawName) {
  const name = cleanFolderName(rawName);
  if (taken(name)) throw new FolderError(409, 'Bu adda bir klasör zaten var');
  const info = db.prepare('INSERT INTO shared_folders (name) VALUES (?)').run(name);
  return { id: Number(info.lastInsertRowid), name };
}

// PC klasörü: aynı (sahip, anahtar) için tek kayıt; ad çakışırsa "ad (sahip)" ve gerekirse sayı eklenir.
export function createHostFolder(hostUserId, hostKey, rawName) {
  const had = db.prepare('SELECT id, name FROM shared_folders WHERE host_user_id = ? AND host_key = ?').get(hostUserId, hostKey);
  if (had) return { id: had.id, name: had.name };
  if (typeof hostKey !== 'string' || !/^[0-9a-f]{32}$/.test(hostKey)) throw new FolderError(400, 'Klasör kimliği geçersiz');
  let name = cleanFolderName(rawName);
  if (taken(name)) {
    const owner = db.prepare('SELECT COALESCE(display_name, username) AS n FROM users WHERE id = ?').get(hostUserId)?.n ?? 'PC';
    const base = `${name} (${owner})`;
    name = base;
    for (let n = 2; taken(name); n++) name = `${base} ${n}`;
  }
  const info = db.prepare('INSERT INTO shared_folders (name, host_user_id, host_key) VALUES (?, ?, ?)').run(name, hostUserId, hostKey);
  return { id: Number(info.lastInsertRowid), name };
}

// Sunumu kaldır: klasör ve yetkileri silinir (kayıtlar kalır). Yalnızca kendi klasörü.
export function removeHostFolder(hostUserId, hostKey) {
  const r = db.prepare('SELECT id FROM shared_folders WHERE host_user_id = ? AND host_key = ?').get(hostUserId, hostKey);
  if (r) db.prepare('DELETE FROM shared_folders WHERE id = ?').run(r.id);
}

// Listeleme önbelleği: ajanın gerçek dosya listesiyle eşitle; bilinen dosyanın bırakanı korunur, yenisi sahipsiz (0).
export function syncHostFiles(folderId, files) {
  const seen = new Set();
  const get = db.prepare('SELECT id FROM folder_files WHERE folder_id = ? AND name_key = ?');
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const raw of files.slice(0, 5000)) {
      const name = cleanFileName(raw?.name);
      const size = Number.isInteger(raw?.size) && raw.size >= 0 ? raw.size : 0;
      seen.add(keyOf(name));
      const hit = get.get(folderId, keyOf(name));
      if (hit) db.prepare('UPDATE folder_files SET size = ?, name = ? WHERE id = ?').run(size, name, hit.id);
      else db.prepare("INSERT INTO folder_files (folder_id, name, name_key, size, owner_id, stored_name) VALUES (?, ?, ?, ?, 0, '')").run(folderId, name, keyOf(name), size);
    }
    for (const r of db.prepare('SELECT id, name_key FROM folder_files WHERE folder_id = ?').all(folderId)) {
      if (!seen.has(r.name_key)) db.prepare('DELETE FROM folder_files WHERE id = ?').run(r.id);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// Ajan dosyayı kaydettikten sonra: gerçek adı/boyutu ve bırakanı yaz (aynı ad varsa güncelle).
export function recordHostFile(folderId, { name, size, ownerId }) {
  const clean = cleanFileName(name);
  db.prepare(
    `INSERT INTO folder_files (folder_id, name, name_key, size, owner_id, stored_name) VALUES (?, ?, ?, ?, ?, '')
     ON CONFLICT (folder_id, name_key) DO UPDATE SET size = excluded.size, name = excluded.name, owner_id = excluded.owner_id`
  ).run(folderId, clean, keyOf(clean), size, ownerId);
  return fileView(folderId, db.prepare('SELECT id FROM folder_files WHERE folder_id = ? AND name_key = ?').get(folderId, keyOf(clean)).id);
}

export function renameFolder(id, rawName) {
  if (!folderRow(id)) throw new FolderError(404, 'Klasör bulunamadı');
  const name = cleanFolderName(rawName);
  if (taken(name, id)) throw new FolderError(409, 'Bu adda bir klasör zaten var');
  db.prepare('UPDATE shared_folders SET name = ? WHERE id = ?').run(name, id);
  return { id, name };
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

const COUNT = '(SELECT COUNT(*) FROM folder_files ff WHERE ff.folder_id = f.id)';

// Sunan kişi ve çevrimiçi durumu (yalnızca PC klasöründe).
function hostInfo(hostUserId) {
  if (hostUserId == null) return {};
  const u = db.prepare("SELECT COALESCE(display_name, username) AS n FROM users WHERE id = ? AND status != 'deleted'").get(hostUserId);
  return { host: { userId: hostUserId, name: u?.n ?? 'Silinmiş kullanıcı', online: isHostOnline(hostUserId) } };
}

export function listFoldersFor(userId, isAdmin) {
  const rows = db.prepare(`SELECT f.id, f.name, f.host_user_id AS hostUserId, ${COUNT} AS fileCount FROM shared_folders f ORDER BY lower(f.name), f.id`).all();
  const out = [];
  for (const r of rows) {
    const level = effectiveLevel(userId, isAdmin, r.id);
    if (level) out.push({ id: r.id, name: r.name, level, fileCount: r.fileCount, ...hostInfo(r.hostUserId) });
  }
  return out;
}

export function adminFolders() {
  const access = db.prepare('SELECT folder_id, user_id, level FROM folder_access ORDER BY user_id');
  const all = access.all();
  return db
    .prepare(`SELECT f.id, f.name, f.host_user_id AS hostUserId, ${COUNT} AS fileCount FROM shared_folders f ORDER BY lower(f.name), f.id`)
    .all()
    .map((r) => ({
      id: r.id,
      name: r.name,
      fileCount: r.fileCount,
      ...hostInfo(r.hostUserId),
      access: all.filter((a) => a.folder_id === r.id).map((a) => ({ userId: a.user_id, level: a.level })),
    }));
}

const FILE_SELECT = `SELECT f.id, f.name, f.size, f.owner_id AS ownerId, f.created_at AS createdAt,
  CASE WHEN f.owner_id = 0 THEN 'Bilinmiyor' WHEN u.id IS NULL OR u.status = 'deleted' THEN 'Silinmiş kullanıcı' ELSE COALESCE(u.display_name, u.username) END AS ownerName
  FROM folder_files f LEFT JOIN users u ON u.id = f.owner_id`;

export function listFiles(folderId) {
  return db.prepare(`${FILE_SELECT} WHERE f.folder_id = ? ORDER BY lower(f.name), f.id`).all(folderId).map((r) => ({ ...r }));
}

export function fileView(folderId, fileId) {
  const r = db.prepare(`${FILE_SELECT} WHERE f.folder_id = ? AND f.id = ?`).get(folderId, fileId);
  return r ? { ...r } : null;
}

// Özgün ad: yol parçaları, görünmez/denetim karakterleri atılır, en çok 200 karakter (uzantı korunur).
function cleanFileName(raw) {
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

export function addFile(folderId, { originalName, storedPath, size, ownerId, level }) {
  const storedName = path.basename(String(storedPath));
  if (storedPathOf(folderId, storedName) !== path.resolve(String(storedPath))) {
    throw new FolderError(400, 'Dosya bulunamadı. Klasörü yenileyip tekrar dene.');
  }
  let name = cleanFileName(originalName);
  const existing = (n) => db.prepare('SELECT id, stored_name FROM folder_files WHERE folder_id = ? AND name_key = ?').get(folderId, keyOf(n));
  const hit = existing(name);
  if (hit) {
    const ext = path.extname(name);
    const base = ext && ext.length <= 11 ? name.slice(0, -ext.length) : name;
    const suffix = ext && ext.length <= 11 ? ext : '';
    for (let n = 2; existing(name); n++) name = `${base} (${n})${suffix}`;
  }
  const info = db
    .prepare('INSERT INTO folder_files (folder_id, name, name_key, size, owner_id, stored_name) VALUES (?, ?, ?, ?, ?, ?)')
    .run(folderId, name, keyOf(name), size, ownerId, storedName);
  return { file: fileView(folderId, Number(info.lastInsertRowid)), overwritten: false };
}

export function getFile(folderId, fileId) {
  const r = db.prepare('SELECT id, name, size, owner_id, stored_name FROM folder_files WHERE folder_id = ? AND id = ?').get(folderId, fileId);
  if (!r) return null;
  const isHost = folderRow(folderId)?.hostUserId != null; // PC klasöründe dosya sunucu diskinde değildir
  const storedPath = isHost ? null : storedPathOf(folderId, r.stored_name);
  if (!isHost && !storedPath) return null;
  return { id: r.id, name: r.name, size: r.size, ownerId: r.owner_id, storedPath };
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
