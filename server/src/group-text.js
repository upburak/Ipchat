// Grup bilgi satırlarının metni (örn. "Burki, Ali'yi gruba ekledi").
// Belirtme durumu eki ünlü uyumuyla seçilir; ünlüyle biten ada kaynaştırma "y" eklenir.
//
// Güvenilir olmayan kurallar (bilinçli sınırlar):
// - Sayılarda 1000'den büyük yuvarlak sayılar (4+ sondaki sıfır: "10000", "1000000") "bin" gibi okunur ("'i");
//   milyon/milyar için ek tahmin edilmez.
// - Yabancı kökenli adlarda (örn. "Michael") ve ünlüsüz adlarda ("xyz") ek yazımdan kestirilemez; son ünlüye göre seçilir.
// - Şapkalı "â" art ünlü sayılır ("Nâzım'ı"); "Kâmil'i" gibi ince okunan sözcükler harf tabanlı kuralla tutmaz.

export const GROUP_NAME_MAX = 60;
export const DISPLAY_NAME_MAX = 40;

// Denetim (Cc) ve biçim (Cf: sıfır genişlik, yön değiştirme/izolasyon) karakterleri ile satır/paragraf ayırıcıları.
// Ayrıca "boş görünen" dolgu karakterleri (Hangul dolgu U+3164/U+115F/U+1160/U+FFA0, Braille boşluk U+2800):
// adı görünmez yapıp başkasının adını taklit etmekte kullanılabilir. ZWJ (U+200D) Cf sınıfındadır, burada ayrıca dokunulmaz.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u3164\u2800\u115F\u1160\uFFA0]/gu;

// Önce görünmez karakterleri at, SONRA kırp (boşluk kontrolü bundan sonra yapılır).
export function cleanGroupName(raw) {
  return String(raw).replace(INVISIBLE, '').trim();
}

// Bilgi satırında gösterilecek kullanıcı adı: temiz ve en çok 40 karakter (üç nokta dahil).
export function displayName(raw) {
  const clean = cleanGroupName(raw);
  if (!clean) return '?';
  const chars = [...clean];
  return chars.length > DISPLAY_NAME_MAX ? `${chars.slice(0, DISPLAY_NAME_MAX - 1).join('')}\u2026` : clean;
}

const VOWEL_SUFFIX = {
  a: 'ı', ı: 'ı', â: 'ı', A: 'ı', I: 'ı', Â: 'ı',
  e: 'i', i: 'i', é: 'i', ê: 'i', î: 'i', E: 'i', İ: 'i', É: 'i', Ê: 'i', Î: 'i',
  o: 'u', u: 'u', ô: 'u', û: 'u', O: 'u', U: 'u', Ô: 'u', Û: 'u',
  ö: 'ü', ü: 'ü', Ö: 'ü', Ü: 'ü',
};
// Rakamla biten adda ek, sayının okunuşuna göre seçilir ("x123'ü": üç, "sinif2'yi": iki). "y": ünlüyle biten okunuş.
const ONES = { 1: 'i', 2: 'yi', 3: 'ü', 4: 'ü', 5: 'i', 6: 'yı', 7: 'yi', 8: 'i', 9: 'u' };
// Son sıfırsız rakam onlar basamağındaysa (10, 20, ...): on, yirmi, otuz, kırk, elli, altmış, yetmiş, seksen, doksan.
const TENS = { 1: 'u', 2: 'yi', 3: 'u', 4: 'ı', 5: 'yi', 6: 'ı', 7: 'i', 8: 'i', 9: 'ı' };

function numberSuffix(run) {
  const trimmed = run.replace(/0+$/, '');
  if (!trimmed) return 'ı'; // sıfır
  const zeros = run.length - trimmed.length;
  const d = trimmed[trimmed.length - 1];
  if (zeros === 0) return ONES[d];
  if (zeros === 1) return TENS[d];
  if (zeros === 2) return 'ü'; // yüz
  return 'i'; // bin (ve daha büyükler için tahmin)
}

// Ek, kesme işaretinden sonraki kısım ("yi", "ı", ...).
function suffixFor(name) {
  const text = name.normalize('NFC');
  const core = text.replace(/[^\p{L}\p{N}]+$/u, ''); // sondaki noktalama/simgeler atlanır
  const digits = /[0-9]+$/.exec(core);
  if (digits) return numberSuffix(digits[0]);
  const chars = [...core];
  const last = chars[chars.length - 1];
  let vowel = null;
  for (let i = chars.length - 1; i >= 0; i--) {
    if (chars[i] in VOWEL_SUFFIX) {
      vowel = VOWEL_SUFFIX[chars[i]];
      break;
    }
  }
  if (!vowel) return 'i'; // ünlüsüz ad (örn. "xyz"): tahmin edilemez, en yaygın biçim
  return `${last in VOWEL_SUFFIX ? 'y' : ''}${vowel}`;
}

export function accusative(name) {
  return `${name}'${suffixFor(name)}`;
}

const MAX_LISTED = 10;

export function addedText(actorName, rawNames) {
  const actor = displayName(actorName);
  const names = rawNames.map(displayName);
  if (names.length > MAX_LISTED) {
    const shown = names.slice(0, MAX_LISTED).join(', ');
    return `${actor}, ${shown} ve ${names.length - MAX_LISTED} kişiyi daha gruba ekledi`;
  }
  // Ek, kısaltılmamış (ama temizlenmiş) adın sonuna göre seçilir; gösterilen ad kısaltılmış olabilir.
  const lastFull = cleanGroupName(rawNames[rawNames.length - 1]) || '?';
  const lastName = `${names[names.length - 1]}'${suffixFor(lastFull)}`;
  const list = names.length === 1 ? lastName : `${names.slice(0, -1).join(', ')} ve ${lastName}`;
  return `${actor}, ${list} gruba ekledi`;
}

export function renamedText(actor, name) {
  return `${displayName(actor)} grubun adını "${name}" yaptı`;
}

export function removedText(actorName, memberName) {
  const full = cleanGroupName(memberName) || '?';
  return `${displayName(actorName)}, ${displayName(memberName)}'${suffixFor(full)} gruptan çıkardı`;
}

export function leftText(memberName) {
  return `${displayName(memberName)} gruptan ayrıldı`;
}
