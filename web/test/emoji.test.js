import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  EMOJI_COLUMNS,
  openedByKeyboard,
  foldText,
  insertAtCursor,
  nextIndex,
  pushRecent,
  readRecent,
  RECENT_KEY,
  RECENT_MAX,
  searchEmoji,
  writeRecent,
} from '../src/lib/emoji.js';
import { ALL_EMOJI, CATEGORIES } from '../src/lib/emoji-data.js';

const SAMPLE = [
  { char: '😀', name: 'Sırıtan yüz', keywords: ['gülen', 'mutlu'] },
  { char: '❤️', name: 'Kırmızı kalp', keywords: ['kalp', 'aşk', 'sevgi'] },
  { char: '🔥', name: 'Ateş', keywords: ['alev', 'yangın'] },
  { char: '💔', name: 'Kırık kalp', keywords: ['üzgün'] },
  { char: '🐱', name: 'Kedi yüzü', keywords: ['kedi'] },
  { char: '🙈', name: 'Görmeyen maymun', keywords: ['utanma'] },
];

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
}
const throwing = {
  getItem() {
    throw new Error('SecurityError');
  },
  setItem() {
    throw new Error('QuotaExceededError');
  },
};

// ------------------------------------------------------------------ foldText

test('foldText lowercases Turkish-aware and strips Turkish diacritics', () => {
  assert.equal(foldText('GÜLEN'), 'gulen');
  assert.equal(foldText('Ateş'), 'ates');
  assert.equal(foldText('IŞIK'), 'isik'); // tr: I -> ı -> i
  assert.equal(foldText('İpek'), 'ipek');
  assert.equal(foldText('çöğüş'), 'cogus');
  assert.equal(foldText('Café'), 'cafe');
  assert.equal(foldText(null), '');
  assert.equal(foldText(42), '42');
});

// --------------------------------------------------------------- searchEmoji

test('searchEmoji matches name and keywords, case and diacritic insensitive', () => {
  assert.deepEqual(searchEmoji('kalp', SAMPLE).map((e) => e.char), ['❤️', '💔']);
  assert.deepEqual(searchEmoji('KALP', SAMPLE).map((e) => e.char), ['❤️', '💔']);
  assert.deepEqual(searchEmoji('gulen', SAMPLE).map((e) => e.char), ['😀']);
  assert.deepEqual(searchEmoji('gülen', SAMPLE).map((e) => e.char), ['😀']);
  assert.deepEqual(searchEmoji('ates', SAMPLE).map((e) => e.char), ['🔥']);
  assert.deepEqual(searchEmoji('ATEŞ', SAMPLE).map((e) => e.char), ['🔥']);
  assert.deepEqual(searchEmoji('kedi', SAMPLE).map((e) => e.char), ['🐱']);
});

test('searchEmoji: every query word must start a word; primary keyword first, order otherwise stable', () => {
  assert.deepEqual(searchEmoji('kırık kalp', SAMPLE).map((e) => e.char), ['💔']);
  assert.deepEqual(searchEmoji('kalp yok', SAMPLE), []);
  // Kelime basi eslesir, kelime ici eslesmez: "ates" Domates'i getirmez, "kal" kalp'i getirir
  const withTomato = [{ char: '🍅', name: 'Domates', keywords: ['sebze'] }, ...SAMPLE];
  assert.deepEqual(searchEmoji('ates', withTomato).map((e) => e.char), ['🔥']);
  assert.deepEqual(searchEmoji('an', SAMPLE), []);
  assert.deepEqual(searchEmoji('kal', SAMPLE).map((e) => e.char), ['❤️', '💔']);
  // Ilk anahtar kelimesi sorguya esit olan one gecer (veri sirasindan bagimsiz)
  const hearts = [
    { char: '🥰', name: 'Kalplerle gülümseyen yüz', keywords: ['aşk', 'kalp'] },
    { char: '❤️', name: 'Kırmızı kalp', keywords: ['kalp'] },
  ];
  assert.deepEqual(searchEmoji('kalp', hearts).map((e) => e.char), ['❤️', '🥰']);
  assert.equal(searchEmoji('ma', SAMPLE)[0].char, '🙈');
});

test('searchEmoji returns [] for empty/blank/invalid input and never throws', () => {
  assert.deepEqual(searchEmoji('', SAMPLE), []);
  assert.deepEqual(searchEmoji('   ', SAMPLE), []);
  assert.deepEqual(searchEmoji(null, SAMPLE), []);
  assert.deepEqual(searchEmoji('kalp', null), []);
  assert.deepEqual(searchEmoji('kalp', [null, 5, { char: '😀' }, { name: 'x' }]), []);
  assert.doesNotThrow(() => searchEmoji({ toString: 1 }, SAMPLE));
});

