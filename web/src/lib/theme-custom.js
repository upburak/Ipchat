// "Ozel" tema (tasarim 2026-12-03-tema-ozellestirme-design.md). Saf islevler; hicbiri atmaz.
// Kullanici ALTI renk secer (Zemin, Yuzey, Yazi, Vurgu, Kendi balonum, Soluk yazi); geri kalan butun
// renk belirtecleri bunlardan TURETILIR. Turetilen tam harita kayit aninda bir kez saklanir (web/index.html
// erken betigi turetme kodunu tekrarlamadan uygular). Sabit renk degerleri theme-custom-base.js'tedir.
import { BASES, WHITE, BLACK } from './theme-custom-base.js';
import { CONTRAST_PAIRS } from './contrast-pairs.js';

export const CUSTOM_STORAGE_KEY = 'ipchat-theme-custom';
export const CUSTOM_BASES = ['koyu', 'acik'];
export const COLOR_KEYS = ['bg', 'surface', 'text', 'accent', 'ownBubble', 'muted'];
export const COLOR_LABELS = {
  bg: 'Zemin',
  surface: 'Yüzey',
  text: 'Yazı',
  accent: 'Vurgu',
  ownBubble: 'Kendi balonum',
  muted: 'Soluk yazı',
};

// Ozel temada turetilip satir ici yazilan butun renk belirtecleri (style.css Koyu/Acik ile ayni adlar)
export const CUSTOM_TOKEN_NAMES = [
  'bg', 'surface', 'surface-raised', 'border', 'edge-light', 'scrim', 'viewer-scrim',
  'text', 'muted', 'placeholder',
  'accent', 'accent-hover', 'accent-soft', 'accent-wash', 'on-accent',
  'input-bg', 'input-border', 'hover',
  'own-bubble', 'own-text', 'own-time', 'own-border',
  'danger', 'danger-bg', 'danger-bg-hover', 'danger-border',
  'online', 'offline', 'offline-ring', 'unread', 'badge-bg', 'badge-fg',
  'chip-ok-bg', 'chip-ok-fg', 'chip-wait-bg', 'chip-wait-fg', 'chip-off-bg', 'chip-off-fg',
  'avatar-fg', 'quote-bg', 'quote-bar', 'quote-text',
];

const HEX6 = /^#[0-9a-f]{6}$/i;
const HEX_TOKEN = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
export const isHexColor = (v) => typeof v === 'string' && HEX6.test(v);
// Yazilan degeri #rrggbb'ye cevirir ('#' yazilmamissa ekler); gecersizse null
export function parseHexInput(text) {
  const t = String(text ?? '').trim();
  const withHash = /^[0-9a-f]{6}$/i.test(t) ? `#${t}` : t;
  return isHexColor(withHash) ? withHash.toLowerCase() : null;
}
const isToken = (v) => typeof v === 'string' && HEX_TOKEN.test(v);

// ------------------------------------------------------------------ renk matematigi

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
function parse(hex) {
  const n = parseInt(hex.slice(1, 7), 16);
  const a = hex.length === 9 ? parseInt(hex.slice(7, 9), 16) / 255 : 1;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a };
}
const snap = (c) => ({ r: clamp(Math.round(c.r), 0, 255), g: clamp(Math.round(c.g), 0, 255), b: clamp(Math.round(c.b), 0, 255), a: c.a ?? 1 });
const h2 = (n) => n.toString(16).padStart(2, '0');
function toHex(c, withAlpha = false) {
  const s = snap(c);
  const base = `#${h2(s.r)}${h2(s.g)}${h2(s.b)}`;
  return withAlpha ? base + h2(clamp(Math.round(c.a * 255), 0, 255)) : base;
}
const mix = (a, b, t) => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: 1 });
// alfa 8 bite yuvarlanir: olculen deger ile yazilan deger ayni olsun
const withAlpha = (c, a) => ({ ...c, a: Math.round(a * 255) / 255 });
const over = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
function luminance({ r, g, b }) {
  const f = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function ratio(a, b) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function toHsl({ r, g, b }) {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h;
  if (max === R) h = ((G - B) / d) % 6;
  else if (max === G) h = (B - R) / d + 2;
  else h = (R - G) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}
function fromHsl({ h, s, l }) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255, a: 1 };
}

