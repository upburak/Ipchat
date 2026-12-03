import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PALETTE } from '../src/lib/avatar.js';

// Temalar: renkler yalnizca :root[data-theme="..."] belirtec bloklarinda (ve
// avatar.js PALETTE'inde) durur. Bulunan HER tema blogu icin her yazi/zemin
// cifti WCAG ile olculur (yazi 4.5:1, bilesen kenari 3:1). Asagidaki denetim
// islevleri saf metin isler; dosyanin sonundaki "kendi kendini sinama"
// testleri bunlara bilerek bozuk CSS verip yakalandigini dogrular.

const here = dirname(fileURLToPath(import.meta.url));
const srcDir = join(here, '../src');
const css = readFileSync(join(srcDir, 'style.css'), 'utf8');
const html = readFileSync(join(here, '../index.html'), 'utf8');

const REQUIRED = [
  'bg', 'surface', 'surface-raised', 'border', 'text', 'muted', 'accent', 'accent-hover',
  'accent-soft', 'on-accent', 'own-bubble', 'own-text', 'own-time', 'danger', 'danger-bg',
  'danger-bg-hover', 'danger-border', 'online', 'offline', 'offline-ring', 'unread', 'badge-bg', 'badge-fg',
  'chip-ok-bg', 'chip-ok-fg', 'chip-wait-bg', 'chip-wait-fg', 'chip-off-bg', 'chip-off-fg',
  'scrim', 'edge-light', 'avatar-fg',
  // Gorevin ekledigi belirtecler
  'input-bg', 'input-border', 'placeholder', 'hover', 'accent-wash', 'own-border',
  // Resim goruntuleyici katmani (tasarim §7.8)
  'viewer-scrim',
  // Yanitla/alintila icin hazirlik (cam temalari tasarimi §6): her temada tanimli
  'quote-bg', 'quote-bar', 'quote-text',
];

// Renk olmayan, ama HER temada bulunmasi gereken belirtecler (cam temalari tasarimi §3)
const REQUIRED_OTHER = ['glass-blur', 'page-bg'];

const PLAIN_THEMES = ['koyu', 'acik'];
const CAM_FAMILY = { 'cam-okyanus': 'dark', 'cam-gece': 'dark', 'cam-buz': 'light', 'cam-lavanta': 'light' };
const ALL_THEMES = [...PLAIN_THEMES, ...Object.keys(CAM_FAMILY)];
// Cam temalarinda yalnizca bunlar yarisaydamdir; opak geri donusun karsiliklari "-solid" adiyla ayni blokta durur
const SOLID_PAIRS = { surface: 'surface-solid', 'surface-raised': 'surface-raised-solid', hover: 'hover-solid', 'own-bubble': 'own-bubble-solid' };
// Cam blogunda bulunmasina izin verilen EK belirtecler (duz temalarda yoktur)
const CAM_EXTRA = Object.values(SOLID_PAIRS).sort();
// backdrop-filter yalnizca bu bilesenlerde (mesaj listesi ve satirlarda yok), yalnizca cam kapsamli kuralda
const BLUR_COMPONENTS = ['.sidebar', '.chat-header', '.composer', '.modal', '.emoji-panel', '.theme-menu-list'];

