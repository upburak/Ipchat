// Konuşmada arama (tasarım 2026-12-03-konusmada-arama-design.md).
// SQLite LIKE Türkçe harfleri katlamaz; bu yüzden konuşma id DESC sırasıyla gruplar halinde
// okunur, JS'te katlanıp süzülür. Görünürlük kuralları /api/messages ile aynıdır.
import { db } from './db.js';

export const CHUNK = 500;
export const SCAN_LIMIT = 20000;
export const MIN_Q = 2;
export const MAX_Q = 100;
export const MAX_LIMIT = 50;
export const DEFAULT_LIMIT = 20;
export const DEFAULT_RADIUS = 25;
export const MAX_RADIUS = 50;

const TR_FOLD = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };

// web/src/lib/emoji.js foldText ile aynı mantık (sunucu kopyası): Türkçe küçük harf, aksan atma.
export function foldText(value) {
  if (value === null || value === undefined) return '';
  let s;
  try {
    s = String(value);
  } catch {
    return '';
  }
  return s
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşü]/g, (c) => TR_FOLD[c])
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

export class SearchError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function positiveInt(value, name) {
  if (typeof value !== 'string' || !/^[1-9]\d{0,15}$/.test(value)) throw new SearchError(400, `${name} geçersiz`);
  return Number(value);
}

// withUser / withGroup'tan yalnızca biri; görünürlük koşulunu üretir.
// Dönen: { where, params } — "messages" tablosu üzerinde, kind='system' HARİÇ DEĞİL (arama ekler).
export function conversationScope(query, user) {
  const { withUser, withGroup } = query;
  if ((withUser === undefined) === (withGroup === undefined)) {
    throw new SearchError(400, 'Sohbet belirtilmedi. Sohbeti yeniden açıp tekrar dene. (yalnızca biri)');
  }
  if (withGroup !== undefined) {
    const groupId = positiveInt(withGroup, 'withGroup');
    const member = db
      .prepare('SELECT joined_message_id FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, user.id);
    if (!member) throw new SearchError(403, 'Bu grubun üyesi değilsin');
    // Sonradan eklenen üye eski mesajı aramayla da öğrenemez.
    const where = "recipient_type = 'group' AND recipient_id = ? AND id > ?";
    const params = [groupId, member.joined_message_id];
    return { where, params, branches: [{ where, params }] };
  }
  const other = positiveInt(withUser, 'withUser');
  return {
    where: "recipient_type = 'user' AND ((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))",
    params: [user.id, other, other, user.id],
    // Arama için iki yön ayrı (idx_messages_conversation ile sıralı) okunur; OR tek dizine oturmaz.
    branches: [
      { where: "recipient_type = 'user' AND sender_id = ? AND recipient_id = ?", params: [user.id, other] },
      { where: "recipient_type = 'user' AND sender_id = ? AND recipient_id = ?", params: [other, user.id] },
    ],
  };
}

// Arama sayfası SQL'i: her yön kendi dizininden id DESC okunur (LIMIT'li), sonra birleştirilir.
// Parametre sırası: her kol için [...kolParams, cursor, CHUNK], en sonda CHUNK.
export function searchSql(scope) {
  const arms = scope.branches.map(
    (b) => `SELECT * FROM (SELECT id, sender_id, body, file_name, created_at, reply_to_id, recipient_type, recipient_id FROM messages
     WHERE ${b.where} AND kind != 'system' AND id < ? ORDER BY id DESC LIMIT ?)`
  );
  return arms.length === 1 ? arms[0] : `${arms.join(' UNION ALL ')} ORDER BY id DESC LIMIT ?`;
}
export function searchParams(scope, cursor, chunk) {
  const c = cursor === null ? Number.MAX_SAFE_INTEGER : cursor;
  const p = scope.branches.flatMap((b) => [...b.params, c, chunk]);
  return scope.branches.length === 1 ? p : [...p, chunk];
}

function parseQuery(q) {
  if (typeof q !== 'string') throw new SearchError(400, 'q gerekli');
  const trimmed = q.trim();
  const length = [...trimmed].length;
  if (length < MIN_Q || length > MAX_Q) throw new SearchError(400, `q ${MIN_Q}-${MAX_Q} karakter olmalı`);
  const tokens = foldText(trimmed).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) throw new SearchError(400, 'Arama metni geçersiz. Başka bir ifadeyle tekrar dene.');
  return tokens;
}

export function searchMessages(query, user) {
  const tokens = parseQuery(query.q);
  const limit = query.limit === undefined ? DEFAULT_LIMIT : Math.min(positiveInt(query.limit, 'limit'), MAX_LIMIT);
  let cursor = query.before === undefined ? null : positiveInt(query.before, 'before');
  const scope = conversationScope(query, user);

  const stmt = db.prepare(searchSql(scope));
  const results = [];
  let scanned = 0;
  let nextBefore = null;
  let truncated = false;
  for (;;) {
    const rows = stmt.all(...searchParams(scope, cursor, CHUNK));
    for (const row of rows) {
      scanned += 1;
      const hay = foldText(`${row.body ?? ''} ${row.file_name ?? ''}`);
      if (tokens.every((t) => hay.includes(t))) {
        results.push(row);
        if (results.length >= limit) {
          nextBefore = row.id; // bu sonuçtan eskisine devam
          return { results, truncated: false, nextBefore };
        }
      }
    }
    if (rows.length < CHUNK) return { results, truncated: false, nextBefore: null };
    cursor = rows[rows.length - 1].id;
    if (scanned >= SCAN_LIMIT) {
      truncated = true;
      nextBefore = cursor;
      return { results, truncated, nextBefore };
    }
  }
}

// Hedef mesajın çevresi (artan sırada). Hedef görünür ve system olmayan bir mesaj olmalı.
export function messagesAround(query, user) {
  const id = positiveInt(query.id, 'id');
  const radius = query.radius === undefined ? DEFAULT_RADIUS : Math.min(positiveInt(query.radius, 'radius'), MAX_RADIUS);
  const scope = conversationScope(query, user);
  const target = db
    .prepare(`SELECT id FROM messages WHERE id = ? AND ${scope.where} AND kind != 'system'`)
    .get(id, ...scope.params);
  if (!target) throw new SearchError(404, 'Mesaj bulunamadı');
  const before = db
    .prepare(`SELECT * FROM messages WHERE ${scope.where} AND id <= ? ORDER BY id DESC LIMIT ?`)
    .all(...scope.params, id, radius + 1);
  const after = db
    .prepare(`SELECT * FROM messages WHERE ${scope.where} AND id > ? ORDER BY id ASC LIMIT ?`)
    .all(...scope.params, id, radius);
  return [...before.reverse(), ...after];
}
