// Resim goruntuleyici (tasarim §7.8) icin saf yardimcilar. Hicbiri firlatmaz.

// Tab ile odak dongusu: index su anki odak (-1: disarida), count odaklanabilir oge sayisi.
// Doner: odaklanacak oge, gecersiz girdide -1.
export function cycleFocus(index, count, backwards) {
  if (!Number.isInteger(count) || count < 1 || !Number.isInteger(index)) return -1;
  if (index < 0 || index >= count) return backwards ? count - 1 : 0;
  return backwards ? (index - 1 + count) % count : (index + 1) % count;
}

// Indirme adresi: ?name= ile ozgun ad (sunucu temizleyip Content-Disposition'a koyar).
export function downloadUrl(serverUrl, fileUrl, name) {
  const base = `${typeof serverUrl === 'string' ? serverUrl : ''}${typeof fileUrl === 'string' ? fileUrl : ''}`;
  return typeof name === 'string' && name ? `${base}?name=${encodeURIComponent(name)}` : base;
}

export function viewerLabel(name) {
  return typeof name === 'string' && name ? `Resmi büyüt: ${name}` : 'Resmi büyüt';
}

// Dosya kartinin ve goruntuleyicinin indirme baglantisi nitelikleri. target="_blank" KULLANILMAZ:
// masaustunde yeni pencere istegi sistem tarayicisina gider; o UA'siz oldugu icin sunucu 403 verir
// ve kendinden imzali sertifikayi tanimaz. `download` ise ayni oturumda (UA + sertifika karari) indirir.
export function downloadLinkProps(href, name) {
  return { href, download: typeof name === 'string' ? name : '' };
}
