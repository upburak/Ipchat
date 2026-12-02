// Birden cok dosya secilince sirayla gonderim (tasarim §7.7) icin saf yardimcilar.
// Hicbiri firlatmaz; bozuk girdi bos/guvenli sonuca doner. Sira durumu degismez
// (immutable) bir nesnedir: { files, next }. `next`, sirada baslatilacak
// ilk dosyanin yeridir; baslamis dosyalar onun gerisindedir.

import { checkFile as defaultCheck } from './files.js';

const CHECK_FAILED = 'Dosya denetlenemedi';

function toArray(files) {
  if (Array.isArray(files)) return files;
  if (files && typeof files === 'object' && Number.isInteger(files.length) && files.length >= 0) {
    return Array.from({ length: files.length }, (_, i) => files[i]);
  }
  return [];
}

const isFileLike = (x) => Boolean(x) && typeof x === 'object';

// Secilen dosyalari (secilme sirasiyla) siraya girecekler ve reddedilenler olarak ayirir.
export function planQueue(files, { checkFile = defaultCheck } = {}) {
  const accepted = [];
  const rejected = [];
  for (const file of toArray(files)) {
    if (!isFileLike(file)) continue;
    let result;
    try {
      result = typeof checkFile === 'function' ? checkFile(file) : defaultCheck(file);
    } catch {
      result = { ok: false, error: CHECK_FAILED };
    }
    if (result && result.ok === true) accepted.push(file);
    else {
      const error = result && typeof result.error === 'string' && result.error ? result.error : CHECK_FAILED;
      rejected.push({ name: typeof file.name === 'string' ? file.name : '', error });
    }
  }
  return { accepted, rejected };
}

const isCount = (n) => typeof n === 'number' && Number.isInteger(n);

// position 1 tabanlidir: queueLabel(2, 3) === '2/3'. Tek dosyada sira gosterilmez.
export function queueLabel(position, total) {
  if (!isCount(position) || !isCount(total) || total < 2) return '';
  if (position < 1 || position > total) return '';
  return `${position}/${total}`;
}

// Unlem isareti yalnizca bir seferde iki ya da daha cok dosya secildiginde.
export function showQueueHint(selectedCount) {
  return isCount(selectedCount) && selectedCount >= 2;
}

export function createQueue(files) {
  return { files: toArray(files).filter(isFileLike), next: 0 };
}

function valid(q) {
  return Boolean(q) && typeof q === 'object' && Array.isArray(q.files) && isCount(q.next) && q.next >= 0;
}

// Siradaki dosyayi verir ve sirayi bir ilerletir. Bitmis sirada item null.
export function takeNext(q) {
  if (!valid(q) || q.next >= q.files.length) return { item: null, queue: q };
  const item = { file: q.files[q.next], position: q.next + 1, total: q.files.length };
  return { item, queue: { ...q, next: q.next + 1 } };
}

// Bir dosyanin sonucundan sonra sira ne yapar? outcome: 'ok' | 'failed' | 'aborted' |
// 'session' | 'disconnected'. Iptal ('aborted') yalnizca o dosyayi durdurur, sira surer
// (karar: kullanici, 2 Aralik, gercek denemeden sonra). Yalnizca baglanti kopmasi sirayi
// durdurur; baslamamis dosya sayisi bildirim icin doner. Oturum degisimi dongunun basinda yakalanir.
export function queueStep(q, outcome) {
  if (outcome === 'disconnected') return { stop: true, notSent: notStartedCount(q), reason: 'connection' };
  return { stop: false, notSent: 0, reason: '' };
}

// Hic baslamamis (gonderilmeyecek) dosya sayisi.
export function notStartedCount(q) {
  if (!valid(q)) return 0;
  return Math.max(0, q.files.length - q.next);
}

// reason: 'left' (sohbetten cikildi, varsayilan) | 'connection' (baglanti koptu)
export function notSentNotice(count, reason = 'left') {
  if (!isCount(count) || count < 1) return '';
  const why = reason === 'connection' ? 'bağlantı koptu' : 'sohbetten çıkıldı';
  return `${count} dosya gönderilmedi (${why}).`;
}

// Bildirimde dosya adi: cok uzunsa kisaltilir.
export function shortName(name) {
  if (typeof name !== 'string' || !name) return 'Dosya';
  return name.length > 60 ? `${name.slice(0, 57)}…` : name;
}

const MAX_NAMES = 3;

// Secimde reddedilen dosyalar icin tek satir (en cok 3 ad, kalani "ve N dosya daha").
export function rejectedNotice(rejected) {
  const list = Array.isArray(rejected) ? rejected.filter((r) => r && typeof r === 'object') : [];
  if (list.length === 0) return '';
  const shown = list.slice(0, MAX_NAMES);
  const more = list.length - shown.length;
  const errors = new Set(list.map((r) => r.error));
  if (errors.size === 1) {
    const names = shown.map((r) => shortName(r.name)).join(', ');
    return `${names}${more > 0 ? ` ve ${more} dosya daha` : ''} gönderilemedi: ${list[0].error}`;
  }
  const parts = shown.map((r) => `${shortName(r.name)} gönderilemedi: ${r.error}`);
  if (more > 0) parts.push(`ve ${more} dosya daha gönderilemedi`);
  return parts.join('; ');
}

// Hata/bilgi satiri listesine ekler: ayni tur ve metin ust uste dizilmez (eskisi kalkar,
// yenisi sona gelir); en cok `max` satir.
export function addNotice(list, notice, max) {
  const cur = Array.isArray(list) ? list : [];
  if (!notice || typeof notice !== 'object' || typeof notice.text !== 'string' || !notice.text) return cur;
  const limit = isCount(max) && max > 0 ? max : 1;
  return [...cur.filter((n) => !(n && n.type === notice.type && n.text === notice.text)), notice].slice(-limit);
}

const CANCEL_GUARD_MS = 500;

// Iptal'e cift tiklanirsa ikinci tiklama, ayni yerde beliren SIRADAKI dosyanin Iptal'ine
// denk gelir. last: { id, at } (son kabul edilen iptal) | null. Baska dosya icin 500 ms
// icinde gelen iptal yok sayilir; bilincli ikinci iptal biraz sonra calisir.
export function shouldAcceptCancel(last, id, now) {
  if (!last || typeof last !== 'object' || !Number.isFinite(last.at) || !Number.isFinite(now)) return true;
  if (last.id === id) return true;
  return now - last.at >= CANCEL_GUARD_MS;
}