// ------------------------------------------------------------ insertAtCursor

test('insertAtCursor inserts at start, middle and end and moves the caret after the emoji', () => {
  assert.deepEqual(insertAtCursor('merhaba', 0, 0, '😀'), { text: '😀merhaba', caret: 2 });
  assert.deepEqual(insertAtCursor('merhaba', 3, 3, '😀'), { text: 'mer😀haba', caret: 5 });
  assert.deepEqual(insertAtCursor('merhaba', 7, 7, '😀'), { text: 'merhaba😀', caret: 9 });
});

test('insertAtCursor replaces the selection', () => {
  assert.deepEqual(insertAtCursor('merhaba dünya', 8, 13, '🌍'), { text: 'merhaba 🌍', caret: 10 });
  // Ters secim de dogru calisir
  assert.deepEqual(insertAtCursor('abc', 3, 1, 'X'), { text: 'aX', caret: 2 });
});

test('insertAtCursor advances caret by the emoji UTF-16 length (variation selector, ZWJ)', () => {
  assert.equal(insertAtCursor('', 0, 0, '❤️').caret, 2); // U+2764 U+FE0F
  assert.equal(insertAtCursor('', 0, 0, '👩‍🏫').caret, '👩‍🏫'.length);
  assert.equal('👩‍🏫'.length, 5);
});

test('insertAtCursor handles null, NaN and out-of-range selection (appends at end)', () => {
  assert.deepEqual(insertAtCursor('ab', null, null, '😀'), { text: 'ab😀', caret: 4 });
  assert.deepEqual(insertAtCursor('ab', NaN, undefined, '😀'), { text: 'ab😀', caret: 4 });
  assert.deepEqual(insertAtCursor('ab', 99, 120, '😀'), { text: 'ab😀', caret: 4 });
  assert.deepEqual(insertAtCursor('ab', -5, -1, '😀'), { text: '😀ab', caret: 2 });
  assert.deepEqual(insertAtCursor(null, 0, 0, '😀'), { text: '😀', caret: 2 });
  assert.deepEqual(insertAtCursor('ab', 1, 1, null), { text: 'ab', caret: 1 });
});

test('insertAtCursor never splits a surrogate pair', () => {
  // '😀' is two UTF-16 units; position 1 is inside it
  assert.deepEqual(insertAtCursor('😀', 1, 1, 'x'), { text: '😀x', caret: 3 });
  assert.deepEqual(insertAtCursor('a😀b', 0, 2, 'x'), { text: 'xb', caret: 1 });
});

// ---------------------------------------------------------------- pushRecent

test('pushRecent puts the emoji first, removes duplicates and caps the list', () => {
  assert.deepEqual(pushRecent([], '😀'), ['😀']);
  assert.deepEqual(pushRecent(['❤️', '😀', '👍'], '😀'), ['😀', '❤️', '👍']);
  const many = Array.from({ length: 30 }, (_, i) => String.fromCodePoint(0x1f600 + i));
  const out = pushRecent(many, '👍');
  assert.equal(out.length, RECENT_MAX);
  assert.equal(RECENT_MAX, 24);
  assert.equal(out[0], '👍');
  assert.deepEqual(pushRecent(['a', 'b', 'c'], 'd', 2), ['d', 'a']);
  assert.deepEqual(pushRecent(null, '😀'), ['😀']);
  assert.deepEqual(pushRecent(['😀', 5, null, ''], '👍'), ['👍', '😀']);
  assert.deepEqual(pushRecent(['😀'], ''), ['😀']);
});

// ------------------------------------------------------- readRecent/writeRecent

test('readRecent/writeRecent round trip through storage under ipchat-recent-emoji', () => {
  assert.equal(RECENT_KEY, 'ipchat-recent-emoji');
  const s = fakeStorage();
  assert.equal(writeRecent(['😀', '❤️'], s), true);
  assert.equal(s.data[RECENT_KEY], JSON.stringify(['😀', '❤️']));
  assert.deepEqual(readRecent(s), ['😀', '❤️']);
});

test('readRecent returns [] for missing, corrupt or wrong-shaped data and blocked storage', () => {
  assert.deepEqual(readRecent(fakeStorage()), []);
  assert.deepEqual(readRecent(fakeStorage({ [RECENT_KEY]: '{bozuk' })), []);
  assert.deepEqual(readRecent(fakeStorage({ [RECENT_KEY]: '"😀"' })), []);
  assert.deepEqual(readRecent(fakeStorage({ [RECENT_KEY]: '{"a":1}' })), []);
  assert.deepEqual(readRecent(throwing), []);
  assert.deepEqual(readRecent(null), []);
  assert.equal(writeRecent(['😀'], throwing), false);
  assert.equal(writeRecent(['😀'], null), false);
});