// [on, zemin, en az oran]: yazi 4.5, bilesen kenari 3
const PAIRS = [
  ...['bg', 'surface', 'surface-raised'].flatMap((bg) => [['text', bg, 4.5], ['muted', bg, 4.5]]),
  ['accent', 'bg', 4.5], ['accent', 'surface', 4.5],
  ['on-accent', 'accent', 4.5], ['on-accent', 'accent-hover', 4.5],
  ['own-text', 'own-bubble', 4.5], ['own-time', 'own-bubble', 4.5],
  ['danger', 'surface', 4.5], ['danger', 'bg', 4.5], ['danger', 'danger-bg', 4.5], ['danger', 'danger-bg-hover', 4.5],
  ['online', 'surface', 4.5],
  // Durum noktasi (kisi listesi): dolu cevrimici nokta ve cevrimdisi halka satirin her zemininde (normal, uzerine gelince, secili)
  ['online', 'hover', 3], ['online', 'accent-soft', 3],
  ['offline-ring', 'surface', 3], ['offline-ring', 'hover', 3], ['offline-ring', 'accent-soft', 3],
  ['badge-fg', 'badge-bg', 4.5],
  ['chip-ok-fg', 'chip-ok-bg', 4.5], ['chip-wait-fg', 'chip-wait-bg', 4.5], ['chip-off-fg', 'chip-off-bg', 4.5],
  ['text', 'accent-soft', 4.5], ['muted', 'accent-soft', 4.5],
  ['accent', 'accent-soft', 4.5], ['text', 'input-bg', 4.5], ['placeholder', 'input-bg', 4.5], ['muted', 'input-bg', 4.5],
  ['text', 'hover', 4.5], ['muted', 'hover', 4.5],
  ['danger', 'surface-raised', 4.5], ['accent', 'surface-raised', 4.5],
  // Metin alani kenari: tek ipucu, yazi olmayan bilesen kenari icin 3:1
  ['input-border', 'surface', 3], ['input-border', 'surface-raised', 3], ['input-border', 'bg', 3],
  // Dosya kartlari: ikon (icindeki uzanti yazisi) ve program uyarisi her iki balonda,
  // yukleme cubugu dolgusu kendi izinde (bg) ve balonda
  ['accent', 'own-bubble', 4.5], ['chip-wait-fg', 'surface', 4.5], ['chip-wait-fg', 'own-bubble', 4.5],
  ['accent', 'bg', 3],
  // Sira unlem isareti (cizgi ikonu) kendi balonda, uzerine gelince de; baloncuk yazisi ve kenari
  ['accent-hover', 'own-bubble', 3], ['text', 'surface-raised', 4.5], ['input-border', 'surface-raised', 3],
  // Resim goruntuleyici alt cubugu: ad (surface), Indir/Kapat (surface-raised, uzerine gelince hover),
  // dugme kenari cubuk zemininde
  ['text', 'surface', 4.5], ['accent', 'surface-raised', 4.5], ['accent', 'hover', 4.5], ['text', 'hover', 4.5],
  ['input-border', 'surface', 3],
  // Ilet dugmesi (tasarim §7.10): mesaj listesi zemininde (bg) vurgu yazisi/ikonu ve kenar,
  // uzerine gelince hover; iletme penceresi satirlari liste (surface) ve hover zemininde
  ['accent', 'bg', 4.5], ['accent', 'hover', 4.5], ['input-border', 'bg', 3],
  ['text', 'surface', 4.5], ['muted', 'surface', 4.5], ['text', 'hover', 4.5], ['muted', 'surface-raised', 4.5],
  // Emoji secici: dugme (yazma alaninda, surface) ikonu ve kenari, uzerine gelince ve acikken;
  // panel (surface-raised) yazilari, kenari (panelin altindaki bg/surface ve icindeki arama kutusu),
  // arama yer tutucusu, secili sekme (accent-soft) alt cizgisi, odak halkasi, uzerine gelinen hucre
  ['muted', 'surface', 4.5], ['input-border', 'surface', 3], ['text', 'hover', 4.5], ['accent', 'accent-soft', 4.5],
  ['text', 'surface-raised', 4.5], ['muted', 'surface-raised', 4.5], ['input-border', 'surface-raised', 3],
  ['input-border', 'bg', 3], ['placeholder', 'input-bg', 4.5], ['accent', 'surface-raised', 4.5], ['accent', 'hover', 3],
  // Alinti blogu (tasarim §6): yazi, hem gelen balonda (surface) hem kendi balonumda (own-bubble) 4.5:1;
  // sol cizgi 3:1. 'a@b' = a rengi b'nin ustune bindirilmis
  ['quote-text', 'quote-bg@surface', 4.5], ['quote-text', 'quote-bg@own-bubble', 4.5],
  ['quote-bar', 'quote-bg@surface', 3], ['quote-bar', 'quote-bg@own-bubble', 3],
  // Cam temalari: sayfa zemini degrade; kenar cubugu/baslik/yazi alani yarisaydam yuzeyde (surface),
  // pencere ve paneller surface-raised'da. Soluk yazi ve vurgu ciftleri yukarida zaten var;
  // buradakiler yalnizca cam yuzeyin kendi balon/zemin ciftleri.
  ['own-text', 'own-bubble', 4.5], ['text', 'bg', 4.5],
];

// ---------------------------------------------------------------- ayristirma

const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

// Parantez sayarak tema bloklarini bulur (ilk '}' degil). Birden cok blok olabilir.
// Doner: { themes: [{ name, body }], rest } ; rest = bloklar cikarilmis css
export function extractThemeBlocks(source) {
  const text = stripComments(source);
  const themes = [];
  let rest = '';
  let pos = 0;
  const head = /:root\[data-theme=["']([^"']+)["']\]\s*\{/g;
  let m;
  while ((m = head.exec(text)) !== null) {
    // @supports/@media icindeki (ic ice) :root[data-theme] kurallari tema blogu degildir
    const before = text.slice(0, m.index);
    if ((before.match(/\{/g) ?? []).length !== (before.match(/\}/g) ?? []).length) continue;
    const open = m.index + m[0].length - 1;
    let depth = 0;
    let end = -1;
    for (let i = open; i < text.length; i++) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}' && --depth === 0) { end = i; break; }
    }
    assert.ok(end !== -1, `:root[data-theme="${m[1]}"] blogu kapanmiyor`);
    rest += text.slice(pos, m.index);
    themes.push({ name: m[1], body: text.slice(open + 1, end) });
    pos = end + 1;
    head.lastIndex = pos;
  }
  rest += text.slice(pos);
  return { themes, rest };
}

function parseTokens(body) {
  const tokens = {};
  for (const m of body.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/gi)) tokens[m[1]] = m[2].trim();
  return tokens;
}

