// Profil (tasarım 2026-12-03-profil-ve-kullanici-silme-design.md): görünen ad, ünvan, resim.
// Giriş adı (username) sabittir; sohbette gösterilen ad web'de displayName || username'dir.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db } from './db.js';
import { uploadsDir } from './uploads.js';
import { cleanGroupName } from './group-text.js';
import { effectiveStatus } from './status.js';

export const DISPLAY_NAME_MAX = 40;
export const TITLE_MAX = 40;
export const AVATAR_MAX_BYTES = 512 * 1024;

export class ProfileError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Avatar klasörü yükleme klasörünün altındadır ama dosya mesajı kuralının (uploads.js isUploadUrl)
// DIŞINDADIR: o regex alt klasör kabul etmez. Avatar için ayrı ve kendi biçimi vardır.
export const avatarsDir = path.join(uploadsDir, 'avatars');
fs.mkdirSync(avatarsDir, { recursive: true });
const AVATAR_URL = /^\/uploads\/avatars\/([0-9a-f]{32}\.(?:jpg|png|webp))$/;

export function isAvatarUrl(value) {
  return typeof value === 'string' && AVATAR_URL.test(value);
}

// SQL parçası: kullanıcı satırını API alan adlarıyla verir (u = users takma adı).
export const PROFILE_COLUMNS = 'u.display_name AS displayName, u.title AS title, u.avatar_url AS avatarUrl';

// Dosyanın ilk baytlarına bakılır; uzantıya ya da istemcinin söylediği türe güvenilmez.
export function sniffImage(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// Metin: görünmez karakterler atılır, kırpılır; boş sonuç null (alana dön). undefined = alan gelmedi.
function cleanField(raw, max, label) {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw !== 'string') throw new ProfileError(400, `${label} metin olmalı`);
  const clean = cleanGroupName(raw);
  if ([...clean].length > max) throw new ProfileError(400, `${label} en çok ${max} karakter olabilir`);
  return clean === '' ? null : clean;
}

export function profileOf(userId) {
  const r = db
    .prepare(`SELECT u.id, u.username, ${PROFILE_COLUMNS} FROM users u WHERE u.id = ? AND u.status != 'deleted'`)
    .get(userId);
  return r ? { id: r.id, username: r.username, displayName: r.displayName, title: r.title, avatarUrl: r.avatarUrl } : null;
}

export function setProfileText(userId, body) {
  const displayName = cleanField(body?.displayName, DISPLAY_NAME_MAX, 'Görünen ad');
  const title = cleanField(body?.title, TITLE_MAX, 'Ünvan');
  if (displayName === undefined && title === undefined) throw new ProfileError(400, 'displayName veya title gerekli');
  if (!profileOf(userId)) throw new ProfileError(404, 'Kullanıcı bulunamadı');
  if (displayName !== undefined) db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(displayName, userId);
  if (title !== undefined) db.prepare('UPDATE users SET title = ? WHERE id = ?').run(title, userId);
  return profileOf(userId);
}

// Yalnızca avatars klasöründeki, biçimi doğru dosyayı siler; başka bir yere asla dokunmaz.
export function removeAvatarFile(url) {
  const m = typeof url === 'string' ? AVATAR_URL.exec(url) : null;
  if (!m) return;
  try {
    fs.unlinkSync(path.join(avatarsDir, m[1]));
  } catch {
    // dosya zaten yok
  }
}

export function saveAvatar(userId, buffer) {
  const ext = sniffImage(buffer);
  if (!ext) throw new ProfileError(400, 'Yalnızca JPEG, PNG veya WebP resim yüklenebilir');
  if (buffer.length > AVATAR_MAX_BYTES) throw new ProfileError(413, 'Resim en çok 512 KB olabilir');
  const current = db.prepare("SELECT avatar_url FROM users WHERE id = ? AND status != 'deleted'").get(userId);
  if (!current) throw new ProfileError(404, 'Kullanıcı bulunamadı');
  fs.mkdirSync(avatarsDir, { recursive: true });
  const name = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(avatarsDir, name), buffer, { flag: 'wx' });
  const url = `/uploads/avatars/${name}`;
  db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run(url, userId);
  removeAvatarFile(current.avatar_url);
  return profileOf(userId);
}

export function clearAvatar(userId) {
  const current = db.prepare("SELECT avatar_url FROM users WHERE id = ? AND status != 'deleted'").get(userId);
  if (!current) throw new ProfileError(404, 'Kullanıcı bulunamadı');
  db.prepare('UPDATE users SET avatar_url = NULL WHERE id = ?').run(userId);
  removeAvatarFile(current.avatar_url);
  return profileOf(userId);
}

// Herkese yayın: kişi listesi, grup üyeleri ve açık sohbet yerinde güncellensin.
// Henüz onaylanmamış hesabın adı herkese gönderilmez.
export function broadcastProfile(io, userId) {
  const p = db.prepare("SELECT status FROM users WHERE id = ?").get(userId);
  if (!p || p.status !== 'active') return;
  const pr = profileOf(userId);
  io?.emit?.('profile:updated', { id: pr.id, displayName: pr.displayName, title: pr.title, avatarUrl: pr.avatarUrl });
}

// Silinen hesap: web kişiyi listelerinden çıkarır, eski mesajlarında "Silinmiş kullanıcı" gösterir.
export function broadcastDeleted(io, userId) {
  io?.emit?.('profile:updated', { id: userId, displayName: null, title: null, avatarUrl: null, deleted: true });
}

// Eski mesajlardaki gönderenin adını çözmek için hafif liste (kapalı ve silinmiş hesaplar dahil).
export function listPeople() {
  return db
    .prepare(
      `SELECT u.id, u.username, u.status, ${PROFILE_COLUMNS}, u.status_key, u.status_text, u.status_day FROM users u
       WHERE u.status IN ('active', 'disabled', 'deleted') ORDER BY u.id`
    )
    .all()
    .map((u) =>
      u.status === 'deleted'
        ? { id: u.id, username: null, displayName: null, title: null, avatarUrl: null, deleted: true }
        : { id: u.id, username: u.username, displayName: u.displayName, title: u.title, avatarUrl: u.avatarUrl, deleted: false, ...effectiveStatus(u) }
    );
}
