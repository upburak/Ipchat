// Yanıtla/alıntıla (tasarım 2026-12-03-yanitla-alintila-design.md).
// Alıntı önizlemesi sunucuda ve İZLEYİCİ BAŞINA hesaplanır: asıl mesaj izleyiciye görünmüyorsa
// (sonradan eklenen grup üyesi: id <= joined_message_id) yalnızca { id, unavailable: true } döner,
// içerik, ad ve dosya bilgisi hiçbir yoldan sızmaz. Grup mesajı döndüren her yol attachReplies/previewFor kullanmalı.
import { db } from './db.js';

export const REPLY_TEXT_MAX = 140;
export const DELETED_NAME = 'Silinmiş kullanıcı';
export const REPLY_NOT_FOUND = 'Yanıtlanan mesaj bulunamadı';

// undefined/null: yanıt yok. Tamsayı ya da tamsayı metni: kimlik. Başka her şey: { invalid: true }.
export function parseReplyToId(value) {
  if (value === undefined || value === null) return { id: null };
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? { id: value } : { invalid: true };
  }
  if (typeof value === 'string' && /^[1-9]\d{0,15}$/.test(value)) return { id: Number(value) };
  return { invalid: true };
}

function truncate(text) {
  const chars = [...text];
  return chars.length <= REPLY_TEXT_MAX ? text : `${chars.slice(0, REPLY_TEXT_MAX - 1).join('')}…`;
}

// İzleyici bu konuşma satırını görebiliyor ve `orig` onunla aynı konuşmada mı?
function visibleTo(viewerId, row, orig) {
  if (orig.kind !== 'message') return false;
  if (orig.recipient_type !== row.recipient_type) return false;
  if (row.recipient_type === 'group') {
    if (orig.recipient_id !== row.recipient_id) return false;
    const member = db
      .prepare('SELECT joined_message_id FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(row.recipient_id, viewerId);
    return !!member && orig.id > member.joined_message_id;
  }
  // 1:1: iki mesaj da aynı iki kişi arasında olmalı ve izleyici o ikiliden biri olmalı.
  const pair = (m) => [m.sender_id, m.recipient_id].sort((x, y) => x - y).join(':');
  return pair(orig) === pair(row) && (orig.sender_id === viewerId || orig.recipient_id === viewerId);
}

// Gönderim doğrulaması: hedef gönderenin kendi görebildiği, aynı konuşmadaki bir mesaj olmalı.
export function findReplyTarget(senderId, recipientType, recipientId, replyToId) {
  const orig = db.prepare('SELECT * FROM messages WHERE id = ?').get(replyToId);
  if (!orig) return null;
  const probe = { recipient_type: recipientType, recipient_id: recipientId, sender_id: senderId };
  return visibleTo(senderId, probe, orig) ? orig : null;
}

function readOriginal(replyToId) {
  return db
    .prepare(
      `SELECT m.*, u.username AS u_name, u.display_name AS u_display, u.status AS u_status
       FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?`
    )
    .get(replyToId);
}

const hiddenReply = (row) => ({ ...row, reply: { id: row.reply_to_id, unavailable: true } });

function visibleReply(row, orig) {
  const senderName = orig.u_status === 'deleted' ? DELETED_NAME : orig.u_display || orig.u_name;
  return {
    ...row,
    reply: {
      id: orig.id,
      senderId: orig.sender_id,
      senderName,
      text: orig.body ? truncate(orig.body) : null,
      fileName: orig.file_name ?? null,
      fileType: orig.file_type ?? null,
      unavailable: false,
    },
  };
}

export function previewFor(row, viewerId) {
  if (!row || row.reply_to_id === null || row.reply_to_id === undefined) return row;
  const orig = readOriginal(row.reply_to_id);
  if (!orig || !visibleTo(viewerId, row, orig)) return hiddenReply(row);
  return visibleReply(row, orig);
}

// Yanıtlı GRUP mesajı için tüm üyelerin önizlemesi: asıl mesaj ve üyelik sınırları birer sorguyla okunur,
// önizleme görenler için bir kez hesaplanır. Sonuç: Map<userId, satır>. Kural previewFor ile aynıdır
// (aynı grup, kind='message', id > joined_message_id); görmeyen yalnızca { id, unavailable: true } alır.
export function groupPreviews(row) {
  const out = new Map();
  const members = db.prepare('SELECT user_id, joined_message_id FROM group_members WHERE group_id = ?').all(row.recipient_id);
  const orig = readOriginal(row.reply_to_id);
  const ok = !!orig && orig.kind === 'message' && orig.recipient_type === 'group' && orig.recipient_id === row.recipient_id;
  const shown = ok ? visibleReply(row, orig) : null;
  const hidden = hiddenReply(row);
  for (const m of members) out.set(m.user_id, ok && orig.id > m.joined_message_id ? shown : hidden);
  return out;
}

export function attachReplies(rows, viewerId) {
  return rows.map((r) => previewFor(r, viewerId));
}