// '#rrggbb' | 'rgb(r, g, b)' | 'rgba(r, g, b, a)' -> {r,g,b,a} ya da null
function parseColour(value) {
  let m = /^#([0-9a-f]{6})$/i.exec(value);
  if (m) {
    const n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  m = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(value);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  return null;
}

function luminance({ r, g, b }) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function ratio(fg, bg) {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// ------------------------------------------------------------ denetim islevleri

const NAMED_BASE = [
  'red', 'blue', 'green', 'yellow', 'orange', 'purple', 'pink', 'gray', 'grey', 'cyan', 'magenta',
  'brown', 'teal', 'navy', 'silver', 'gold', 'maroon', 'olive', 'lime', 'aqua', 'fuchsia', 'indigo',
  'violet', 'crimson', 'coral', 'salmon', 'tomato',
];
const NAMED = ['white', 'black', ...NAMED_BASE.flatMap((n) => [n, `light${n}`, `dark${n}`])];
const NAMED_ALT = NAMED.join('|');
const FUNCS = 'rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix';

// CSS'te renk degeri: hex, renk islevleri, adlandirilmis renkler (transparent/currentColor serbest)
export function findColourLiterals(cssText) {
  const text = stripComments(cssText);
  const re = new RegExp(`#[0-9a-f]{3,8}\\b|(?<![\\w-])(?:${FUNCS})\\(|(?<![\\w.#-])(?:${NAMED_ALT})(?![\\w-])`, 'gi');
  return text.match(re) ?? [];
}

// JS/JSX'te: hex, renk islevleri ve tirnak icinde adlandirilmis renk
export function findScriptColourLiterals(source) {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const re = new RegExp(`['"\`]#[0-9a-f]{3,8}['"\`]|(?<![\\w-])(?:${FUNCS})\\(|['"\`](?:${NAMED_ALT})['"\`]`, 'gi');
  return text.match(re) ?? [];
}

// '(' ile baslayan yerden dengeli ')' ye kadar icerik
function balanced(text, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return text.slice(openIdx + 1, i);
  }
  return text.slice(openIdx + 1);
}

function splitTopLevel(text) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

const px = (n, unit) => (unit === 'rem' || unit === 'em' ? n * 16 : n);

// Yasak efektler: [aciklama, ...]
export function findForbiddenEffects(cssText, { allowBackdrop = false } = {}) {
  const text = stripComments(cssText);
  const problems = [];
  if (!allowBackdrop && /backdrop-filter/.test(text)) problems.push('backdrop-filter kullanilmamali');
  if (/conic-gradient/.test(text)) problems.push('conic-gradient kullanilmamali');

  for (const m of text.matchAll(/(?:repeating-)?(?:linear|radial)-gradient\(/g)) {
    const args = splitTopLevel(balanced(text, m.index + m[0].length - 1));
    const first = args[0] ?? '';
    const hasDirection = /^(to\s|-?[\d.]+(deg|turn|rad|grad)|circle|ellipse|closest|farthest|at\s)/i.test(first);
    const stops = hasDirection ? args.length - 1 : args.length;
    if (stops > 2) problems.push(`gradient en fazla iki renk duraginda olmali (${stops} durak): ${m[0]}...)`);
  }

  for (const m of text.matchAll(/box-shadow\s*:\s*([^;}]*)/g)) {
    for (const shadow of splitTopLevel(m[1])) {
      // renk islevlerini cikar, kalan uzunluklari oku: x y blur [yayilma]
      const bare = shadow.replace(/[a-z-]+\([^)]*\)/gi, ' ');
      const lens = [...bare.matchAll(/(-?\d*\.?\d+)(px|rem|em)?/g)].map((l) => px(parseFloat(l[1]), l[2]));
      if (lens.length >= 3 && lens[0] === 0 && lens[1] === 0 && lens[2] >= 12) {
        problems.push(`parlama (glow) yasak: box-shadow ${shadow.trim()}`);
      }
    }
  }
  return problems;
}

// '{' ile baslayan yerden dengeli '}' ye kadar icerik
function balancedBraces(text, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(openIdx + 1, i);
  }
  return text.slice(openIdx + 1);
}

// Duz kural listesi: @media/@supports govdeleri acilir (onsozleri atilir). { selectors: [...], body }
export function flattenRules(text) {
  const rules = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open === -1) break;
    const prelude = text.slice(i, open).trim();
    const inner = balancedBraces(text, open);
    if (prelude.startsWith('@')) rules.push(...flattenRules(inner));
    else rules.push({ selectors: prelude.split(',').map((x) => x.trim()).filter(Boolean), body: inner });
    i = open + inner.length + 2;
  }
  return rules;
}

export const isCamScoped = (selector) => /\[data-theme\^=['"]cam-['"]\]/.test(selector);

// ------------------------------------------------------------ gercek dosyalar

const { themes, rest: cssOutsideBlocks } = extractThemeBlocks(css);

function walk(dir, ext, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, ext, out);
    else if (ext.some((e) => p.endsWith(e))) out.push(p);
  }
  return out;
}

function themeColour(theme, tokens, name) {
  assert.ok(name in tokens, `[${theme}] belirtec tanimli degil: --${name}`);
  const c = parseColour(tokens[name]);
  assert.ok(c, `[${theme}] --${name} ayristirilamadi: "${tokens[name]}"`);
  return c;
}