// fg'yi, her zemine karsi en az min orana ulasana kadar target'a dogru kaydirir (8 bit yuvarlamadan sonra olculur)
function ensure(fg, backgrounds, min, target) {
  const goal = min + 0.02;
  const ok = (c) => backgrounds.every((bg) => ratio(c, bg) >= goal);
  for (let i = 0; i <= 50; i++) {
    const c = snap(mix(fg, target, i / 50));
    if (ok(c)) return c;
  }
  return snap(target);
}

// ------------------------------------------------------------------ turetme

export function defaultColors(base) {
  return { ...(BASES[base] ?? BASES.koyu).colors };
}

// base: 'koyu' | 'acik' (bilinmeyen koyu); colors: alti #rrggbb (bozuk deger taban varsayilanina duser)
export function deriveTokens(base, colors) {
  const b = BASES[base] ?? BASES.koyu;
  const c = {};
  for (const k of COLOR_KEYS) c[k] = parse(isHexColor(colors?.[k]) ? colors[k] : b.colors[k]);
  const fixed = (name) => parse(b.fixed[name]);
  const white = parse(WHITE);
  const black = parse(BLACK);
  const lightSide = luminance(c.surface) > 0.18;
  const push = lightSide ? black : white;

  const raised = snap(mix(c.surface, white, lightSide ? 0.4 : 0.05));
  const hover = snap(mix(c.surface, c.text, 0.05));
  // Secili satir zemini: yuzeyi vurguyla tonlar; yazilar (yazi, soluk yazi, vurgu) okunana kadar tonu azaltir
  let accentSoft = snap(c.surface);
  for (let t = 0.22; t >= 0.04; t -= 0.02) {
    const candidate = snap(mix(c.surface, c.accent, t));
    accentSoft = candidate;
    if ([c.text, c.muted, c.accent].every((fg) => ratio(fg, candidate) >= 4.52)) break;
  }
  const inputBg = snap(lightSide ? mix(c.surface, white, 0.6) : mix(c.bg, c.surface, 0.5));
  const accentHover = snap(mix(c.accent, lightSide ? black : white, lightSide ? 0.2 : 0.25));
  // Yazi rengi iki tabanin kendi dugme yazisi ya da siyah/beyaz; vurgu ve vurgu uzerine gelince ikisinde de okunan ilk
  const onAccentCandidates = [parse(b.fixed['on-accent']), parse(BASES.koyu.fixed['on-accent']), parse(BASES.acik.fixed['on-accent']), black, white];
  const onAccent = onAccentCandidates.find((o) => ratio(o, c.accent) >= 4.52 && ratio(o, accentHover) >= 4.52)
    ?? onAccentCandidates.reduce((best, o) => (Math.min(ratio(o, c.accent), ratio(o, accentHover)) > Math.min(ratio(best, c.accent), ratio(best, accentHover)) ? o : best));
  const ownText = c.text;
  const ownTime = ensure(mix(c.text, c.ownBubble, 0.3), [c.ownBubble], 4.5, push);
  const inputBorder = ensure(mix(c.text, c.surface, 0.5), [c.bg, c.surface, raised], 3, push);
  const placeholder = ensure(mix(c.muted, inputBg, 0.2), [inputBg], 4.5, push);
  const offlineRing = ensure(mix(c.muted, c.surface, 0.3), [c.surface, hover, accentSoft], 3, push);
  const online = ensure(fixed('online'), [c.surface, hover, accentSoft], 4.5, push);
  // Okunmamis noktasi: kisi satirinin her zemininde (normal, uzerine gelince, secili) 3:1
  const unread = ensure(fixed('unread'), [c.surface, hover, accentSoft], 3, push);

  // Durum arka planlari yuzeyden tonlanir (yuzeyle birlikte hareket eder), yazilari onlara karsi acilir
  const dangerBase = fixed('danger');
  const dangerBg = snap(mix(c.surface, dangerBase, 0.12));
  const dangerBgHover = snap(mix(c.surface, dangerBase, 0.18));
  const dangerBorder = snap(mix(c.surface, dangerBase, 0.35));
  const danger = ensure(dangerBase, [c.surface, c.bg, raised, dangerBg, dangerBgHover], 4.5, push);
  const chipOkBg = snap(mix(c.surface, fixed('chip-ok-fg'), 0.16));
  const chipOk = ensure(fixed('chip-ok-fg'), [chipOkBg], 4.5, push);
  const chipWaitBg = snap(mix(c.surface, fixed('chip-wait-fg'), 0.16));
  const chipWait = ensure(fixed('chip-wait-fg'), [chipWaitBg, c.surface, c.ownBubble], 4.5, push);
  const chipOffBg = snap(mix(c.surface, fixed('chip-off-fg'), 0.16));
  const chipOff = ensure(fixed('chip-off-fg'), [chipOffBg], 4.5, push);

  const quoteBg = withAlpha(c.text, 0.06);
  const quoteOnSurface = over(quoteBg, c.surface);
  const quoteOnOwn = over(quoteBg, c.ownBubble);
  const quoteText = ensure(mix(c.text, c.surface, 0.25), [quoteOnSurface, quoteOnOwn], 4.5, push);
  const quoteBar = ensure(c.accent, [quoteOnSurface, quoteOnOwn], 3, push);

  const dim = (col, f) => ({ r: col.r * f, g: col.g * f, b: col.b * f, a: 1 });
  const hex = (col) => toHex(col);
  const hexA = (col, a) => toHex(withAlpha(col, a), true);
  const t = {
    bg: hex(c.bg),
    surface: hex(c.surface),
    'surface-raised': hex(raised),
    border: hex(mix(c.surface, c.text, 0.14)),
    'edge-light': hexA(white, lightSide ? 0.7 : 0.05),
    scrim: hexA(dim(c.bg, 0.35), lightSide ? 0.4 : 0.65),
    'viewer-scrim': hexA(dim(c.bg, 0.3), lightSide ? 0.88 : 0.92),
    text: hex(c.text),
    muted: hex(c.muted),
    placeholder: hex(placeholder),
    accent: hex(c.accent),
    'accent-hover': hex(accentHover),
    'accent-soft': hex(accentSoft),
    'accent-wash': hexA(c.accent, lightSide ? 0.08 : 0.1),
    'on-accent': hex(onAccent),
    'input-bg': hex(inputBg),
    'input-border': hex(inputBorder),
    hover: hex(hover),
    'own-bubble': hex(c.ownBubble),
    'own-text': hex(ownText),
    'own-time': hex(ownTime),
    'own-border': hexA(c.accent, 0.28),
    danger: hex(danger),
    'danger-bg': hex(dangerBg),
    'danger-bg-hover': hex(dangerBgHover),
    'danger-border': hex(dangerBorder),
    online: hex(online),
    offline: hex(mix(c.surface, c.text, 0.25)),
    'offline-ring': hex(offlineRing),
    unread: hex(unread),
    'badge-bg': hex(fixed('badge-bg')),
    'badge-fg': hex(fixed('badge-fg')),
    'chip-ok-bg': hex(chipOkBg),
    'chip-ok-fg': hex(chipOk),
    'chip-wait-bg': hex(chipWaitBg),
    'chip-wait-fg': hex(chipWait),
    'chip-off-bg': hex(chipOffBg),
    'chip-off-fg': hex(chipOff),
    'avatar-fg': hex(fixed('avatar-fg')),
    'quote-bg': hexA(quoteBg, quoteBg.a),
    'quote-bar': hex(quoteBar),
    'quote-text': hex(quoteText),
  };
  return t;
}

