import { db } from '../db.js';
import { PROFILE_COLUMNS } from '../profile.js';
import { addGroupMember } from '../unread.js';
import { addedText, renamedText, removedText, leftText, cleanGroupName, GROUP_NAME_MAX } from '../group-text.js';

export { GROUP_NAME_MAX };
export const ADD_MEMBERS_MAX = 100;

export function joinExistingGroupRooms(socket) {
  const groups = db
    .prepare('SELECT group_id FROM group_members WHERE user_id = ?')
    .all(socket.userId);
  for (const { group_id } of groups) {
    socket.join(`group:${group_id}`);
  }
}

// Number(nesne) toString'i olmayan nesnede fırlatır; yalnızca sayı ve metin kimlik sayılır.
const toId = (v) => (typeof v === 'number' || typeof v === 'string' ? Number(v) : NaN);

export function registerGroupHandlers(io, socket) {
  socket.on('group:create', (payload, ack) => {
    const { name, memberUserIds } = payload || {};
    if (typeof name !== 'string' || !name || !Array.isArray(memberUserIds)) {
      return ack?.({ error: 'Grup adı ve üye listesi gerekli' });
    }
    const cleanName = cleanGroupName(name);
    if (!cleanName) return ack?.({ error: 'Grup adı boş olamaz' });
    if ([...cleanName].length > GROUP_NAME_MAX) {
      return ack?.({ error: `Grup adı en çok ${GROUP_NAME_MAX} karakter olabilir` });
    }

    const requested = [...new Set([...memberUserIds, socket.userId].map(toId))];
    const placeholders = requested.map(() => '?').join(',');
    let activeIds;
    try {
      activeIds = db
        .prepare(`SELECT id FROM users WHERE status = 'active' AND id IN (${placeholders})`)
        .all(...requested)
        .map((r) => r.id);
    } catch {
      // Ör. SQLite değişken sınırını aşan dev liste: çökmek yerine reddedilir.
      return ack?.({ error: 'Üye listesi okunamadı. Sayfayı yenileyip tekrar dene.' });
    }
    if (activeIds.length !== requested.length) {
      return ack?.({ error: 'Listedeki bir kişi bulunamadı ya da henüz onaylanmadı. Listeyi gözden geçirip tekrar dene.' });
    }
    const memberIds = requested;

    let groupId;
    db.exec('BEGIN');
    try {
      const info = db.prepare('INSERT INTO groups (name, created_by) VALUES (?, ?)').run(cleanName, socket.userId);
      groupId = info.lastInsertRowid;
      for (const userId of memberIds) addGroupMember(groupId, userId);
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      return ack?.({ error: 'Grup oluşturulamadı' });
    }

    const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
    const members = db
      .prepare(
        `SELECT u.id, u.username, ${PROFILE_COLUMNS} FROM group_members gm
         JOIN users u ON u.id = gm.user_id WHERE gm.group_id = ? AND u.status = 'active'`
      )
      .all(groupId);

    for (const userId of memberIds) {
      io.in(`user:${userId}`).socketsJoin(`group:${groupId}`);
    }
    io.to(`group:${groupId}`).emit('group:created', { ...group, members });

    ack?.({ group: { ...group, members } });
  });
}

// Grubun bugünkü hâli: istemcinin listesi ve "Grup ayarları" penceresi için (GET /api/groups ile aynı üyeler).
export function groupWithMembers(groupId) {
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
  const members = db
    .prepare(
      `SELECT u.id, u.username, ${PROFILE_COLUMNS} FROM group_members gm
       JOIN users u ON u.id = gm.user_id WHERE gm.group_id = ? AND u.status = 'active'`
    )
    .all(groupId);
  return { group, members };
}

// Ortak denetim: grup var mı, oturum üye ya da yönetici mi, oluşturan ya da yönetici mi.
// Yetki yalnızca burada (sunucuda) verilir; istemcideki gizleme kolaylık içindir.
function authorize(socket, rawGroupId) {
  const groupId = toId(rawGroupId);
  if (!Number.isInteger(groupId) || groupId <= 0) return { error: 'Bu grup bulunamadı. Listeyi yenileyip tekrar dene.' };
  const group = db.prepare('SELECT id, created_by FROM groups WHERE id = ?').get(groupId);
  if (!group) return { error: 'Grup bulunamadı' };
  const actor = db.prepare("SELECT id, username, is_admin FROM users WHERE id = ? AND status = 'active'").get(socket.userId);
  if (!actor) return { error: 'Bunun için yetkin yok' };
  const isAdmin = actor.is_admin === 1;
  const isMember = !!db.prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?').get(groupId, actor.id);
  if (!isMember && !isAdmin) return { error: 'Bu grubun üyesi değilsin' };
  if (group.created_by !== actor.id && !isAdmin) return { error: 'Bunun için yetkin yok' };
  return { groupId, actor };
}

