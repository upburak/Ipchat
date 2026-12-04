// Eski dosyaların onaylı temizliği (tasarım 2026-12-03-dosya-temizligi-design.md) için saf yardimcilar.
// Hicbiri firlatmaz: bozuk girdi bos/guvenli bir sonuca doner. Isletim sistemi bildirimi, okunmamis sayisi,
// rozet ve sayfa basligi BURADAN etkilenmez (temizlik teklifi mesaj degildir).
import { formatSize } from './files.js';

export const CLEANED_NOTE = 'Dosya temizlendi';
export const SKIPPED_NOTE = 'Dosya hâlâ kullanımda, silinmedi.';
export const REMIND_MS = 7 * 24 * 3600 * 1000; // "Simdi degil" sonrasi banner 7 gunde bir yeniden hatirlatir
const KEEP_MS = 30 * 24 * 3600 * 1000;
const LS_KEY = 'ipchat-cleanup-dismissed';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const count = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

export function bannerText(p) {
  const n = count(p?.fileCount);
  const size = formatSize(p?.totalBytes);
  return `3 aydan eski ${n} dosya${size ? ` (${size})` : ''} temizlenecek. Tüm taraflar onaylayınca silinir.`;
}

export function waitingText(p) {
  return `Diğer tarafların onayı bekleniyor (${count(p?.approvedCount)}/${count(p?.requiredCount)})`;
}

const isOpen = (p) => isObj(p) && p.status === 'open' && Number.isInteger(p.id);

// Aktif sohbete (tur + karsidaki kisi/grup kimligi) ait ACIK teklif.
export function proposalFor(list, conversation) {
  if (!Array.isArray(list) || !isObj(conversation)) return null;
  return list.find((p) => isOpen(p) && p.peerType === conversation.type && p.peerId === conversation.id) || null;
}

// Kisi/grup satirindaki "Temizlik onayi" etiketi: acik teklif var ve ben henuz onaylamadim.
export function hasPendingTag(list, type, id) {
  return Array.isArray(list) && list.some((p) => isOpen(p) && p.peerType === type && p.peerId === id && !p.approvedByMe);
}

// cleanup:updated gorunumu: acik ise eklenir/guncellenir, kapandiysa (approved/done) listeden cikar.
export function upsertProposal(list, view) {
  const base = Array.isArray(list) ? list : [];
  if (!isObj(view) || !Number.isInteger(view.id)) return base;
  const rest = base.filter((p) => !(isObj(p) && p.id === view.id));
  if (view.status !== 'open') return rest.length === base.length ? base : rest;
  return [...rest, view].sort((a, b) => a.id - b.id);
}

// Teklif 'skipped' oldu (teklif sonrasi ayni dosya yeniden iletildi, silinmedi): konusmada gosterilecek kisa bilgi.
// Bildirim/okunmamis/rozet uretmez; yalnizca banner alaninda bir satirdir.
export function noticeForUpdate(view) {
  if (!isObj(view) || !Number.isInteger(view.id) || view.status !== 'skipped') return null;
  return { id: view.id, peerType: view.peerType, peerId: view.peerId, text: SKIPPED_NOTE };
}

// cleanup:list yaniti (anlik goruntu) ile arada gelen cleanup:updated olaylarini birlestirir: istek baslarken sayac
// startSeq idi; sonrasinda guncellenen teklifler (lastById[id] > startSeq) icin MEVCUT durum kazanir, gec gelen eski
// liste daha yeni bir guncellemeyi ezmez. Kapali satirlar listeye girmez.
export function mergeSnapshot(current, snapshot, lastById, startSeq) {
  const last = isObj(lastById) ? lastById : {};
  const newer = (id) => typeof last[id] === 'number' && last[id] > startSeq;
  const fromSnapshot = (Array.isArray(snapshot) ? snapshot : []).filter((p) => isOpen(p) && !newer(p.id));
  const kept = (Array.isArray(current) ? current : []).filter((p) => isOpen(p) && newer(p.id));
  return [...fromSnapshot, ...kept].sort((a, b) => a.id - b.id);
}