// ------------------------------------------------------------------ okunurluk korumasi

const OVER_BASE = { hover: 'surface', 'accent-soft': 'surface', 'input-bg': 'surface' };

export function resolve(tokens, name) {
  if (name.includes('@')) {
    const [a, b] = name.split('@');
    return over(parse(tokens[a]), resolve(tokens, b));
  }
  const col = parse(tokens[name]);
  if (col.a >= 1) return col;
  return over(col, resolve(tokens, OVER_BASE[name] ?? 'bg'));
}

// Her belirtecin hangi KULLANICI satirina bagli oldugu (uyari hangi satirda gosterilsin)
const OWNER = {
  bg: 'bg',
  surface: 'surface', 'surface-raised': 'surface', hover: 'surface', 'input-bg': 'surface', 'input-border': 'surface', border: 'surface', 'quote-bg': 'surface',
  text: 'text', 'own-text': 'text', 'quote-text': 'text',
  muted: 'muted', placeholder: 'muted',
  accent: 'accent', 'accent-hover': 'accent', 'accent-soft': 'accent', 'on-accent': 'accent', 'quote-bar': 'accent',
  'own-bubble': 'ownBubble', 'own-time': 'ownBubble',
};
const ownersOf = (name) => name.split('@').map((n) => OWNER[n] ?? 'surface');

