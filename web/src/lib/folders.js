// Ortak klasorler (tasarim 2026-12-09) icin saf yardimcilar. Hicbiri firlatmaz.
import { dayLabel, messageTime } from './format.js';
import { displayNameOf } from './profile.js';

export const LEVEL_LABELS = { read: 'Okuma', write: 'Okuma ve yazma', full: 'Tam yetki' };
export const EVERYONE = 0;

// PC klasörü etiketi (sunucu klasöründe bos): "PC: ad" ve kapaliysa "· cevrimdisi".
export function hostLabel(folder) {
  const h = folder?.host;
  if (!h) return '';
  return `PC: ${h.name}${h.online ? '' : ' · çevrimdışı'}`;
}

export function canUpload(level) {
  return level === 'write' || level === 'full';
}

// write: yalnizca kendi biraktigi; full: hepsi; read/yok: hicbiri. Sunucu yine de denetler.
export function canDeleteFile(level, file, myId) {
  if (level === 'full') return true;
  return level === 'write' && Boolean(file) && myId != null && file.ownerId === myId;
}

// Sunucu zamani SQLite UTC dizesi ya da ISO olabilir; cozulemezse bos doner.
export function whenText(at) {
  const day = dayLabel(at);
  if (day) return `${day} ${messageTime(at)}`;
  const date = typeof at === 'string' || typeof at === 'number' ? new Date(at) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString('tr-TR') : '';
}

const OK_TEXT = {
  listeleme: (f) => `"${f}" klasörünün dosya listesine baktı`,
  indirme: (f, n) => `"${f}" klasöründen ${n} dosyasını indirdi`,
  birakma: (f, n) => `"${f}" klasörüne ${n} dosyasını bıraktı`,
  silme: (f, n) => `"${f}" klasöründen ${n} dosyasını sildi`,
  'uzerine-yazma': (f, n) => `"${f}" klasöründeki ${n} dosyasının üzerine yazdı`,
};
const ACTION_NOUN = {
  listeleme: 'listeleme',
  indirme: 'indirme',
  birakma: 'bırakma',
  silme: 'silme',
  'uzerine-yazma': 'üzerine yazma',
};

// Kayit satirini Turkce tek cumleye cevirir.
export function describeLog(entry) {
  if (!entry || typeof entry !== 'object') return '';
  const who = entry.username || 'Bir kullanıcı';
  const folder = entry.folderName || 'silinmiş klasör';
  const file = entry.fileName || 'bir';
  if (entry.result === 'basarili' && OK_TEXT[entry.action]) {
    return `${who}, ${OK_TEXT[entry.action](folder, file)}`;
  }
  const noun = ACTION_NOUN[entry.action] || String(entry.action || 'işlem');
  const word = entry.result === 'reddedildi' ? 'reddedildi' : 'başarısız';
  const target = entry.fileName ? `"${folder}" / ${entry.fileName}` : `"${folder}"`;
  return `${who}, ${target}: ${noun} ${word}${entry.reason ? `: ${entry.reason}` : ''}`;
}

// Yonetici erisim tablosu satirlari: once "Herkes", sonra kisiler (ada gore).
// access: [{ userId, level }], users: adminListUsers yaniti. level null = erisim yok.
export function accessRows(access, users) {
  const byId = new Map((Array.isArray(access) ? access : []).map((e) => [e.userId, e.level]));
  const rows = (Array.isArray(users) ? users : [])
    .filter((u) => u.status === 'active' || byId.has(u.id))
    .map((u) => ({ userId: u.id, label: displayNameOf(u), level: byId.get(u.id) ?? null }))
    .sort((a, b) => a.label.localeCompare(b.label, 'tr'));
  return [{ userId: EVERYONE, label: 'Herkes', level: byId.get(EVERYONE) ?? null }, ...rows];
}

export function entriesFromRows(rows) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r.level).map((r) => ({ userId: r.userId, level: r.level }));
}

export const FOLDER_MAX_BYTES = 200 * 1024 * 1024;
export const NO_FOLDER_UPLOAD_NOTE = 'Dosya bırakmak için yazma yetkisi olan bir klasör seç.';
