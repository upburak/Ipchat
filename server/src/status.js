// Kullanıcı durumu (tasarım 2026-12-09-kullanici-durumu-ve-bildirim-anahtari-design.md).
// Saklanan: status_key/status_text/status_day (yerel gün); etkin durum okumada hesaplanır.
import { db } from './db.js';
import { cleanGroupName } from './group-text.js';
import { ProfileError } from './profile.js';

export const STATUS_KEYS = ['cevrimici', 'okulda', 'derste', 'toplantida', 'disarida', 'mesgul'];
export const STATUS_TEXT_MAX = 40;
export const DEFAULT_STATUS = { statusKey: 'cevrimici', statusText: '' };

// Sunucunun yerel günü, YYYY-MM-DD.
export function localDay(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

// Saf: saklı alanlardan etkin durum. Gün bugüne eşit değilse varsayılan.
export function effectiveStatus(row, today = localDay()) {
  if (!row || !row.status_key || row.status_day !== today) return { ...DEFAULT_STATUS };
  return { statusKey: row.status_key, statusText: row.status_text ?? '' };
}

export function statusOf(userId, today = localDay()) {
  const r = db
    .prepare("SELECT status_key, status_text, status_day FROM users WHERE id = ? AND status != 'deleted'")
    .get(userId);
  return r ? effectiveStatus(r, today) : null;
}

export function setStatus(userId, body, today = localDay()) {
  const key = body?.key;
  if (!STATUS_KEYS.includes(key)) throw new ProfileError(400, 'Bu durum seçilemedi. Listeden başka bir durum seç.');
  let text = '';
  if (body.text !== undefined && body.text !== null) {
    if (typeof body.text !== 'string') throw new ProfileError(400, 'Yazı metin olmalı');
    text = cleanGroupName(body.text);
    if ([...text].length > STATUS_TEXT_MAX) throw new ProfileError(400, `Yazı en çok ${STATUS_TEXT_MAX} karakter olabilir`);
  }
  if (!statusOf(userId, today)) throw new ProfileError(404, 'Kullanıcı bulunamadı');
  if (key === 'cevrimici') {
    db.prepare('UPDATE users SET status_key = NULL, status_text = NULL, status_day = NULL WHERE id = ?').run(userId);
  } else {
    db.prepare('UPDATE users SET status_key = ?, status_text = ?, status_day = ? WHERE id = ?')
      .run(key, text || null, today, userId);
  }
  return statusOf(userId, today);
}

// Eski güne ait saklı durumları temizler; değişenlerin kimliklerini döndürür.
export function clearStaleStatuses(today = localDay()) {
  const ids = db
    .prepare("SELECT id FROM users WHERE status_key IS NOT NULL AND (status_day IS NULL OR status_day != ?) AND status != 'deleted'")
    .all(today)
    .map((r) => r.id);
  const clear = db.prepare('UPDATE users SET status_key = NULL, status_text = NULL, status_day = NULL WHERE id = ?');
  for (const id of ids) clear.run(id);
  return ids;
}

export function broadcastStatus(io, userId, today = localDay()) {
  const s = statusOf(userId, today);
  if (s) io?.emit?.('user:status', { userId, ...s });
}

// Gece yarısında temizle ve yay; zamanlayıcı süreci açık tutmaz. Döndürülen işlev durdurur.
export function startMidnightTimer(io, now = () => new Date()) {
  let timer;
  const schedule = () => {
    const n = now();
    const next = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 1);
    timer = setTimeout(() => {
      for (const id of clearStaleStatuses(localDay(now()))) broadcastStatus(io, id, localDay(now()));
      schedule();
    }, Math.max(1000, next - n));
    timer.unref();
  };
  schedule();
  return () => clearTimeout(timer);
}
