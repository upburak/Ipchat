// Birden cok dosya secilince sirayla gonderim (tasarim §7.7) icin saf yardimcilar.
// Hicbiri firlatmaz; bozuk girdi bos/guvenli sonuca doner. Sira durumu degismez
// (immutable) bir nesnedir: { files, next, cancelled }. `next`, sirada baslatilacak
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
  return { files: toArray(files).filter(isFileLike), next: 0, cancelled: false };
}

function valid(q) {
  return Boolean(q) && typeof q === 'object' && Array.isArray(q.files) && isCount(q.next) && q.next >= 0;
}

// Siradaki dosyayi verir ve sirayi bir ilerletir. Iptal edilmis ya da bitmis sirada item null.
export function takeNext(q) {
  if (!valid(q) || q.cancelled || q.next >= q.files.length) return { item: null, queue: q };
  const item = { file: q.files[q.next], position: q.next + 1, total: q.files.length };
  return { item, queue: { ...q, next: q.next + 1 } };
}

export function cancelQueue(q) {
  if (!valid(q)) return q;
  return { ...q, cancelled: true };
}

// Hic baslamamis (gonderilmeyecek) dosya sayisi.
export function notStartedCount(q) {
  if (!valid(q)) return 0;
  return Math.max(0, q.files.length - q.next);
}

export function notSentNotice(count) {
  if (!isCount(count) || count < 1) return '';
  return `${count} dosya gönderilmedi (sohbetten çıkıldı).`;
}

// Bildirimde dosya adi: cok uzunsa kisaltilir.
export function shortName(name) {
  if (typeof name !== 'string' || !name) return 'Dosya';
  return name.length > 60 ? `${name.slice(0, 57)}…` : name;
}

// Secimde reddedilen dosyalar icin tek satir (ad(lar) + neden).
export function rejectedNotice(rejected) {
  const list = Array.isArray(rejected) ? rejected.filter((r) => r && typeof r === 'object') : [];
  if (list.length === 0) return '';
  const errors = new Set(list.map((r) => r.error));
  if (errors.size === 1) {
    return `${list.map((r) => shortName(r.name)).join(', ')} gönderilemedi: ${list[0].error}`;
  }
  return list.map((r) => `${shortName(r.name)} gönderilemedi: ${r.error}`).join('; ');
}