test('readRecent drops non-strings, duplicates, unknown emoji and caps the length', () => {
  const s = fakeStorage({ [RECENT_KEY]: JSON.stringify(['😀', 3, '😀', '', 'kötü', '❤️']) });
  assert.deepEqual(readRecent(s, new Set(['😀', '❤️'])), ['😀', '❤️']);
  const long = fakeStorage({ [RECENT_KEY]: JSON.stringify(Array.from({ length: 40 }, (_, i) => `e${i}`)) });
  assert.equal(readRecent(long).length, RECENT_MAX);
});

test('readRecent/writeRecent default to globalThis.localStorage and survive a throwing getter', () => {
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError');
      },
    });
    assert.deepEqual(readRecent(), []);
    assert.equal(writeRecent(['😀']), false);
  } finally {
    if (desc) Object.defineProperty(globalThis, 'localStorage', desc);
    else delete globalThis.localStorage;
  }
});

// ----------------------------------------------------------------- nextIndex

test('nextIndex moves within an 8-column grid and clamps at the edges', () => {
  // 20 items: rows 0-7, 8-15, 16-19
  assert.equal(nextIndex(0, 'ArrowRight', 8, 20), 1);
  assert.equal(nextIndex(19, 'ArrowRight', 8, 20), 19);
  assert.equal(nextIndex(0, 'ArrowLeft', 8, 20), 0);
  assert.equal(nextIndex(9, 'ArrowLeft', 8, 20), 8);
  assert.equal(nextIndex(3, 'ArrowDown', 8, 20), 11);
  assert.equal(nextIndex(12, 'ArrowDown', 8, 20), 19); // short last row: goes to the last item
  assert.equal(nextIndex(17, 'ArrowDown', 8, 20), 17); // already in the last row
  assert.equal(nextIndex(11, 'ArrowUp', 8, 20), 3);
  assert.equal(nextIndex(3, 'ArrowUp', 8, 20), 3);
  assert.equal(nextIndex(13, 'Home', 8, 20), 0);
  assert.equal(nextIndex(2, 'End', 8, 20), 19);
  assert.equal(nextIndex(5, 'a', 8, 20), 5);
});

test('nextIndex is safe on empty grids and bad input', () => {
  assert.equal(nextIndex(0, 'ArrowRight', 8, 0), -1);
  assert.equal(nextIndex(50, 'ArrowLeft', 8, 20), 18);
  assert.equal(nextIndex(-3, 'ArrowRight', 8, 20), 1);
  assert.equal(nextIndex(NaN, 'ArrowDown', 8, 20), 8);
  assert.equal(nextIndex(2, 'ArrowDown', 0, 20), 3); // columns < 1 -> 1
});

// --------------------------------------------------------------- data sanity

const REGIONAL = /[\u{1F1E6}-\u{1F1FF}]/u;
const TAG = /[\u{E0020}-\u{E007F}]/u;
const SKIN = /[\u{1F3FB}-\u{1F3FF}]/u;
const FLAG_CHARS = /[\u{1F3F3}\u{1F3F4}\u{1F6A9}\u{1F38C}\u{1F3C1}]/u; // beyaz/siyah/ucgen/capraz/damali bayrak

test('emoji data: six categories in the agreed order with Turkish names', () => {
  assert.deepEqual(
    CATEGORIES.map((c) => c.name),
    ['Yüzler', 'Eller ve insanlar', 'Hayvanlar ve doğa', 'Yiyecek ve içecek', 'Etkinlik ve nesneler', 'Semboller'],
  );
  for (const c of CATEGORIES) {
    assert.ok(c.id && typeof c.id === 'string');
    assert.ok(c.icon && c.emojis.some((e) => e.char === c.icon), `${c.name}: ikon kendi listesinde olmali`);
    assert.ok(c.emojis.length >= 30, `${c.name}: en az 30 emoji`);
  }
});

