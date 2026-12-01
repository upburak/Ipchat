import { db } from '../db.js';
import { addGroupMember } from '../unread.js';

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
      return ack?.({ error: 'Geçersiz üye listesi' });
    }
    if (activeIds.length !== requested.length) {
      return ack?.({ error: 'Geçersiz veya onaylı olmayan üye var' });
    }
    const memberIds = requested;

    let groupId;
    db.exec('BEGIN');
    try {
      const info = db.prepare('INSERT INTO groups (name, created_by) VALUES (?, ?)').run(name.trim(), socket.userId);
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
        `SELECT u.id, u.username FROM group_members gm
         JOIN users u ON u.id = gm.user_id WHERE gm.group_id = ?`
      )
      .all(groupId);

    for (const userId of memberIds) {
      io.in(`user:${userId}`).socketsJoin(`group:${groupId}`);
    }
    io.to(`group:${groupId}`).emit('group:created', { ...group, members });

    ack?.({ group: { ...group, members } });
  });
}
