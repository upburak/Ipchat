// Hatırlatıcı çekirdeği: doğrulama ve "şimdi ne bildirilmeli" hesabı. Saf, electron'a bağlı değil.
// Tarih/saat YEREL saattir (saat dilimi yok). Tasarım: docs/superpowers/specs/2026-12-05-hatirlatici-takvim-design.md

export const MAX_TITLE = 200;
export const MAX_ITEMS = 5000;
export const UNTIMED_START_HOUR = 9;
export const UNTIMED_REPEAT_MS = 60 * 60 * 1000;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidDate(value) {
  if (typeof value !== 'string') return false;
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1900 || y > 2100) return false;
  const probe = new Date(Date.UTC(y, mo - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === mo - 1 && probe.getUTCDate() === d;
}

export function isValidTime(value) {
  return typeof value === 'string' && TIME_RE.test(value);
}

export function sanitizeTitle(value) {
  if (typeof value !== 'string') return '';
  const text = value
    .replace(/[\t\n\r\f\v]+/g, ' ')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return [...text].slice(0, MAX_TITLE).join('').trim();
}

export function normalizeEntry({ date, time, title } = {}) {
  if (!isValidDate(date)) throw new Error('Geçersiz tarih.');
  const t = time === undefined || time === null || time === '' ? null : time;
  if (t !== null && !isValidTime(t)) throw new Error('Geçersiz saat (SS:DD olmalı).');
  const clean = sanitizeTitle(title);
  if (!clean) throw new Error('Başlık boş olamaz.');
  return { date, time: t, title: clean };
}

export function localMs(date, time = '00:00') {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return new Date(y, mo - 1, d, h, mi).getTime();
}

// Şimdi bildirilmesi gerekenleri hesaplar; girdiyi değiştirmez.
//  timed:   saati gelmiş, hiç bildirilmemiş saatli işler (bir kez).
//  untimed: günü gelmiş (09:00'dan sonra), yapılmamış saatsiz işler; saatte bir tekrar.
//  missed:  yalnızca açılışta (startup): geçmişte kalmış, bildirilmemiş saatli işler (tek bildirimde toplanır).
export function dueReminders(items, now, { startup = false } = {}) {
  const out = { timed: [], untimed: [], missed: [] };
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || typeof it !== 'object' || it.done) continue;
    if (!isValidDate(it.date)) continue;
    if (it.time !== null && it.time !== undefined && !isValidTime(it.time)) continue;
    if (it.time) {
      if (it.notifiedAt !== null && it.notifiedAt !== undefined) continue;
      if (localMs(it.date, it.time) <= now) (startup ? out.missed : out.timed).push(it);
    } else {
      const start = localMs(it.date, `${String(UNTIMED_START_HOUR).padStart(2, '0')}:00`);
      if (now < start) continue;
      const last = it.notifiedAt;
      if (last === null || last === undefined || last > now || now - last >= UNTIMED_REPEAT_MS) out.untimed.push(it);
    }
  }
  return out;
}

export function markNotified(items, ids, ts) {
  const set = new Set(ids);
  return items.map((it) => (set.has(it.id) ? { ...it, notifiedAt: ts } : it));
}
