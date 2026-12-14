import { db } from './db.js';
import crypto from 'node:crypto';
import { PROFILE_COLUMNS, removeAvatarFile, broadcastDeleted } from './profile.js';
import { groupWithMembers } from './sockets/groups.js';
import { isOnline } from './sockets/presence.js';

export class AdminError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function listUsers() {
  return db
    .prepare(
      `SELECT u.id, u.username, u.status, u.is_admin, u.created_at, ${PROFILE_COLUMNS}
       FROM users u WHERE u.status != 'deleted' ORDER BY u.id`
    )
    .all()
    .map((u) => ({
      id: u.id,
      username: u.username,
      status: u.status,
      isAdmin: u.is_admin === 1,
      createdAt: u.created_at,
      displayName: u.displayName,
      title: u.title,
      avatarUrl: u.avatarUrl,
      online: isOnline(u.id),
    }));
}

export function pendingSummary() {
  const count = db.prepare("SELECT COUNT(*) AS n FROM users WHERE status = 'pending'").get().n;
  const latest = db
    .prepare("SELECT id, username FROM users WHERE status = 'pending' ORDER BY id DESC LIMIT 5")
    .all()
    .map((u) => ({ id: u.id, username: u.username }));
  return { count, latest };
}

export function revokeUser(userId, io) {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM devices WHERE user_id = ?').run(userId);
  io?.in(`user:${userId}`).disconnectSockets(true);
  io?.in(`agent:${userId}`).disconnectSockets(true); // PC klasörü ajanı da kopsun (klasörler çevrimdışı olur)
}

function activeAdminCount() {
  return db.prepare("SELECT COUNT(*) AS n FROM users WHERE is_admin = 1 AND status = 'active'").get().n;
}

const TRANSITIONS = {
  approve: { from: ['pending'], to: 'active', revoke: false },
  reject: { from: ['pending'], to: 'rejected', revoke: true },
  disable: { from: ['active'], to: 'disabled', revoke: true },
  enable: { from: ['disabled'], to: 'active', revoke: false },
};

export function applyAction(actorId, targetId, action, io) {
  const target = db.prepare('SELECT id, status, is_admin, avatar_url FROM users WHERE id = ?').get(targetId);
  if (!target) throw new AdminError(404, 'Kullanıcı bulunamadı');

  const isLastAdmin = target.is_admin === 1 && target.status === 'active' && activeAdminCount() <= 1;

  if (action === 'delete') {
    deleteUser(actorId, target, isLastAdmin, io);
    return;
  }
  if (action === 'promote') {
    if (target.status !== 'active') throw new AdminError(400, 'Yalnızca onaylı hesap yönetici yapılabilir');
    db.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').run(targetId);
    return;
  }
  if (action === 'demote') {
    if (target.is_admin !== 1) throw new AdminError(400, 'Kullanıcı zaten yönetici değil');
    if (isLastAdmin) throw new AdminError(400, 'Son yöneticinin yöneticiliği alınamaz');
    db.prepare('UPDATE users SET is_admin = 0 WHERE id = ?').run(targetId);
    return;
  }

  const t = TRANSITIONS[action];
  if (!t) throw new AdminError(400, 'Bu işlem desteklenmiyor.');
  if (!t.from.includes(target.status)) throw new AdminError(400, 'Bu işlem hesabın şu anki durumuna uygun değil');
  if (action === 'disable') {
    if (actorId === targetId) throw new AdminError(400, 'Kendi hesabını kapatamazsın');
    if (isLastAdmin) throw new AdminError(400, 'Son yönetici kapatılamaz');
  }

  db.prepare('UPDATE users SET status = ? WHERE id = ?').run(t.to, targetId);
  if (t.revoke) revokeUser(targetId, io);
}

// "Kullanıcıyı sil": satır, mesajların sender_id yabancı anahtarı yüzünden SİLİNMEZ, mezar taşına çevrilir.
// Mesajlar kalır; kişi listesi, grup üyeliği, Hesaplar ve aramada görünmez; giriş adı yeniden alınabilir.
function deleteUser(actorId, target, isLastAdmin, io) {
  if (target.status === 'deleted') throw new AdminError(400, 'Hesap zaten silinmiş');
  if (actorId === target.id) throw new AdminError(400, 'Kendi hesabını silemezsin');
  if (isLastAdmin) throw new AdminError(400, 'Son yönetici silinemez');
  if (target.is_admin === 1) throw new AdminError(400, 'Yönetici olan hesap silinemez; önce yöneticiliğini al');

  const groupIds = db.prepare('SELECT group_id FROM group_members WHERE user_id = ?').all(target.id).map((r) => r.group_id);
  const taken = (name) => !!db.prepare('SELECT 1 FROM users WHERE username = ? AND id != ?').get(name, target.id);
  let tombstone = `silinmis-${target.id}`;
  // Başkası bu adı önceden almışsa benzersizlik bozulmasın.
  while (taken(tombstone)) tombstone = `silinmis-${target.id}-${crypto.randomBytes(3).toString('hex')}`;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `UPDATE users SET status = 'deleted', username = ?, password_hash = '', pin_hash = NULL,
         display_name = NULL, title = NULL, avatar_url = NULL, is_admin = 0 WHERE id = ?`
    ).run(tombstone, target.id);
    db.prepare('DELETE FROM group_members WHERE user_id = ?').run(target.id);
    db.prepare('DELETE FROM read_state WHERE user_id = ?').run(target.id);
    db.prepare('DELETE FROM folder_access WHERE user_id = ?').run(target.id); // dosyaları kalır (ortak klasörler)
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  removeAvatarFile(target.avatar_url);
  revokeUser(target.id, io);
  broadcastDeleted(io, target.id);
  // Kalan üyelerin grup üye listesi yerinde güncellensin.
  for (const groupId of groupIds) io?.to?.(`group:${groupId}`)?.emit?.('group:updated', groupWithMembers(groupId));
}
