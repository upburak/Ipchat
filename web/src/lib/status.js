// Kullanici durumu (tasarim 2026-12-09): saf yardimcilar. Hicbiri firlatmaz.
import { cleanProfileText } from './profile.js';

export const STATUS_KEYS = ['cevrimici', 'okulda', 'derste', 'toplantida', 'disarida', 'mesgul'];
export const STATUS_LABELS = {
  cevrimici: 'Çevrimiçi',
  okulda: 'Okulda',
  derste: 'Derste',
  toplantida: 'Toplantıda',
  disarida: 'Dışarıda',
  mesgul: 'Meşgul',
};
export const STATUS_TEXT_MAX = 40;

// 16x16 gorunum kutusunda cizgi simgeleri (renkten bagimsiz ayirt edilsin). Rengi CSS verir (--status-*).
export const STATUS_ICONS = {
  cevrimici: 'M3 8.5l3.2 3.2L13 4.8',
  okulda: 'M2 7l6-4 6 4M3.5 7v6h9V7M7 13v-3h2v3',
  derste: 'M2.5 3.5h4.5a1 1 0 0 1 1 1V13a1 1 0 0 0-1-1H2.5zM13.5 3.5H9a1 1 0 0 0-1 1V13a1 1 0 0 1 1-1h4.5z',
  toplantida: 'M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z',
  disarida: 'M8 14s4.5-4 4.5-7.5a4.5 4.5 0 0 0-9 0C3.5 10 8 14 8 14zM8 8.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  mesgul: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM5 8h6',
};

const isObject = (v) => Boolean(v) && typeof v === 'object';
const isKey = (k) => typeof k === 'string' && STATUS_KEYS.includes(k);

// Ozel yazi: gorunmez/denetim karakterleri atilir, kirpilir, en cok 40 kod noktasi (sunucuyla ayni kural).
export function cleanStatusText(value) {
  return [...cleanProfileText(value)].slice(0, STATUS_TEXT_MAX).join('').trim();
}

export function normalizeStatus(src) {
  const s = isObject(src) ? src : {};
  return { key: isKey(s.statusKey) ? s.statusKey : 'cevrimici', text: cleanStatusText(s.statusText) };
}

// Kisi satirinda gosterilecek durum; yoksa null. Cevrimdisiysa durum gosterilmez, varsayilan (yazisiz Cevrimici) de gosterilmez.
export function visibleStatus(person) {
  if (!isObject(person) || !person.online) return null;
  const { key, text } = normalizeStatus(person);
  if (key === 'cevrimici' && !text) return null;
  const label = STATUS_LABELS[key];
  return { key, label, text, shown: text || label, title: text ? `${label}: ${text}` : label };
}

// 'user:status' olayi: ilgili kisinin durumu yerinde guncellenir (baska kisiye dokunulmaz).
export function applyUserStatus(contacts, payload) {
  if (!isObject(payload) || !Number.isInteger(payload.userId)) return contacts;
  if (!contacts.some((c) => c.id === payload.userId)) return contacts;
  const { key, text } = normalizeStatus(payload);
  return contacts.map((c) => (c.id === payload.userId ? { ...c, statusKey: key, statusText: text } : c));
}