// Dogrudan kullanicinin sectigi alti renk disindaki ciftler (durum renkleri vb.) yuzeye bagli sayilir
export function checkContrast(tokens) {
  const failures = [];
  for (const [fg, bg, min] of CONTRAST_PAIRS) {
    if (!isToken(tokens?.[fg.split('@')[0]]) || !isToken(tokens?.[bg.split('@')[0]])) {
      failures.push({ fg, bg, ratio: 0, min, rows: [...new Set([...ownersOf(fg), ...ownersOf(bg)])] });
      continue;
    }
    const bgCol = resolve(tokens, bg);
    let fgCol = resolve(tokens, fg);
    if (fgCol.a < 1) fgCol = over(fgCol, bgCol);
    const r = ratio(fgCol, bgCol);
    if (r < min) failures.push({ fg, bg, ratio: r, min, rows: [...new Set([...ownersOf(fg), ...ownersOf(bg)])] });
  }
  return failures;
}

// { [satir]: { ratio, min, label } }: her satir icin en kotu cift; label kullaniciya gosterilecek ad cifti
export function summarizeFailures(failures) {
  const out = {};
  for (const f of failures ?? []) {
    const [a, b] = [ownersOf(f.fg)[0], ownersOf(f.bg)[0]];
    const label = a === b ? COLOR_LABELS[a] : `${COLOR_LABELS[a]} / ${COLOR_LABELS[b]}`;
    for (const row of f.rows) {
      const worst = out[row];
      if (!worst || f.ratio / f.min < worst.ratio / worst.min) out[row] = { ratio: f.ratio, min: f.min, label };
    }
  }
  return out;
}

// ------------------------------------------------------------------ otomatik duzeltme

const failCount = (base, colors) => checkContrast(deriveTokens(base, colors)).length;

// Bir satirin renginin ton ve doygunlugunu koruyup yalnizca parlakligini en yakin degerde, hata sayisini en aza indirecek sekilde degistirir
function nudge(base, colors, row) {
  const hsl = toHsl(parse(colors[row]));
  let best = { count: failCount(base, colors), d: 0, hex: colors[row] };
  for (let step = 1; step <= 100; step++) {
    for (const sign of [1, -1]) {
      const l = hsl.l + (sign * step) / 100;
      if (l < 0 || l > 1) continue;
      const hex = toHex(fromHsl({ ...hsl, l }));
      const count = failCount(base, { ...colors, [row]: hex });
      if (count < best.count) best = { count, d: step, hex };
    }
    if (best.count === 0) break;
  }
  return best.hex;
}