test('emoji data: 350-470 unique, well-formed entries, no flags or skin tones', () => {
  assert.ok(ALL_EMOJI.length >= 350 && ALL_EMOJI.length <= 470, `emoji sayisi: ${ALL_EMOJI.length}`);
  const seen = new Set();
  for (const e of ALL_EMOJI) {
    assert.equal(typeof e.char, 'string');
    assert.ok(e.char.length > 0 && e.char.length <= 12, `uzunluk: ${e.char}`);
    assert.equal(e.char, e.char.normalize('NFC'));
    assert.ok(e.char.isWellFormed(), `bozuk: ${e.char}`);
    assert.ok(!seen.has(e.char), `tekrar: ${e.char} (${e.name})`);
    seen.add(e.char);
    assert.ok(!REGIONAL.test(e.char) && !TAG.test(e.char) && !FLAG_CHARS.test(e.char), `bayrak: ${e.char}`);
    assert.ok(!SKIN.test(e.char), `ten rengi: ${e.char}`);
    assert.ok(!/[a-z0-9#*]/i.test(e.char), `harf/rakam/keycap: ${e.char}`);
    assert.equal(typeof e.name, 'string');
    assert.ok(e.name.trim().length >= 2, `ad bos: ${e.char}`);
    assert.equal(e.name, e.name.trim());
    assert.ok(/^\p{Lu}/u.test(e.name), `ad buyuk harfle baslamali: ${e.name}`);
    assert.ok(Array.isArray(e.keywords));
    for (const k of e.keywords) assert.ok(typeof k === 'string' && k.length > 0, `bos anahtar: ${e.name}`);
  }
});

test('emoji data: text-default symbols carry the emoji variation selector (U+FE0F)', () => {
  // Bu kod noktalari VS16 olmadan cogu sistemde siyah-beyaz yazi olarak cizilir.
  const NEEDS_VS16 = new Set([
    0x263a, 0x2639, 0x270c, 0x261d, 0x270d, 0x2764, 0x2763, 0x2600, 0x2601, 0x2744, 0x2603, 0x2708,
    0x260e, 0x2328, 0x2709, 0x2714, 0x2716, 0x203c, 0x2049, 0x26a0, 0x267b, 0x2139, 0x2b06, 0x2b07,
    0x2b05, 0x27a1, 0x262e, 0x262f, 0x2702, 0x270f, 0x26c8, 0x265f, 0x2699, 0x2696, 0x2194,
  ]);
  const VS16_PICTOGRAPHS = new Set([0x1f441, 0x1f590, 0x1f577, 0x1f43f, 0x1f336, 0x1f5a5, 0x1f5b1, 0x1f5a8, 0x1f58a, 0x1f58d, 0x1f37d, 0x1f327, 0x1f56f, 0x1f575]);
  for (const e of ALL_EMOJI) {
    const first = e.char.codePointAt(0);
    if (NEEDS_VS16.has(first) || VS16_PICTOGRAPHS.has(first)) {
      assert.equal(e.char.codePointAt(first > 0xffff ? 2 : 1), 0xfe0f, `${e.name} (${e.char}) U+FE0F ile bitmeli`);
    }
  }
});

test('emoji data: names are unique and the search finds the expected emoji', () => {
  const names = new Set();
  for (const e of ALL_EMOJI) {
    assert.ok(!names.has(e.name), `ayni ad: ${e.name}`);
    names.add(e.name);
  }
  const has = (q, ch) => assert.ok(searchEmoji(q, ALL_EMOJI).some((e) => e.char === ch), `"${q}" -> ${ch} bulunmadi`);
  has('kalp', '❤️');
  has('gulen', '😀');
  has('ates', '🔥');
  has('kedi', '🐱');
  has('tamam', '👍');
  has('öğretmen', '👩‍🏫');
  assert.equal(searchEmoji('kalp', ALL_EMOJI)[0].char, '❤️');
});

// ------------------------------------------------------ openedByKeyboard

test('openedByKeyboard: click events with detail 0 come from Enter/Space, detail > 0 from a pointer', () => {
  assert.equal(openedByKeyboard({ detail: 0 }), true);
  assert.equal(openedByKeyboard({ detail: 1 }), false);
  assert.equal(openedByKeyboard({ detail: 2 }), false);
  // Bilinmeyen/bozuk olay: fareyle acilmis say (odak yazi kutusunda kalir, calinmaz)
  assert.equal(openedByKeyboard(null), false);
  assert.equal(openedByKeyboard({}), false);
  assert.equal(openedByKeyboard({ detail: '0' }), false);
});

// --------------------------------------------- izgara sutunu CSS ile ayni

test('EMOJI_COLUMNS matches the CSS grid column count of .emoji-grid', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const rule = /\.emoji-grid\s*\{([^}]*)\}/.exec(css);
  assert.ok(rule, '.emoji-grid kurali yok');
  const m = /grid-template-columns:\s*repeat\((\d+)\s*,/.exec(rule[1]);
  assert.ok(m, '.emoji-grid repeat(N, ...) kullanmali');
  assert.equal(Number(m[1]), EMOJI_COLUMNS);
  assert.equal(EMOJI_COLUMNS, 8);
});

test('emoji data source writes the ZWJ as an escape, not an invisible literal', () => {
  const src = readFileSync(new URL('../src/lib/emoji-data.js', import.meta.url), 'utf8');
  assert.ok(!src.includes('\u200D'), 'emoji-data.js gorunmez U+200D iceriyor');
});
