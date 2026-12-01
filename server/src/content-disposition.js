// İndirme adından güvenli bir Content-Disposition başlığı üretir.
// Saf ve asla fırlatmaz; kullanılabilir ad kalmazsa yalnızca "attachment" döner.

const MAX_CHARS = 200;
const MAX_EXT = 11; // nokta + en çok 10 karakter

// Denetim (Cc, CR/LF dahil) ve biçim karakterleri (Cf: çift yönlü denetimler, sıfır genişlik, ZWJ, etiket
// karakterleri...), satır/paragraf ayırıcıları, yol ayırıcıları, tırnak ve ters bölü atılır.
const FORBIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}/\\"]/gu;
// Eşi olmayan vekil (surrogate) karakterler encodeURIComponent'i fırlattırır; atılır.
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

function sanitize(name) {
  let s = name.replace(LONE_SURROGATE, '').replace(FORBIDDEN, '').trim();
  let chars = Array.from(s);
  if (chars.length > MAX_CHARS) {
    const dot = chars.lastIndexOf('.');
    let ext = [];
    if (dot > 0 && chars.length - dot <= MAX_EXT && !chars.slice(dot).some((c) => /\s/u.test(c))) {
      ext = chars.slice(dot);
    }
    chars = chars.slice(0, MAX_CHARS - ext.length).concat(ext);
    s = chars.join('').trim();
  }
  // Yalnızca nokta ve boşluktan oluşan ad ("..", "...") kullanılabilir değildir.
  if (s.replace(/[.\s]/g, '') === '') return '';
  return s;
}

// RFC 5987: encodeURIComponent'in bırakıp attr-char olmayan ' ( ) * karakterlerini de kodla.
const encode5987 = (s) =>
  encodeURIComponent(s).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

export function contentDisposition(name) {
  try {
    if (typeof name !== 'string') return 'attachment';
    const clean = sanitize(name);
    if (!clean) return 'attachment';
    const fallback = Array.from(clean)
      .map((c) => {
        const cp = c.codePointAt(0);
        return cp >= 0x20 && cp <= 0x7e && c !== '%' ? c : '_';
      })
      .join('');
    return `attachment; filename="${fallback}"; filename*=UTF-8''${encode5987(clean)}`;
  } catch {
    return 'attachment';
  }
}