export function autoFix(base, colors) {
  const defaults = defaultColors(base);
  let cur = {};
  for (const k of COLOR_KEYS) cur[k] = isHexColor(colors?.[k]) ? colors[k].toLowerCase() : defaults[k];
  for (let round = 0; round < 24; round++) {
    const fails = checkContrast(deriveTokens(base, cur));
    if (fails.length === 0) return cur;
    // Once on plan (yazi, soluk yazi, vurgu) renkleri, sonra zeminler
    const fgCount = {};
    for (const f of fails) for (const o of ownersOf(f.fg)) fgCount[o] = (fgCount[o] ?? 0) + 1;
    const order = [...COLOR_KEYS].sort((a, b) => (fgCount[b] ?? 0) - (fgCount[a] ?? 0));
    const before = fails.length;
    let moved = false;
    for (const row of order) {
      const next = nudge(base, cur, row);
      if (next !== cur[row]) {
        cur = { ...cur, [row]: next };
        moved = true;
        break;
      }
    }
    if (!moved || failCount(base, cur) >= before) break;
  }
  return settleToDefaults(base, cur, defaults);
}

// Hala sorun varsa ilgili satirlari tabanin varsayilanina cek (tabanin kendi renkleri her zaman gecer).
// check enjekte edilebilir (olu dalin testi icin).
export function settleToDefaults(base, cur, defaults, check = (b, c) => checkContrast(deriveTokens(b, c))) {
  let out = cur;
  for (let i = 0; i < COLOR_KEYS.length + 1; i++) {
    const fails = check(base, out);
    if (fails.length === 0) return out;
    const rows = new Set(fails.flatMap((f) => f.rows));
    out = { ...out };
    for (const r of rows) out[r] = defaults[r];
  }
  return defaults;
}

// ------------------------------------------------------------------ kayit bicimi

function lower(colors) {
  const out = {};
  for (const k of COLOR_KEYS) out[k] = colors[k].toLowerCase();
  return out;
}

// Kayitli/dis kaynakli veri: yalniz biçim ve anahtar denetimi (okunurluk denetlenmez). Bozuksa null.
export function sanitizeCustom(raw) {
  let v = raw;
  if (typeof v === 'string') {
    if (v.length > 8000) return null;
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  if (!Object.hasOwn(v, 'base') || !CUSTOM_BASES.includes(v.base)) return null;
  const rawColors = Object.hasOwn(v, 'colors') ? v.colors : null;
  const rawTokens = Object.hasOwn(v, 'tokens') ? v.tokens : null;
  if (!rawColors || typeof rawColors !== 'object' || !rawTokens || typeof rawTokens !== 'object') return null;
  const colors = {};
  for (const k of COLOR_KEYS) {
    if (!Object.hasOwn(rawColors, k) || !isHexColor(rawColors[k])) return null;
    colors[k] = rawColors[k].toLowerCase();
  }
  const tokens = {};
  for (const name of CUSTOM_TOKEN_NAMES) {
    if (!Object.hasOwn(rawTokens, name) || !isToken(rawTokens[name])) return null;
    tokens[name] = rawTokens[name].toLowerCase();
  }
  return { base: v.base, colors, tokens };
}

// Yeni kayit: alti renkten turetir; renkler gecersizse ya da okunmuyorsa null
export function makeCustom(base, colors) {
  if (!CUSTOM_BASES.includes(base)) return null;
  if (!colors || typeof colors !== 'object') return null;
  for (const k of COLOR_KEYS) if (!isHexColor(colors[k])) return null;
  const c = lower(colors);
  const tokens = deriveTokens(base, c);
  if (checkContrast(tokens).length > 0) return null;
  return { base, colors: c, tokens };
}

// Okurken: bicim gecerli + okunurluk gecerli ise guncel formulle yeniden turetilmis kayit, degilse null
export function normalizeCustom(raw) {
  const s = sanitizeCustom(raw);
  if (!s) return null;
  return makeCustom(s.base, s.colors);
}