function insertSystemMessage(actorId, groupId, body) {
  const info = db
    .prepare(
      `INSERT INTO messages (sender_id, recipient_type, recipient_id, body, kind)
       VALUES (?, 'group', ?, ?, 'system')`
    )
    .run(actorId, groupId, body);
  return Number(info.lastInsertRowid);
}

export function registerGroupManageHandlers(io, socket) {
  socket.on('group:rename', (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      const auth = authorize(socket, payload?.groupId);
      if (auth.error) return reply({ error: auth.error });
      const raw = payload?.name;
      if (typeof raw !== 'string') return reply({ error: 'Grup adı gerekli' });
      const name = cleanGroupName(raw);
      if (!name) return reply({ error: 'Grup adı boş olamaz' });

      // Önce eşitlik: 60 karakterden uzun eski bir adın kendisi verilirse zararsız "değişiklik yok" döner.
      const current = db.prepare('SELECT name FROM groups WHERE id = ?').get(auth.groupId);
      if (current.name === name) {
        // Değişiklik yok: bilgi satırı ve yayın yok.
        return reply({ ok: true, ...groupWithMembers(auth.groupId), message: null });
      }
      if ([...name].length > GROUP_NAME_MAX) return reply({ error: `Grup adı en çok ${GROUP_NAME_MAX} karakter olabilir` });

      let messageId;
      db.exec('BEGIN');
      try {
        db.prepare('UPDATE groups SET name = ? WHERE id = ?').run(name, auth.groupId);
        messageId = insertSystemMessage(auth.actor.id, auth.groupId, renamedText(auth.actor.username, name));
        db.exec('COMMIT');
      } catch {
        db.exec('ROLLBACK');
        return reply({ error: 'Grup adı değiştirilemedi' });
      }

      const state = groupWithMembers(auth.groupId);
      const message = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);
      const room = `group:${auth.groupId}`;
      io.to(room).emit('group:updated', state);
      io.to(room).emit('message:new', message);
      reply({ ok: true, ...state, message });
    } catch {
      reply({ error: 'Grup adı değiştirilemedi' });
    }
  });

  socket.on('group:addMembers', (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      const auth = authorize(socket, payload?.groupId);
      if (auth.error) return reply({ error: auth.error });
      const userIds = payload?.userIds;
      if (!Array.isArray(userIds) || userIds.length === 0) return reply({ error: 'Eklenecek kişi seçilmedi' });
      if (userIds.length > ADD_MEMBERS_MAX) return reply({ error: `Bir seferde en çok ${ADD_MEMBERS_MAX} kişi eklenebilir` });
      const requested = [...new Set(userIds.map(toId))];
      if (!requested.every((id) => Number.isInteger(id) && id > 0)) {
        return reply({ error: 'Listedeki bir kişi bulunamadı ya da henüz onaylanmadı. Listeyi gözden geçirip tekrar dene.' });
      }
      const placeholders = requested.map(() => '?').join(',');
      const active = db
        .prepare(`SELECT id, username FROM users WHERE status = 'active' AND id IN (${placeholders})`)
        .all(...requested);
      if (active.length !== requested.length) return reply({ error: 'Listedeki bir kişi bulunamadı ya da henüz onaylanmadı. Listeyi gözden geçirip tekrar dene.' });
      const nameById = new Map(active.map((u) => [u.id, u.username]));
      const existing = new Set(
        db.prepare('SELECT user_id FROM group_members WHERE group_id = ?').all(auth.groupId).map((r) => r.user_id)
      );
      // İstek sırası korunur; zaten üye olanlar sessizce atlanır.
      const added = requested.filter((id) => !existing.has(id)).map((id) => ({ id, username: nameById.get(id) }));
      if (added.length === 0) return reply({ ok: true, ...groupWithMembers(auth.groupId), added: [], message: null });

      let messageId;
      db.exec('BEGIN');
      try {
        // Önce üyeler: joined_message_id = şu anki en büyük grup mesajı. Bilgi satırı ondan sonra
        // yazılır, yani daha büyük numara alır ve yeni üye onu görür; eski mesajları görmez.
        for (const u of added) addGroupMember(auth.groupId, u.id);
        messageId = insertSystemMessage(
          auth.actor.id,
          auth.groupId,
          addedText(auth.actor.username, added.map((u) => u.username))
        );
        db.exec('COMMIT');
      } catch {
        db.exec('ROLLBACK');
        return reply({ error: 'Kişiler gruba eklenemedi' });
      }

      const state = groupWithMembers(auth.groupId);
      const message = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);
      const room = `group:${auth.groupId}`;
      // Eski üyelere güncel üye listesi; yeni üyeler odaya katılır ve grubu listelerine alır.
      io.to(room).emit('group:updated', state);
      for (const u of added) {
        io.in(`user:${u.id}`).socketsJoin(room);
        io.to(`user:${u.id}`).emit('group:created', { ...state.group, members: state.members });
      }
      io.to(room).emit('message:new', message);
      reply({ ok: true, ...state, added, message });
    } catch {
      reply({ error: 'Kişiler gruba eklenemedi' });
    }
  });
  socket.on('group:removeMember', (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      const auth = authorize(socket, payload?.groupId);
      if (auth.error) return reply({ error: auth.error });
      const userId = toId(payload?.userId);
      if (!Number.isInteger(userId) || userId <= 0) return reply({ error: 'Bu kişi bulunamadı. Listeyi yenileyip tekrar dene.' });
      const group = db.prepare('SELECT created_by FROM groups WHERE id = ?').get(auth.groupId);
      if (group.created_by === userId) return reply({ error: 'Grubu kuran kişi çıkarılamaz' });
      const target = db
        .prepare('SELECT u.username FROM group_members gm JOIN users u ON u.id = gm.user_id WHERE gm.group_id = ? AND gm.user_id = ?')
        .get(auth.groupId, userId);
      if (!target) return reply({ error: 'Bu kişi grubun üyesi değil' });

      let messageId;
      db.exec('BEGIN');
      try {
        db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?').run(auth.groupId, userId);
        // Çıkarılan bilgi satırını görmez (üye değil); kalanlar görür.
        messageId = insertSystemMessage(auth.actor.id, auth.groupId, removedText(auth.actor.username, target.username));
        db.exec('COMMIT');
      } catch {
        db.exec('ROLLBACK');
        return reply({ error: 'Kişi gruptan çıkarılamadı' });
      }

      const state = groupWithMembers(auth.groupId);
      const message = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);
      const room = `group:${auth.groupId}`;
      io.in(`user:${userId}`).socketsLeave(room);
      io.to(`user:${userId}`).emit('group:removed', { groupId: auth.groupId });
      io.to(room).emit('group:updated', state);
      io.to(room).emit('message:new', message);
      reply({ ok: true, ...state, message });
    } catch {
      reply({ error: 'Kişi gruptan çıkarılamadı' });
    }
  });

  // Kendi isteğiyle ayrılma: yetki gerekmez, yalnızca üyelik (kurucu ayrılamaz).
  socket.on('group:leave', (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      const groupId = toId(payload?.groupId);
      if (!Number.isInteger(groupId) || groupId <= 0) return reply({ error: 'Bu grup bulunamadı. Listeyi yenileyip tekrar dene.' });
      const group = db.prepare('SELECT created_by FROM groups WHERE id = ?').get(groupId);
      if (!group) return reply({ error: 'Grup bulunamadı' });
      const me = db.prepare("SELECT id, username FROM users WHERE id = ? AND status = 'active'").get(socket.userId);
      if (!me) return reply({ error: 'Bunun için yetkin yok' });
      if (!db.prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?').get(groupId, me.id)) {
        return reply({ error: 'Bu grubun üyesi değilsin' });
      }
      if (group.created_by === me.id) return reply({ error: 'Grubu kuran kişi ayrılamaz; grubu silebilirsin.' });

      let messageId;
      db.exec('BEGIN');
      try {
        db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?').run(groupId, me.id);
        messageId = insertSystemMessage(me.id, groupId, leftText(me.username));
        db.exec('COMMIT');
      } catch {
        db.exec('ROLLBACK');
        return reply({ error: 'Gruptan ayrılamadın. Tekrar dene.' });
      }

      const state = groupWithMembers(groupId);
      const message = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);
      const room = `group:${groupId}`;
      io.in(`user:${me.id}`).socketsLeave(room);
      io.to(`user:${me.id}`).emit('group:removed', { groupId });
      io.to(room).emit('group:updated', state);
      io.to(room).emit('message:new', message);
      reply({ ok: true });
    } catch {
      reply({ error: 'Gruptan ayrılamadın. Tekrar dene.' });
    }
  });

  socket.on('group:delete', (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      const auth = authorize(socket, payload?.groupId);
      if (auth.error) return reply({ error: auth.error });
      const memberIds = db.prepare('SELECT user_id FROM group_members WHERE group_id = ?').all(auth.groupId).map((r) => r.user_id);
      db.exec('BEGIN');
      try {
        db.prepare("DELETE FROM messages WHERE recipient_type = 'group' AND recipient_id = ?").run(auth.groupId);
        // cleanup_approvals proposal silinince CASCADE ile gider.
        db.prepare('DELETE FROM cleanup_proposals WHERE conv_key = ?').run(`group:${auth.groupId}`);
        db.prepare('DELETE FROM group_members WHERE group_id = ?').run(auth.groupId);
        db.prepare('DELETE FROM groups WHERE id = ?').run(auth.groupId);
        db.exec('COMMIT');
      } catch {
        db.exec('ROLLBACK');
        return reply({ error: 'Grup silinemedi' });
      }
      const room = `group:${auth.groupId}`;
      for (const id of memberIds) io.to(`user:${id}`).emit('group:removed', { groupId: auth.groupId });
      io.in(room).socketsLeave(room);
      reply({ ok: true });
    } catch {
      reply({ error: 'Grup silinemedi' });
    }
  });
}
