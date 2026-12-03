// Yanıtla/alıntıla için saf yardımcılar (tasarım 2026-12-03-yanitla-alintila-design.md). Hiçbiri fırlatmaz.
import { shouldSendAfterUpload } from './upload-guard.js';
import { isSystemMessage } from './messages.js';

export const UNAVAILABLE_TEXT = 'Bu mesaj görüntülenemiyor';
export const PREVIEW_MAX = 140;
export const SELF_QUOTE_NAME = 'Sen';
export const REPLY_SEND_ERROR = 'Yanıt gönderilemedi';

const isObject = (v) => Boolean(v) && typeof v === 'object';

function clip(value) {
  const flat = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  const chars = [...flat];
  return chars.length <= PREVIEW_MAX ? flat : `${chars.slice(0, PREVIEW_MAX - 1).join('')}…`;
}

// Yanıtla düğmesi: yalnızca gerçek mesaj satırında (grup bilgi satırında yok).
export function canReply(message) {
  return isObject(message) && !isSystemMessage(message) && Number.isInteger(message.id);
}

// Yanıt çubuğunda ve alıntıda gösterilen kısa metin: gövde, yoksa dosya adı.
export function replyPreviewText(message) {
  if (!isObject(message)) return '';
  return clip(message.body) || clip(message.file_name);
}

// Yanıt hedefi: çubuğun verisi. key ve identity, sohbet/oturum değişince düşürmek içindir.
export function makeReplyTarget(message, { name, self = false, key, identity }) {
  if (!canReply(message)) return null;
  return {
    id: message.id,
    name: typeof name === 'string' ? name : '',
    self: Boolean(self),
    text: replyPreviewText(message),
    fileName: typeof message.file_name === 'string' ? message.file_name : '',
    key,
    identity,
  };
}

export function replyBarLabel(target) {
  if (!isObject(target)) return '';
  return target.self ? 'Kendi mesajına yanıt' : `${target.name || 'Kişi'} kişisine yanıt`;
}

// Sohbet ya da oturum değiştiyse yanıt başka sohbete/hesaba sızmasın.
export function reconcileReply(target, conversationKey, identity) {
  if (!isObject(target)) return null;
  if (target.key !== conversationKey) return null;
  return shouldSendAfterUpload(target.identity, identity) ? target : null;
}

// Birden çok dosyada yanıt yalnızca ilk dosyaya eklenir.
export function replyIdFor(target, position) {
  return isObject(target) && position === 1 && Number.isInteger(target.id) ? target.id : null;
}

// Dosya sırası başlarken yanıt çubuğu kapanır. İlk dosya (yanıtın bağlı olduğu) gönderilemezse
// ('failed' | 'aborted' | 'disconnected') yanıt niyeti geri döner; aynı sohbet ve oturum şart.
export function replyToRestore(target, position, outcome, conversationKey, identity) {
  if (position !== 1 || !['failed', 'aborted', 'disconnected'].includes(outcome)) return null;
  return reconcileReply(target, conversationKey, identity);
}

// Mesajın alıntı kutusu verisi; alıntı yoksa null. Görünmeyen alıntıda içerik alanı hiç okunmaz.
export function quoteView(message, { selfId, nameOf } = {}) {
  const reply = isObject(message) ? message.reply : null;
  if (!isObject(reply)) return null;
  const blank = { name: '', fileName: '', fileType: '' };
  if (reply.unavailable === true || !Number.isInteger(reply.id)) {
    return { id: Number.isInteger(reply.id) ? reply.id : null, unavailable: true, clickable: false, text: UNAVAILABLE_TEXT, ...blank };
  }
  // Ad önceliği: sunucunun söylediği (güncel; silinmiş kişi için maskeli), yoksa istemcinin kişi listesi.
  const serverName = typeof reply.senderName === 'string' ? reply.senderName.trim() : '';
  const resolved = serverName || (typeof nameOf === 'function' ? nameOf(reply.senderId, '') : '');
  return {
    id: reply.id,
    unavailable: false,
    clickable: true,
    name: reply.senderId === selfId ? SELF_QUOTE_NAME : resolved || '',
    text: clip(reply.text),
    fileName: typeof reply.fileName === 'string' ? reply.fileName : '',
    fileType: typeof reply.fileType === 'string' ? reply.fileType : '',
  };
}
