import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth } from './auth.js';
import { isOnline } from '../sockets/presence.js';
import { PROFILE_COLUMNS, listPeople } from '../profile.js';
import { effectiveStatus, localDay } from '../status.js';
import { attachReplies } from '../reply.js';
import { messagesAround, searchMessages, SearchError } from '../search.js';

export const messagesRouter = Router();

messagesRouter.use(requireAuth);

messagesRouter.get('/users', (req, res) => {
  const users = db
    .prepare(
      `SELECT u.id, u.username, ${PROFILE_COLUMNS}, u.status_key, u.status_text, u.status_day FROM users u
       WHERE u.id != ? AND u.status = 'active' ORDER BY u.username`
    )
    .all(req.user.id);
  const today = localDay();
  res.json(
    users.map(({ status_key, status_text, status_day, ...u }) => ({
      ...u,
      online: isOnline(u.id),
      ...effectiveStatus({ status_key, status_text, status_day }, today),
    }))
  );
});

// Eski mesajlardaki gönderenin adını çözmek için: kapalı ve silinmiş hesaplar dahil (silinmişte deleted: true).
messagesRouter.get('/people', (req, res) => res.json(listPeople()));

messagesRouter.get('/groups', (req, res) => {
  const groups = db
    .prepare(
      `SELECT g.* FROM groups g
       JOIN group_members gm ON gm.group_id = g.id
       WHERE gm.user_id = ? ORDER BY g.created_at`
    )
    .all(req.user.id);

  const memberStmt = db.prepare(
    `SELECT u.id, u.username, ${PROFILE_COLUMNS} FROM group_members gm
     JOIN users u ON u.id = gm.user_id WHERE gm.group_id = ? AND u.status = 'active'`
  );
  res.json(groups.map((g) => ({ ...g, members: memberStmt.all(g.id) })));
});

function handleSearch(fn) {
  return (req, res) => {
    try {
      res.json(fn(req.query, req.user));
    } catch (err) {
      if (err instanceof SearchError) return res.status(err.status).json({ error: err.message });
      throw err;
    }
  };
}
messagesRouter.get(
  '/messages/search',
  handleSearch((query, user) => {
    const out = searchMessages(query, user);
    // Arama satırı dar bir alan listesi taşır; önizleme için okunan iç sütunlar çıkarılır, yalnızca `reply` kalır.
    const results = attachReplies(out.results, user.id).map(
      ({ recipient_type: _t, recipient_id: _r, reply_to_id: _p, ...rest }) => rest
    );
    return { ...out, results };
  })
);
messagesRouter.get(
  '/messages/around',
  handleSearch((query, user) => attachReplies(messagesAround(query, user), user.id))
);

export const MESSAGES_DEFAULT_LIMIT = 50;
export const MESSAGES_MAX_LIMIT = 500;
// Geçersiz ya da eksik: 50; üst sınır 500 (istemci şu an limit göndermez; varsayılan 50 kalır).
export function pageLimit(value) {
  const n = Number(value);
  if (value === undefined || !Number.isInteger(n) || n < 1) return MESSAGES_DEFAULT_LIMIT;
  return Math.min(n, MESSAGES_MAX_LIMIT);
}

messagesRouter.get('/messages', (req, res) => {
  const { withUser, withGroup, before } = req.query;
  const limit = pageLimit(req.query.limit);

  let rows;
  if (withGroup) {
    const member = db
      .prepare('SELECT joined_message_id FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(withGroup, req.user.id);
    if (!member) return res.status(403).json({ error: 'Bu grubun üyesi değilsin' });
    // Sonradan eklenen üye, eklendiği andan önceki mesajları görmez (tasarım 2026-12-02 §2).
    rows = db
      .prepare(
        `SELECT * FROM messages
         WHERE recipient_type = 'group' AND recipient_id = ?
           AND id > ?
           AND (? IS NULL OR id < ?)
         ORDER BY id DESC LIMIT ?`
      )
      .all(withGroup, member.joined_message_id, before ?? null, before ?? null, limit);
  } else if (withUser) {
    rows = db
      .prepare(
        `SELECT * FROM messages
         WHERE recipient_type = 'user'
           AND ((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))
           AND (? IS NULL OR id < ?)
         ORDER BY id DESC LIMIT ?`
      )
      .all(req.user.id, withUser, withUser, req.user.id, before ?? null, before ?? null, limit);
  } else {
    return res.status(400).json({ error: 'Sohbet belirtilmedi. Sohbeti yeniden açıp tekrar dene.' });
  }

  res.json(attachReplies(rows.reverse(), req.user.id));
});
