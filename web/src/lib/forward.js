// Dosya iletme (tasarim §7.10) icin saf yardimcilar. Hicbiri firlatmaz: bozuk girdi
// bos/guvenli bir sonuca doner.
import { shortName } from './upload-queue.js';
import { isCurrentUploadUrl } from './files.js';
import { displayNameOf, titleOf } from './profile.js';

const FALLBACK_ERROR = 'İletme tamamlanamadı, tekrar dene.';

// Arama icin: Turkce kucuk harf (İ→i, I→ı), bastaki/sondaki ve arka arkaya bosluklar sadelesir.
export function normalizeQuery(value) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
}

function validId(id) {
  return Number.isInteger(id);
}

export function recipientKey(recipient) {
  if (!recipient || typeof recipient !== 'object') return '';
  const { type, id } = recipient;
  if ((type !== 'user' && type !== 'group') || !validId(id)) return '';
  return `${type}:${id}`;
}

// Alici listesi: once kisiler (kendin haric), sonra gruplar; su anki sohbet dahildir
// ("ayni konusmaya yeniden gonder"). Bozuk oge atlanir, ayni anahtar bir kez listelenir.
export function buildRecipients(contacts, groups, selfId, query) {
  const q = normalizeQuery(query);
  const self = selfId === null || selfId === undefined ? null : String(selfId);
  const seen = new Set();
  const out = [];
  // extra: aramada ek anahtarlar (kisi icin giris adi ve unvan); gorunen ad listede yazilan addir.
  const add = (type, id, name, extra = []) => {
    if (!validId(id) || typeof name !== 'string' || !name.trim()) return;
    if (type === 'user' && self !== null && String(id) === self) return;
    const key = `${type}:${id}`;
    if (seen.has(key)) return;
    if (q && ![name, ...extra].some((t) => normalizeQuery(t).includes(q))) return;
    seen.add(key);
    out.push({ key, type, id, name });
  };
  for (const c of Array.isArray(contacts) ? contacts : []) {
    if (c && typeof c === 'object') add('user', c.id, displayNameOf(c), [c.username, titleOf(c)]);
  }
  for (const g of Array.isArray(groups) ? groups : []) {
    if (g && typeof g === 'object') add('group', g.id, g.name);
  }
  return out;
}

function recipientText(name) {
  return typeof name === 'string' && name.trim() ? name : 'alıcı';
}

export function forwardNotice(fileName, recipientName) {
  return `İletildi: ${shortName(fileName)} → ${recipientText(recipientName)}`;
}

export function forwardFailedNotice(fileName, message) {
  const text = typeof message === 'string' && message ? message : FALLBACK_ERROR;
  return `${shortName(fileName)} iletilemedi: ${text}`;
}

// Ilet dugmesi yalnizca sunucunun kabul edecegi dosya adresinde cikar (tasarim §7.10, §7.6).
export function canForward(fileUrl) {
  return isCurrentUploadUrl(fileUrl);
}

export function forwardLabel(fileName) {
  return `İlet: ${typeof fileName === 'string' && fileName ? fileName : 'Dosya'}`;
}

// Alici listesinde ok tuslari: index su anki satir (-1: arama kutusu), count satir sayisi.
// Doner: odaklanacak satir (-1: arama kutusu), ilgisiz tusta null.
export function moveIndex(index, count, key) {
  const n = Number.isInteger(count) && count > 0 ? count : 0;
  const i = Number.isInteger(index) ? Math.min(Math.max(index, -1), n - 1) : -1;
  switch (key) {
    case 'ArrowDown':
      return n === 0 ? -1 : Math.min(i + 1, n - 1);
    case 'ArrowUp':
      return i <= 0 ? -1 : i - 1;
    case 'Home':
      return n === 0 ? -1 : 0;
    case 'End':
      return n - 1;
    default:
      return null;
  }
}
