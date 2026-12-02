// Grup bilgi satırlarının metni (örn. "Burki, Ali'yi gruba ekledi").
// Belirtme durumu eki ünlü uyumuyla seçilir; ünlüyle biten ada kaynaştırma "y" eklenir.

const VOWEL_SUFFIX = {
  a: 'ı', ı: 'ı', A: 'ı', I: 'ı',
  e: 'i', i: 'i', E: 'i', İ: 'i',
  o: 'u', u: 'u', O: 'u', U: 'u',
  ö: 'ü', ü: 'ü', Ö: 'ü', Ü: 'ü',
};
// Rakamla biten adda ek, son rakamın okunuşuna göre seçilir ("x123'ü": üç'ü, "sinif2'yi": iki'yi).
const DIGIT_SUFFIX = { 0: 'ı', 1: 'i', 2: 'yi', 3: 'ü', 4: 'ü', 5: 'i', 6: 'yı', 7: 'yi', 8: 'i', 9: 'u' };

export function accusative(name) {
  const chars = [...name];
  const last = chars[chars.length - 1];
  if (last !== undefined && last in DIGIT_SUFFIX) return `${name}'${DIGIT_SUFFIX[last]}`;
  let vowel = null;
  for (let i = chars.length - 1; i >= 0; i--) {
    if (chars[i] in VOWEL_SUFFIX) {
      vowel = VOWEL_SUFFIX[chars[i]];
      break;
    }
  }
  if (!vowel) return `${name}'i`; // ünlüsüz ad (örn. "xyz"): tahmin edilemez, en yaygın biçim
  const endsWithVowel = last in VOWEL_SUFFIX;
  return `${name}'${endsWithVowel ? 'y' : ''}${vowel}`;
}

const MAX_LISTED = 10;

export function addedText(actor, names) {
  if (names.length > MAX_LISTED) {
    const shown = names.slice(0, MAX_LISTED).join(', ');
    return `${actor}, ${shown} ve ${names.length - MAX_LISTED} kişiyi daha gruba ekledi`;
  }
  const lastName = accusative(names[names.length - 1]);
  const list = names.length === 1 ? lastName : `${names.slice(0, -1).join(', ')} ve ${lastName}`;
  return `${actor}, ${list} gruba ekledi`;
}

export function renamedText(actor, name) {
  return `${actor} grubun adını "${name}" yaptı`;
}
