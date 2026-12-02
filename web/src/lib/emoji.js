// Emoji secici icin saf yardimcilar. Hicbiri firlatmaz.

export const RECENT_KEY = 'ipchat-recent-emoji';
export const RECENT_MAX = 24;
export const EMPTY_SEARCH = 'Eşleşen emoji yok.';
// Izgaradaki sutun sayisi; style.css .emoji-grid repeat(8, ...) ile ayni olmali (test denetler).
export const EMOJI_COLUMNS = 8;

// Dugme tiklamasi klavyeyle mi (Enter/Bosluk: detail 0) yoksa fareyle/dokunmayla mi (detail > 0)?
// Bilinmeyen olay fare sayilir: odak yazi kutusunda kalir, arama kutusuna calinmaz.
export function openedByKeyboard(event) {
  return Boolean(event) && typeof event === 'object' && event.detail === 0;
}

const TR_FOLD = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };

// Turkce kurallariyla kucuk harfe cevirir ve aksanlari atar: "ATEŞ" -> "ates", "IŞIK" -> "isik".
export function foldText(value) {
  if (value === null || value === undefined) return '';
  let s;
  try {
    s = String(value);
  } catch {
    return '';
  }
  return s
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşü]/g, (c) => TR_FOLD[c])
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

function isEntry(e) {
  return Boolean(e) && typeof e === 'object' && typeof e.char === 'string' && e.char && typeof e.name === 'string';
}

function keywordsOf(e) {
  return Array.isArray(e.keywords) ? e.keywords.filter((k) => typeof k === 'string') : [];
}

// Ad ve anahtar kelimelerde arar. Sorgudaki her kelime, ad/anahtar kelimelerden birinin BASINDA
// gecmeli ("ates" -> Ateş, Ateşi; Domates degil). Sira: once ilk anahtar kelimesi sorgunun ilk
// kelimesine esit olanlar ("kalp" -> once kalpler), sonra gerisi; her grupta veri sirasi korunur.
export function searchEmoji(query, data) {
  const tokens = foldText(typeof query === 'string' ? query : '').split(/\s+/).filter(Boolean);
  if (tokens.length === 0 || !Array.isArray(data)) return [];
  const primary = [];
  const rest = [];
  for (const e of data) {
    if (!isEntry(e)) continue;
    const kw = keywordsOf(e);
    const ws = foldText([e.name, ...kw].join(' ')).split(/\s+/).filter(Boolean);
    if (!tokens.every((t) => ws.some((w) => w.startsWith(t)))) continue;
    (foldText(kw[0]) === tokens[0] ? primary : rest).push(e);
  }
  return [...primary, ...rest];
}

function clampInt(v, min, max, fallback) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(v)));
}

// Konum bir vekil ciftinin (surrogate pair) ortasindaysa ciftin sonrasina tasir.
function notInsidePair(text, i) {
  if (i > 0 && i < text.length) {
    const hi = text.charCodeAt(i - 1);
    const lo = text.charCodeAt(i);
    if (hi >= 0xd800 && hi <= 0xdbff && lo >= 0xdc00 && lo <= 0xdfff) return i + 1;
  }
  return i;
}

// Emojiyi imlecin oldugu yere koyar (secili yazinin yerine); imlec emojinin hemen arkasina gelir.
// Secim yoksa/bozuksa sona eklenir. Doner: { text, caret } (caret UTF-16 birimiyle).
export function insertAtCursor(text, selectionStart, selectionEnd, emoji) {
  const value = typeof text === 'string' ? text : '';
  const len = value.length;
  let s = clampInt(selectionStart, 0, len, len);
  let e = clampInt(selectionEnd, 0, len, s);
  if (e < s) [s, e] = [e, s];
  s = notInsidePair(value, s);
  e = Math.max(s, notInsidePair(value, e));
  if (typeof emoji !== 'string' || emoji === '') return { text: value, caret: e };
  return { text: value.slice(0, s) + emoji + value.slice(e), caret: s + emoji.length };
}

function validRecent(e) {
  return typeof e === 'string' && e.length > 0 && e.length <= 32;
}

// En son secilen en basta; tekrar yok; en cok `max`.
export function pushRecent(list, emoji, max = RECENT_MAX) {
  const prev = Array.isArray(list) ? list.filter(validRecent) : [];
  if (!validRecent(emoji)) return prev.slice(0, max);
  return [emoji, ...prev.filter((e) => e !== emoji)].slice(0, max);
}

const DEFAULT = Symbol('default');
function storageOf(storage) {
  if (storage !== DEFAULT && storage !== undefined) return storage;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

// Depolama engelli, bozuk ya da yanlis bicimliyse []. known verilirse yalnizca bilinen emojiler.
export function readRecent(storage = DEFAULT, known = null) {
  try {
    const s = storageOf(storage);
    if (!s) return [];
    const raw = s.getItem(RECENT_KEY);
    if (typeof raw !== 'string') return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out = [];
    for (const e of parsed) {
      if (!validRecent(e) || out.includes(e)) continue;
      if (known && typeof known.has === 'function' && !known.has(e)) continue;
      out.push(e);
      if (out.length >= RECENT_MAX) break;
    }
    return out;
  } catch {
    return [];
  }
}

// Basariliysa true; depolama yok ya da hata verirse false (sessiz).
export function writeRecent(list, storage = DEFAULT) {
  try {
    const s = storageOf(storage);
    if (!s) return false;
    s.setItem(RECENT_KEY, JSON.stringify(pushRecent(list, null)));
    return true;
  } catch {
    return false;
  }
}

const KEYS = new Set(['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End']);

// Izgara icinde ok tuslari: satir sonunda/basinda durur (sarmaz), Asagi kisa son satirda son ogeye
// gider, Home/End izgaranin ilk/son ogesi. Bos izgarada -1.
export function nextIndex(index, key, columns, total) {
  const n = clampInt(total, 0, Number.MAX_SAFE_INTEGER, 0);
  if (n === 0) return -1;
  const cols = Math.max(1, clampInt(columns, 1, n, 1));
  const i = clampInt(index, 0, n - 1, 0);
  if (!KEYS.has(key)) return i;
  const last = n - 1;
  switch (key) {
    case 'ArrowRight':
      return Math.min(last, i + 1);
    case 'ArrowLeft':
      return Math.max(0, i - 1);
    case 'ArrowDown':
      return Math.floor(i / cols) < Math.floor(last / cols) ? Math.min(last, i + cols) : i;
    case 'ArrowUp':
      return i - cols >= 0 ? i - cols : i;
    case 'Home':
      return 0;
    default:
      return last;
  }
}