// Banner gorunur mu? Onayladiysam hep ("bekleniyor"); onaylamadiysam "Simdi degil"den sonra REMIND_MS gizlenir.
// Bozuk ya da gelecek tarihli kayit gizleme sayilmaz (guvenli taraf: goster).
export function shouldShowBanner(p, dismissals, nowMs) {
  if (!isOpen(p)) return false;
  if (p.approvedByMe) return true;
  const at = isObj(dismissals) ? dismissals[p.id] : undefined;
  if (typeof at !== 'number' || !Number.isFinite(at) || at > nowMs) return true;
  return nowMs - at >= REMIND_MS;
}

export function dismissProposal(dismissals, id, nowMs) {
  const next = {};
  for (const [k, v] of Object.entries(isObj(dismissals) ? dismissals : {})) {
    if (typeof v === 'number' && nowMs - v < KEEP_MS) next[k] = v;
  }
  next[id] = nowMs;
  return next;
}

// localStorage: erisim bile atabilir; bos sonuc/sessiz gecme ile calisir (yalnizca kisisel kolaylik).
export function readDismissals(storage) {
  try {
    const parsed = JSON.parse(storage?.getItem?.(LS_KEY) || '{}');
    return isObj(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function writeDismissals(storage, dismissals) {
  try {
    storage?.setItem?.(LS_KEY, JSON.stringify(dismissals));
  } catch {
    /* kalici olmaz */
  }
}

export function isCleaned(message) {
  return isObj(message) && Boolean(message.file_cleaned_at);
}

// cleanup:done: ilgili mesajlari (tum sohbetlerde) temizlenmis isaretler. Degisiklik yoksa AYNI nesne doner.
export function markCleaned(messagesByKey, ids, at) {
  if (!isObj(messagesByKey) || !Array.isArray(ids) || ids.length === 0) return messagesByKey;
  const set = new Set(ids);
  let changed = false;
  const next = {};
  for (const [key, list] of Object.entries(messagesByKey)) {
    if (!Array.isArray(list) || !list.some((m) => m && set.has(m.id) && !m.file_cleaned_at)) {
      next[key] = list;
      continue;
    }
    changed = true;
    next[key] = list.map((m) => (m && set.has(m.id) && !m.file_cleaned_at ? { ...m, file_cleaned_at: String(at) } : m));
  }
  return changed ? next : messagesByKey;
}

// ---- yonetici ("Dosya temizligi" bolumu) ----
export function summaryLines(s) {
  if (!isObj(s)) return [];
  const orphans = isObj(s.orphans) ? s.orphans : { count: 0, bytes: 0 };
  return [
    ['Bekleyen teklif', String(count(s.openCount))],
    ['Geri kazanılacak', formatSize(count(s.reclaimBytes)) || '0 B'],
    ['Yükleme klasörü', formatSize(count(s.uploadsBytes)) || '0 B'],
    ['Sahipsiz dosya', `${count(orphans.count)} (${formatSize(count(orphans.bytes)) || '0 B'})`],
  ];
}

export function waitingNames(people) {
  if (!Array.isArray(people)) return '';
  return people
    .filter(isObj)
    .map((u) => u.displayName || u.username || '')
    .filter(Boolean)
    .join(', ');
}

export function orphanText(orphans) {
  const n = count(orphans?.count);
  if (n === 0) return 'Silinecek sahipsiz dosya yok (yalnızca 7 günden eski ve hiçbir mesajda görünmeyen dosyalar sayılır; daha yeni dosyalar bekletilir).';
  return `Hiçbir mesajın göstermediği, 7 günden eski ${n} dosya (${formatSize(count(orphans.bytes)) || '0 B'}) var.`;
}