// b'nin ustune bindirilmis a (alfa karisimi)
function over(a, b) {
  const t = a.a;
  return { r: a.r * t + b.r * (1 - t), g: a.g * t + b.g * (1 - t), b: a.b * t + b.b * (1 - t), a: 1 };
}

// Cam temalarinda sayfa zemini iki duraklı degrade: iki ucunun renkleri (duz temalarda yalnizca --bg)
export function pageEnds(theme, tokens) {
  const m = /linear-gradient\(\s*(?:[^,()]+,\s*)?(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)/i.exec(tokens['page-bg'] ?? '');
  if (m) return [parseColour(m[1]), parseColour(m[2])];
  return [themeColour(theme, tokens, 'bg')];
}

// Yarisaydam belirtecler hangi yuzeyin ustunde durur (varsayilan: sayfa zemini)
const OVER_BASE = { hover: 'surface', 'accent-soft': 'surface', 'input-bg': 'surface' };

// 'bg' = sayfa zemininin verilen ucu; 'a@b' = a, b'nin ustunde; yarisaydam belirtec kendi tabaninin ustune bindirilir
export function resolveColour(theme, tokens, name, end) {
  if (name.includes('@')) {
    const [a, b] = name.split('@');
    return over(resolveColour(theme, tokens, a, end), resolveColour(theme, tokens, b, end));
  }
  if (name === 'bg') return end;
  const c = themeColour(theme, tokens, name);
  if (c.a >= 1) return c;
  return over(c, resolveColour(theme, tokens, OVER_BASE[name] ?? 'bg', end));
}

function assertPair(theme, tokens, fgName, bgName, min) {
  const ends = pageEnds(theme, tokens);
  ends.forEach((end, i) => {
    const bgC = resolveColour(theme, tokens, bgName, end);
    let fgC = resolveColour(theme, tokens, fgName, end);
    if (fgC.a < 1) fgC = over(fgC, bgC);
    const r = ratio(fgC, bgC);
    const where = ends.length > 1 ? ` [zemin ucu ${i + 1}]` : '';
    assert.ok(r >= min, `[${theme}] ${fgName} (${tokens[fgName]}) on ${bgName} (${tokens[bgName]}): ${r.toFixed(2)}:1, en az ${min}:1 olmali${where}`);
  });
}

// Opak geri donus (yedek) belirteclerini uygulanmis kopya
export function solidTokens(tokens) {
  const out = { ...tokens };
  for (const [name, solid] of Object.entries(SOLID_PAIRS)) if (solid in tokens) out[name] = tokens[solid];
  return out;
}

const themeTokens = themes.map((t) => ({ name: t.name, tokens: parseTokens(t.body) }));

test('at least one theme block exists and each defines every required token', () => {
  assert.ok(themeTokens.length > 0, ':root[data-theme="..."] blogu style.css icinde yok');
  for (const { name, tokens } of themeTokens) {
    const missing = REQUIRED.filter((n) => !(n in tokens));
    assert.deepEqual(missing, [], `[${name}] eksik belirtecler: ${missing.join(', ')}`);
    for (const n of REQUIRED) {
      assert.ok(parseColour(tokens[n]), `[${name}] --${n} renk olarak ayristirilamadi: "${tokens[n]}"`);
    }
    const missingOther = REQUIRED_OTHER.filter((n) => !(n in tokens));
    assert.deepEqual(missingOther, [], `[${name}] eksik belirtecler: ${missingOther.join(', ')}`);
  }
});

test('exactly the six themes exist: koyu, acik and four cam themes', () => {
  assert.deepEqual(themeTokens.map((t) => t.name).sort(), [...ALL_THEMES].sort());
});

test('koyu and acik share exactly the same token names; cam themes add only the four -solid fallbacks; color-scheme matches the family', () => {
  const byName = Object.fromEntries(themeTokens.map((t) => [t.name, t.tokens]));
  assert.ok(byName.koyu, 'koyu temasi yok');
  assert.ok(byName.acik, 'acik temasi yok (tema menusu, tasarim 2026-12-02)');
  const names = (tokens) => Object.keys(tokens).sort();
  assert.deepEqual(names(byName.acik), names(byName.koyu), 'acik belirtec adlari koyu ile ayni degil');
  for (const cam of Object.keys(CAM_FAMILY)) {
    assert.ok(byName[cam], `${cam} temasi yok`);
    const extra = names(byName[cam]).filter((n) => !(n in byName.koyu));
    const missing = names(byName.koyu).filter((n) => !(n in byName[cam]));
    assert.deepEqual(missing, [], `[${cam}] koyu'da olup burada olmayan belirtecler: ${missing.join(', ')}`);
    assert.deepEqual(extra, CAM_EXTRA, `[${cam}] ek belirtecler yalnizca opak geri donus karsiliklari olmali`);
  }
  const scheme = (name) => /color-scheme\s*:\s*(\w+)\s*;/.exec(themes.find((t) => t.name === name).body)?.[1];
  assert.equal(scheme('koyu'), 'dark');
  assert.equal(scheme('acik'), 'light');
  for (const [cam, family] of Object.entries(CAM_FAMILY)) assert.equal(scheme(cam), family, `${cam} color-scheme`);
});

test('glass tokens: plain themes have no blur and page-bg is bg; cam themes define blur(14px) saturate(140%) and a two-stop gradient whose top stop is --bg', () => {
  for (const { name, tokens } of themeTokens) {
    if (PLAIN_THEMES.includes(name)) {
      assert.equal(tokens['glass-blur'], 'none', `[${name}] --glass-blur none olmali`);
      assert.equal(tokens['page-bg'], 'var(--bg)', `[${name}] --page-bg var(--bg) olmali`);
    } else {
      assert.equal(tokens['glass-blur'], 'blur(14px) saturate(140%)', `[${name}] --glass-blur`);
      const ends = pageEnds(name, tokens);
      assert.equal(ends.length, 2, `[${name}] --page-bg iki duraklı hex degrade olmali: ${tokens['page-bg']}`);
      const bg = themeColour(name, tokens, 'bg');
      assert.deepEqual(ends[0], bg, `[${name}] --bg degradenin ust rengi olmali (pencere ilk boyanis rengi)`);
      for (const solid of CAM_EXTRA) {
        const c = themeColour(name, tokens, solid);
        assert.equal(c.a, 1, `[${name}] --${solid} opak olmali`);
      }
      for (const n of Object.keys(SOLID_PAIRS)) {
        assert.ok(themeColour(name, tokens, n).a < 1, `[${name}] --${n} yarisaydam olmali (cam yuzey)`);
      }
    }
  }
});

test('cam themes: translucent surfaces keep their pairs on BOTH ends of the page gradient', () => {
  for (const { name, tokens } of themeTokens.filter((t) => t.name in CAM_FAMILY)) {
    assert.equal(pageEnds(name, tokens).length, 2);
    for (const [fg, bg, min] of PAIRS) assertPair(name, tokens, fg, bg, min);
  }
});

test('cam themes: the opaque fallback (-solid tokens) also passes every pair', () => {
  for (const { name, tokens } of themeTokens.filter((t) => t.name in CAM_FAMILY)) {
    const solid = solidTokens(tokens);
    for (const n of Object.keys(SOLID_PAIRS)) assert.equal(themeColour(name, solid, n).a, 1, `[${name}] ${n} opak degil`);
    for (const [fg, bg, min] of PAIRS) assertPair(`${name} (opak yedek)`, solid, fg, bg, min);
  }
});

test('opaque fallback blocks exist for @supports not (backdrop-filter) and prefers-reduced-transparency', () => {
  for (const prelude of ['@supports not (backdrop-filter: blur(1px))', '@media (prefers-reduced-transparency: reduce)']) {
    const at = stripComments(css).indexOf(prelude);
    assert.ok(at !== -1, `${prelude} blogu yok`);
    const body = balancedBraces(stripComments(css), stripComments(css).indexOf('{', at));
    assert.match(body, /:root\[data-theme\^=['"]cam-['"]\]/, `${prelude}: cam-kapsamli secici yok`);
    assert.match(body, /--glass-blur:\s*none\s*;/, `${prelude}: --glass-blur none yok`);
    for (const [name, solid] of Object.entries(SOLID_PAIRS)) {
      assert.match(body, new RegExp(`--${name}:\\s*var\\(--${solid}\\)\\s*;`), `${prelude}: --${name} opak karsiliga donmuyor`);
    }
    assert.deepEqual(findColourLiterals(body), [], `${prelude}: renk degeri belirtec bloklarinda durmali`);
  }
});

test('backdrop-filter appears only as var(--glass-blur) in cam-scoped rules of the six glass components', () => {
  const rules = flattenRules(stripComments(cssOutsideBlocks));
  const withBlur = rules.filter((r) => /backdrop-filter/.test(r.body));
  assert.ok(withBlur.length > 0, 'cam kapsamli backdrop-filter kurali yok');
  for (const r of withBlur) {
    assert.ok(r.selectors.every(isCamScoped), `cam kapsamli olmayan backdrop-filter: ${r.selectors.join(', ')}`);
    assert.match(r.body, /backdrop-filter:\s*var\(--glass-blur\)\s*;?/, `yalnizca var(--glass-blur): ${r.selectors.join(', ')}`);
    assert.ok(!/blur\(/.test(r.body), `kuralda sabit blur() olmamali: ${r.selectors.join(', ')}`);
  }
  const used = new Set(withBlur.flatMap((r) => r.selectors.map((sel) => sel.replace(/^:root\[data-theme\^=['"]cam-['"]\]\s*/, '').trim())));
  assert.deepEqual([...used].sort(), [...BLUR_COMPONENTS].sort(), 'blur yalnizca bu alti bilesende olmali (mesaj listesi/satirlar yok)');
});

test('body paints the page background through --page-bg', () => {
  const rule = flattenRules(stripComments(cssOutsideBlocks)).find((r) => r.selectors.includes('body'));
  assert.ok(rule && /background:\s*var\(--page-bg\)/.test(rule.body), 'body background: var(--page-bg) olmali');
});

test('acik theme is calm: background is not pure white and surfaces stay below near-white', () => {
  const acik = themeTokens.find((t) => t.name === 'acik')?.tokens;
  assert.ok(acik, 'acik temasi yok');
  for (const n of ['bg', 'surface', 'surface-raised', 'input-bg', 'hover', 'accent-soft', 'own-bubble']) {
    const c = themeColour('acik', acik, n);
    assert.ok(!(c.r === 255 && c.g === 255 && c.b === 255), `[acik] --${n} saf beyaz olmamali`);
    assert.ok(luminance(c) < 0.98, `[acik] --${n} neredeyse beyaz (${luminance(c).toFixed(3)})`);
  }
  // Zemin yuzeylerden koyu (yuzeyler zeminden ayrilir), parlak degil
  assert.ok(luminance(themeColour('acik', acik, 'bg')) < 0.9, '[acik] --bg fazla parlak');
  assert.ok(luminance(themeColour('acik', acik, 'surface')) > luminance(themeColour('acik', acik, 'bg')));
});

test('text, muted and accent pass 4.5:1 on bg, surface, surface-raised (every theme)', () => {
  for (const { name, tokens } of themeTokens) {
    for (const [fg, bg, min] of PAIRS.slice(0, 8)) assertPair(name, tokens, fg, bg, min);
  }
});

test('component and form pairs pass their minimum (4.5:1 text, 3:1 input edge) (every theme)', () => {
  for (const { name, tokens } of themeTokens) {
    for (const [fg, bg, min] of PAIRS.slice(8)) assertPair(name, tokens, fg, bg, min);
  }
});

test('every avatar colour has 4.5:1 against avatar-fg (every theme)', () => {
  assert.equal(PALETTE.length, 8, 'PALETTE 8 renk olmali');
  for (const { name, tokens } of themeTokens) {
    const fg = themeColour(name, tokens, 'avatar-fg');
    for (const hex of PALETTE) {
      const c = parseColour(hex);
      assert.ok(c, `avatar rengi ayristirilamadi: ${hex}`);
      const r = ratio(fg, c);
      assert.ok(r >= 4.5, `[${name}] avatar-fg (${tokens['avatar-fg']}) on ${hex}: ${r.toFixed(2)}:1, en az 4.5:1 olmali`);
    }
  }
});

test('no colour literals outside the token blocks', () => {
  const hits = findColourLiterals(cssOutsideBlocks);
  assert.deepEqual(hits, [], `style.css'te belirtec bloklari disinda renk degeri var: ${hits.join(', ')}`);

  assert.deepEqual(findColourLiterals(html), [], 'index.html renk degeri iceriyor');
  assert.match(html, /<html[^>]*data-theme="koyu"/, 'index.html: <html data-theme="koyu"> yok');
  assert.match(html, /<meta name="color-scheme" content="dark"/, 'index.html: color-scheme meta yok');

  const files = walk(srcDir, ['.jsx', '.js']);
  assert.ok(files.some((f) => f.endsWith('.jsx')), '.jsx dosyasi bulunamadi');
  for (const f of files) {
    const rel = relative(srcDir, f);
    const src = readFileSync(f, 'utf8');
    // avatar.js PALETTE'i renk degerinin izinli tek yeri
    if (rel !== join('lib', 'avatar.js')) {
      const lits = findScriptColourLiterals(src);
      assert.deepEqual(lits, [], `${rel}: sabit renk degeri var: ${lits.join(', ')}`);
    }
    for (const m of src.matchAll(/style=\{\{([^}]*)\}\}/g)) {
      const body = m[1].replace(/avatarColor\([^)]*\)/g, '');
      assert.deepEqual(findScriptColourLiterals(body), [], `${rel}: style icinde sabit renk: ${m[0]}`);
    }
  }
});

test('forbidden effects absent: plain themes and every non-cam rule stay free of blur, glow and wide gradients', () => {
  const plainBlocks = themes.filter((t) => PLAIN_THEMES.includes(t.name)).map((t) => t.body).join('\n');
  const plainRules = flattenRules(stripComments(cssOutsideBlocks))
    .filter((r) => !r.selectors.every(isCamScoped))
    .map((r) => `${r.selectors.join(',')}{${r.body}}`)
    .join('\n');
  assert.deepEqual(findForbiddenEffects(plainBlocks + '\n' + plainRules), [], 'yasak efekt var (duz temalar/cam disi kurallar)');
});

test('cam themes relax only backdrop-filter: still no conic gradient, glow or gradient with more than two stops', () => {
  const camBlocks = themes.filter((t) => t.name in CAM_FAMILY).map((t) => t.body).join('\n');
  const camRules = flattenRules(stripComments(cssOutsideBlocks))
    .filter((r) => r.selectors.every(isCamScoped))
    .map((r) => `${r.selectors.join(',')}{${r.body}}`)
    .join('\n');
  assert.deepEqual(findForbiddenEffects(camBlocks + '\n' + camRules, { allowBackdrop: true }), []);
});

// ---------------------------------------------------- kendi kendini sinama

// CSS'teki bir bildirimin degeri: ilgili duz kuralda (secici tam eslesir) son bildirim
function declaredValue(selector, prop) {
  const rules = flattenRules(stripComments(cssOutsideBlocks)).filter((r) => r.selectors.includes(selector));
  let value;
  for (const r of rules) for (const m of r.body.matchAll(new RegExp(`(?:^|[;\\s])${prop}\\s*:\\s*([^;]+);`, 'g'))) value = m[1].trim();
  assert.ok(value, `${selector} icinde ${prop} yok`);
  return value;
}

// 'var(--a, var(--b))' ya da 'var(--a)' -> tema belirteclerinde tanimli ilk ad (gercek CSS'in cozumu)
function resolveVar(theme, tokens, value) {
  const names = [...value.matchAll(/var\(--([a-z0-9-]+)/g)].map((m) => m[1]);
  assert.ok(names.length > 0, `var() bekleniyordu: ${value}`);
  const name = names.find((n) => n in tokens);
  assert.ok(name, `[${theme}] ${value} cozulemedi`);
  return { name, colour: themeColour(theme, tokens, name) };
}

test('image viewer bar: opaque background; text and button edge measured over --viewer-scrim over the page in every theme', () => {
  const barBg = declaredValue('.viewer-bar', 'background');
  const btnBg = declaredValue('.viewer-btn', 'background');
  for (const { name, tokens } of themeTokens) {
    const bar = resolveVar(name, tokens, barBg);
    const btn = resolveVar(name, tokens, btnBg);
    assert.equal(bar.colour.a, 1, `[${name}] goruntuleyici cubugu (--${bar.name}) opak olmali`);
    assert.equal(btn.colour.a, 1, `[${name}] goruntuleyici dugmesi (--${btn.name}) opak olmali`);
    const scrim = themeColour(name, tokens, 'viewer-scrim');
    for (const end of pageEnds(name, tokens)) {
      const behind = over(scrim, end); // cubugun arkasi (cubuk opaksa gorunmez, yine de dogru katman)
      const barC = over(bar.colour, behind);
      const btnC = over(btn.colour, barC);
      const text = themeColour(name, tokens, 'text');
      const accent = themeColour(name, tokens, 'accent');
      const edge = themeColour(name, tokens, 'input-border');
      const checks = [
        ['ad yazisi (text) cubukta', ratio(text, barC), 4.5],
        ['Kapat yazisi (text) dugmede', ratio(text, btnC), 4.5],
        ['Indir yazisi (accent) dugmede', ratio(accent, btnC), 4.5],
        ['dugme kenari (input-border) cubukta', ratio(edge, barC), 3],
      ];
      for (const [what, r, min] of checks) assert.ok(r >= min, `[${name}] ${what}: ${r.toFixed(2)}:1, en az ${min}:1 olmali`);
    }
  }
});

test('status dot separator ring and hollow offline interior use an opaque colour in every theme (normal, hover, active rows)', () => {
  const rows = [['.contact-item', '--dot-gap'], ['.contact-item:hover', '--dot-gap'], ['.contact-item.active', '--dot-gap']];
  for (const { name, tokens } of themeTokens) {
    for (const [sel, prop] of rows) {
      const { name: tok, colour } = resolveVar(name, tokens, declaredValue(sel, prop));
      assert.equal(colour.a, 1, `[${name}] ${sel} ${prop} (--${tok}) opak olmali: nokta halkasinda avatar gorunmemeli`);
    }
  }
});

test('self-check: colour literal finder flags bad CSS and allows good CSS', () => {
  for (const bad of [
    'a{color:#fff}', 'a{color:#1b2a3a}', 'a{color:rgb(1,2,3)}', 'a{color:rgba(1,2,3,.5)}',
    'a{color:hsl(10 20% 30%)}', 'a{color:hsla(10,20%,30%,.5)}', 'a{color:oklch(0.5 0.1 200)}',
    'a{color:color(srgb 1 0 0)}', 'a{color:white}', 'a{color:black}', 'a{color:red}',
    'a{background:Blue}', 'a{color:green}', 'a{color:yellow}', 'a{color:orange}', 'a{color:purple}',
    'a{color:pink}', 'a{color:gray}', 'a{color:grey}', 'a{color:lightgray}', 'a{color:darkgrey}',
    'a{border:1px solid red}',
  ]) {
    assert.ok(findColourLiterals(bad).length > 0, `renk degeri yakalanmadi: ${bad}`);
  }
  for (const good of [
    'a{color:var(--text)}', 'a{color:transparent}', 'a{color:currentColor}', 'a{white-space:nowrap}',
    '.btn-primary{background:var(--accent)}', '/* red #fff rgb(1,2,3) */ a{color:var(--text)}',
    'a{border:1px solid var(--border)}', '.contact-item{gap:10px}',
  ]) {
    assert.deepEqual(findColourLiterals(good), [], `yanlis alarm: ${good}`);
  }
  for (const bad of ["const c = '#fff';", 'const c = "red";', 'const c = `rgb(1,2,3)`;', "x = 'hsl(1 2% 3%)'"]) {
    assert.ok(findScriptColourLiterals(bad).length > 0, `JS renk degeri yakalanmadi: ${bad}`);
  }
  for (const good of ['const red = 1; // #fff', "const a = 'redundant';", 'const rgb = [1,2,3];']) {
    assert.deepEqual(findScriptColourLiterals(good), [], `JS yanlis alarm: ${good}`);
  }
});

test('self-check: forbidden effect finder flags glow, blur and wide gradients', () => {
  const bad = [
    'a{backdrop-filter:blur(4px)}',
    'a{background:conic-gradient(red,blue)}',
    'a{background:linear-gradient(var(--a),var(--b),var(--c))}',
    'a{background:linear-gradient(90deg,var(--a),var(--b),var(--c))}',
    'a{background:linear-gradient(to right,var(--a),var(--b),var(--c))}',
    'a{background:radial-gradient(circle at 50% 50%,var(--a),var(--b),var(--c))}',
    'a{background:radial-gradient(var(--a),var(--b),var(--c))}',
    'a{box-shadow:0 0 12px var(--accent)}',
    'a{box-shadow:0 0 24px 2px rgba(51,201,220,.4)}',
    'a{box-shadow:inset 0 1px 0 var(--edge-light), 0 0 1rem var(--accent)}',
  ];
  for (const b of bad) assert.ok(findForbiddenEffects(b).length > 0, `yasak efekt yakalanmadi: ${b}`);
  const good = [
    'a{box-shadow:inset 0 1px 0 var(--edge-light)}',
    'a{box-shadow:0 0 4px var(--border)}',
    'a{box-shadow:0 1px 2px var(--border)}',
    'a{background:linear-gradient(90deg,var(--a),var(--b))}',
    'a{background:linear-gradient(var(--a),var(--b))}',
    'a{background:linear-gradient(to right,var(--a),var(--b))}',
    'a{background:linear-gradient(rgba(1,2,3,.5),rgba(4,5,6,.5))}',
    '/* backdrop-filter */ a{color:var(--text)}',
  ];
  for (const g of good) assert.deepEqual(findForbiddenEffects(g), [], `yanlis alarm: ${g}`);
});

test('self-check: theme parser is brace-aware, comment-safe and multi-theme', () => {
  const sample = `
    /* :root[data-theme="gizli"] { --bg: #fff; } */
    :root[data-theme="a"] { /* } ayirici */ --bg: #000000; --x: rgb(1, 2, 3); }
    body { color: var(--bg); }
    :root[data-theme='b'] { --bg: #111111; }
    .after { margin: 0 }
  `;
  const { themes: ts, rest } = extractThemeBlocks(sample);
  assert.deepEqual(ts.map((t) => t.name), ['a', 'b']);
  assert.equal(parseTokens(ts[0].body).bg, '#000000');
  assert.equal(parseTokens(ts[0].body).x, 'rgb(1, 2, 3)');
  assert.equal(parseTokens(ts[1].body).bg, '#111111');
  assert.ok(rest.includes('body { color: var(--bg); }') && rest.includes('.after'), 'blok disi kurallar korunmali');
  assert.deepEqual(findColourLiterals(rest), [], 'blok icindeki renkler rest icine sizmamali');
});

test('self-check: pair checker names the pair and the ratio', () => {
  const tokens = { text: '#e6eef5', bg: '#0a1018', weak: '#101a25' };
  assertPair('t', tokens, 'text', 'bg', 4.5);
  assert.throws(
    () => assertPair('t', tokens, 'weak', 'bg', 3),
    /\[t\] weak \(#101a25\) on bg \(#0a1018\): 1\.\d\d:1, en az 3:1/,
  );
});

test('self-check: top-level theme extraction ignores nested overrides; flattenRules opens at-rules', () => {
  const sample = `:root[data-theme='a'] { --x: #000000; }
    @supports not (backdrop-filter: blur(1px)) { :root[data-theme^='cam-'] { --x: var(--y); } }
    .r, .s { color: var(--x); }`;
  const { themes: ts, rest } = extractThemeBlocks(sample);
  assert.deepEqual(ts.map((t) => t.name), ['a']);
  assert.ok(rest.includes('@supports'));
  const rules = flattenRules(rest);
  assert.deepEqual(rules.map((r) => r.selectors), [[":root[data-theme^='cam-']"], ['.r', '.s']]);
  assert.ok(isCamScoped(rules[0].selectors[0]) && !isCamScoped('.r'));
});

test('self-check: forbidden effect finder can allow backdrop-filter only', () => {
  assert.deepEqual(findForbiddenEffects('a{backdrop-filter:var(--glass-blur)}', { allowBackdrop: true }), []);
  assert.ok(findForbiddenEffects('a{backdrop-filter:var(--glass-blur)}').length > 0);
  assert.ok(findForbiddenEffects('a{background:linear-gradient(var(--a),var(--b),var(--c))}', { allowBackdrop: true }).length > 0);
});

test('self-check: pair checker alpha-composites over both ends of the gradient and flags a failing end', () => {
  const tokens = { text: '#ffffff', bg: '#101010', 'page-bg': 'linear-gradient(#101010, #f0f0f0)', surface: 'rgba(0, 0, 0, 0.5)' };
  assert.throws(() => assertPair('t', tokens, 'text', 'surface', 4.5), /zemin ucu 2/);
  const ok = { ...tokens, 'page-bg': 'linear-gradient(#101010, #202020)' };
  assertPair('t', ok, 'text', 'surface', 4.5);
});
