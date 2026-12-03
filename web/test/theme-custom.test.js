import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BASES, COLOR_CSS } from '../src/lib/theme-custom-base.js';
import { CONTRAST_PAIRS } from '../src/lib/contrast-pairs.js';
import {
  COLOR_KEYS,
  COLOR_LABELS,
  CUSTOM_BASES,
  CUSTOM_TOKEN_NAMES,
  defaultColors,
  deriveTokens,
  checkContrast,
  summarizeFailures,
  autoFix,
  settleToDefaults,
  resolve,
  sanitizeCustom,
  normalizeCustom,
  makeCustom,
  isHexColor,
  parseHexInput,
} from '../src/lib/theme-custom.js';

// ---- bagimsiz WCAG hesabi (kaynaktaki koddan ayri, dogrulama icin)
const rgb = (hex) => {
  const n = parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const alpha = (hex) => (hex.length === 9 ? parseInt(hex.slice(7, 9), 16) / 255 : 1);
const lum = ([r, g, b]) => {
  const f = (c) => ((c / 255) <= 0.03928 ? c / 255 / 12.92 : (((c / 255) + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const wcag = (a, b) => {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const flat = (hex, under) => {
  const a = alpha(hex);
  const c = rgb(hex);
  return c.map((v, i) => v * a + under[i] * (1 - a));
};
const OVER = { hover: 'surface', 'accent-soft': 'surface', 'input-bg': 'surface' };
function colourOf(tokens, name) {
  if (name.includes('@')) {
    const [a, b] = name.split('@');
    return flat(tokens[a], colourOf(tokens, b));
  }
  if (name === 'bg') return rgb(tokens.bg);
  const h = tokens[name];
  if (alpha(h) >= 1) return rgb(h);
  return flat(h, colourOf(tokens, OVER[name] ?? 'bg'));
}
function independentFailures(tokens) {
  const out = [];
  for (const [fg, bg, min] of CONTRAST_PAIRS) {
    const b = colourOf(tokens, bg);
    const hFg = fg.includes('@') ? null : tokens[fg];
    const f = hFg && alpha(hFg) < 1 ? flat(hFg, b) : colourOf(tokens, fg);
    const r = wcag(f, b);
    if (r < min) out.push({ fg, bg, r, min });
  }
  return out;
}

const css = readFileSync(fileURLToPath(new URL('../src/style.css', import.meta.url)), 'utf8');
function cssBlock(theme) {
  const m = new RegExp(`:root\\[data-theme='${theme}'\\]\\s*\\{([^}]*)\\}`).exec(css);
  assert.ok(m, `${theme} blogu`);
  const out = {};
  for (const t of m[1].matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/gi)) out[t[1]] = t[2].trim();
  return out;
}

test('taban renkleri style.css Koyu/Acik bloklariyla birebir ayni', () => {
  for (const base of CUSTOM_BASES) {
    const block = cssBlock(base);
    for (const [key, cssName] of Object.entries(COLOR_CSS)) assert.equal(BASES[base].colors[key], block[cssName], `${base}.${key}`);
    for (const [name, value] of Object.entries(BASES[base].fixed)) assert.equal(value, block[name], `${base} --${name}`);
  }
});

test('sabitler: alti renk, iki taban, turetilen belirtecler CSS Koyu/Acik ile ayni adlarda', () => {
  assert.deepEqual(COLOR_KEYS, ['bg', 'surface', 'text', 'accent', 'ownBubble', 'muted']);
  assert.deepEqual(Object.keys(COLOR_LABELS), COLOR_KEYS);
  assert.deepEqual(COLOR_LABELS, { bg: 'Zemin', surface: 'Yüzey', text: 'Yazı', accent: 'Vurgu', ownBubble: 'Kendi balonum', muted: 'Soluk yazı' });
  assert.deepEqual(CUSTOM_BASES, ['koyu', 'acik']);
  const koyu = cssBlock('koyu');
  // Her turetilen belirtec gercek bir CSS belirteci; renk olmayan (radius, blur, page-bg, color-scheme) turetilmez
  for (const name of CUSTOM_TOKEN_NAMES) assert.ok(name in koyu, `--${name} CSS'te yok`);
  for (const name of ['glass-blur', 'page-bg', 'radius', 'color-scheme']) assert.ok(!CUSTOM_TOKEN_NAMES.includes(name), name);
  // CSS'teki her renk belirteci turetilir (hicbiri tabandan sizmaz): renk degeri olanlar
  const colourNames = Object.entries(koyu).filter(([n, v]) => !['glass-blur', 'page-bg', 'radius', 'color-scheme'].includes(n) && /^(#|rgba?\()/.test(v)).map(([n]) => n);
  assert.deepEqual([...CUSTOM_TOKEN_NAMES].sort(), colourNames.sort());
});

test('varsayilan renkler tabanin kendi renkleri; hicbir tabanda okunurluk sorunu yok', () => {
  for (const base of CUSTOM_BASES) {
    assert.deepEqual(defaultColors(base), BASES[base].colors);
    const tokens = deriveTokens(base, defaultColors(base));
    assert.deepEqual(Object.keys(tokens).sort(), [...CUSTOM_TOKEN_NAMES].sort());
    for (const v of Object.values(tokens)) assert.match(v, /^#[0-9a-f]{6}([0-9a-f]{2})?$/);
    assert.deepEqual(checkContrast(tokens), [], `${base}: ${JSON.stringify(checkContrast(tokens).slice(0, 3))}`);
    assert.deepEqual(independentFailures(tokens), [], base);
  }
});

test('turetme: girdi rengi oldugu gibi belirtece yazilir, tabana gore durum renkleri gelir', () => {
  const colors = { ...defaultColors('koyu'), bg: '#101010', accent: '#ff8800' };
  const t = deriveTokens('koyu', colors);
  assert.equal(t.bg, '#101010');
  assert.equal(t.accent, '#ff8800');
  assert.equal(t.surface, colors.surface);
  assert.equal(t.text, colors.text);
  assert.equal(t.muted, colors.muted);
  assert.equal(t['own-bubble'], colors.ownBubble);
  assert.equal(t['avatar-fg'], BASES.koyu.fixed['avatar-fg']);
});

test('turetme: bilinmeyen taban koyuya, bozuk renk girdisi atmadan koyu varsayilana duser', () => {
  assert.deepEqual(deriveTokens('mor', defaultColors('koyu')), deriveTokens('koyu', defaultColors('koyu')));
  const t = deriveTokens('koyu', { bg: 'x', surface: null });
  assert.equal(t.bg, BASES.koyu.colors.bg);
});

test('checkContrast: ayni renkli yazi ve zemin, siyah/beyaz zemin yakalanir ve satirlara atfedilir', () => {
  const same = deriveTokens('koyu', { ...defaultColors('koyu'), text: '#0a1018' });
  const f = checkContrast(same);
  assert.ok(f.length > 0);
  const summary = summarizeFailures(f);
  assert.ok(summary.text, 'Yazi satiri uyarili olmali');
  assert.ok(summary.text.ratio < 4.5 && summary.text.min === 4.5);
  assert.match(summary.text.label, /Yazı/);
  for (const [bg, text] of [['#000000', '#000000'], ['#ffffff', '#ffffff'], ['#777777', '#7a7a7a']]) {
    const fails = checkContrast(deriveTokens('koyu', { ...defaultColors('koyu'), bg, surface: bg, text }));
    assert.ok(fails.length > 0, `${bg}/${text}`);
  }
});

test('summarizeFailures: bos girdi bos nesne; satir basina en kotu oran', () => {
  assert.deepEqual(summarizeFailures([]), {});
  const s = summarizeFailures([
    { fg: 'text', bg: 'bg', ratio: 3, min: 4.5, rows: ['text', 'bg'] },
    { fg: 'text', bg: 'surface', ratio: 2, min: 4.5, rows: ['text', 'surface'] },
  ]);
  assert.equal(s.text.ratio, 2);
  assert.equal(s.bg.ratio, 3);
  assert.equal(s.surface.ratio, 2);
  assert.ok(!('accent' in s));
});

// Ozellik testi: rastgele (tohumlu) alti renk. Koruma "gecti" derse bagimsiz hesap da tum ciftleri gecirmeli.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const hex = (n) => `#${Math.round(n).toString(16).padStart(6, '0')}`;
test('ozellik: korumanin gectigi her rastgele renk setinde TUM ciftler bagimsiz hesapla da gecer', () => {
  const rand = rng(12345);
  let passed = 0;
  let failed = 0;
  for (let i = 0; i < 600; i++) {
    const dark = rand() < 0.5;
    const pick = (lo, hi) => {
      const v = Math.floor((lo + rand() * (hi - lo)) * 255);
      const h = rand();
      const c = (x) => Math.max(0, Math.min(255, Math.round(v + (x - 0.5) * 80 * rand())));
      return hex((c(h) << 16) | (c(rand()) << 8) | c(rand()));
    };
    const colors = dark
      ? { bg: pick(0, 0.2), surface: pick(0, 0.25), text: pick(0.7, 1), accent: pick(0.3, 0.9), ownBubble: pick(0, 0.3), muted: pick(0.5, 0.9) }
      : { bg: pick(0.8, 1), surface: pick(0.85, 1), text: pick(0, 0.3), accent: pick(0, 0.5), ownBubble: pick(0.75, 1), muted: pick(0.1, 0.5) };
    const base = rand() < 0.5 ? 'koyu' : 'acik';
    const tokens = deriveTokens(base, colors);
    const mine = checkContrast(tokens);
    const theirs = independentFailures(tokens);
    if (mine.length === 0) {
      passed++;
      assert.deepEqual(theirs, [], `koruma gecti ama bagimsiz hesap gecmedi: ${JSON.stringify(colors)} ${base}`);
    } else {
      failed++;
      assert.ok(theirs.length > 0, `koruma reddetti ama bagimsiz hesap gecti: ${JSON.stringify(colors)} ${base}`);
    }
  }
  assert.ok(passed >= 30, `yeterince gecen ornek yok: ${passed}`);
  assert.ok(failed >= 30, `yeterince reddedilen ornek yok: ${failed}`);
});

test('autoFix: gecerli girdiyi degistirmez; bozuk renk setini esigi saglayana cevirir ve tonu korur', () => {
  const ok = defaultColors('koyu');
  assert.deepEqual(autoFix('koyu', ok), ok);
  const bad = { ...ok, text: '#4a5766', muted: '#3a4656' }; // koyu zeminde okunmaz yazi
  assert.ok(checkContrast(deriveTokens('koyu', bad)).length > 0);
  const fixed = autoFix('koyu', bad);
  assert.deepEqual(checkContrast(deriveTokens('koyu', fixed)), []);
  assert.deepEqual(independentFailures(deriveTokens('koyu', fixed)), []);
  for (const key of ['bg', 'surface', 'accent', 'ownBubble']) assert.equal(fixed[key], bad[key], `${key} degismemeli`);
  // ton (hue) korunur: R,G,B siralamasi ayni kalir (ac ya da koyu cekme ayni tonda)
  const order = (h) => rgb(h).map((v, i) => [v, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[1]).join('');
  assert.equal(order(fixed.text), order(bad.text));
  assert.notEqual(fixed.text, bad.text);
});

test('autoFix: uc durumlarda (siyah=siyah, beyaz=beyaz, bozuk girdi) her zaman esigi saglayan sonuc verir', () => {
  const cases = [
    { bg: '#000000', surface: '#000000', text: '#000000', accent: '#000000', ownBubble: '#000000', muted: '#000000' },
    { bg: '#ffffff', surface: '#ffffff', text: '#ffffff', accent: '#ffffff', ownBubble: '#ffffff', muted: '#ffffff' },
    { bg: '#777777', surface: '#808080', text: '#7a7a7a', accent: '#7c7c7c', ownBubble: '#787878', muted: '#7b7b7b' },
    { bg: '#ff0000', surface: '#00ff00', text: '#0000ff', accent: '#ffff00', ownBubble: '#ff00ff', muted: '#00ffff' },
  ];
  for (const base of CUSTOM_BASES) {
    for (const c of cases) {
      const fixed = autoFix(base, c);
      assert.deepEqual(checkContrast(deriveTokens(base, fixed)), [], `${base} ${JSON.stringify(c)} -> ${JSON.stringify(fixed)}`);
      assert.deepEqual(independentFailures(deriveTokens(base, fixed)), []);
      for (const k of COLOR_KEYS) assert.match(fixed[k], /^#[0-9a-f]{6}$/);
    }
  }
});

test('isHexColor / sanitizeCustom: yalnizca #rrggbb ve tam kayit; bozuk her sey null', () => {
  assert.equal(isHexColor('#a1B2c3'), true);
  for (const bad of ['#12', '#12345', '#1234567', 'red', 'javascript:alert(1)', 'rgb(1,2,3)', '#gggggg', '', null, 5, {}, '#a1b2c3 ']) assert.equal(isHexColor(bad), false, String(bad));

  const good = makeCustom('acik', defaultColors('acik'));
  assert.ok(good);
  assert.deepEqual(sanitizeCustom(good), good);
  assert.deepEqual(sanitizeCustom(JSON.stringify(good)), good);

  // fazladan anahtarlar atilir
  const extra = { ...good, evil: 'x', colors: { ...good.colors, extra: '#000000' }, tokens: { ...good.tokens, extra: '#000000' } };
  assert.deepEqual(sanitizeCustom(extra), good);

  const bads = [
    null, undefined, 5, 'x', '{', '[]', '"abc"', [], {},
    { ...good, base: 'mor' },
    { ...good, base: undefined },
    { ...good, colors: undefined },
    { ...good, colors: { ...good.colors, bg: '#12' } },
    { ...good, colors: { ...good.colors, bg: 'javascript:alert(1)' } },
    { ...good, colors: { ...good.colors, text: 'a'.repeat(5000) } },
    { ...good, colors: { ...good.colors, muted: undefined } },
    { ...good, tokens: undefined },
    { ...good, tokens: { ...good.tokens, bg: 'red' } },
    { ...good, tokens: { ...good.tokens, text: 'url(http://evil)' } },
    { ...good, tokens: { ...good.tokens, border: undefined } },
    { base: 'koyu', colors: 'x', tokens: 'y' },
    JSON.stringify({ ...good, colors: { ...good.colors, bg: '#12' } }),
    'a'.repeat(100000),
    JSON.parse('{"__proto__": {"x": 1}, "base": "koyu"}'),
  ];
  for (const b of bads) assert.equal(sanitizeCustom(b), null, JSON.stringify(b)?.slice(0, 80));
  // buyuk/kucuk harf normalize edilir
  const upper = { ...good, colors: { ...good.colors, bg: good.colors.bg.toUpperCase() } };
  assert.equal(sanitizeCustom(upper).colors.bg, good.colors.bg);
});

test('makeCustom / normalizeCustom: gecerliyse yeniden turetir, okunmazsa ya da bozuksa null', () => {
  const c = makeCustom('koyu', { ...defaultColors('koyu'), accent: '#ff9900' });
  assert.equal(c.base, 'koyu');
  assert.equal(c.tokens.accent, '#ff9900');
  assert.deepEqual(normalizeCustom(c), c);
  // kayitli belirtecler eskimis olsa bile guncel formulle yeniden turetilir
  const stale = { ...c, tokens: { ...c.tokens, border: '#123456' } };
  assert.deepEqual(normalizeCustom(stale).tokens, c.tokens);
  // okunmaz renk kaydi reddedilir
  assert.equal(makeCustom('koyu', { ...defaultColors('koyu'), text: '#0a1018' }), null);
  assert.equal(makeCustom('mor', defaultColors('koyu')), null);
  assert.equal(makeCustom('koyu', { bg: '#12' }), null);
  const unreadable = { base: 'koyu', colors: { ...defaultColors('koyu'), text: '#0a1018' } };
  unreadable.tokens = deriveTokens('koyu', unreadable.colors);
  assert.equal(normalizeCustom(unreadable), null);
  assert.equal(normalizeCustom('bozuk'), null);
});

test('parseHexInput: # olmadan da kabul eder, bosluk kirpar, gecersizi null yapar', () => {
  assert.equal(parseHexInput('#A1B2C3'), '#a1b2c3');
  assert.equal(parseHexInput('a1b2c3'), '#a1b2c3');
  assert.equal(parseHexInput('  #a1b2c3 '), '#a1b2c3');
  for (const bad of ['', '#a1b2c', '#a1b2c3d', 'zzzzzz', 'rgb(0,0,0)', null, undefined, '##a1b2c3']) assert.equal(parseHexInput(bad), null, String(bad));
});

// ---- inceleme dugumleri (2026-12-03): unread korumasi, olu dal, kapsam, alfa

test('unread: yuzeye karsi 3:1 korumasi; kirmizi yuzey + beyaz yazi/vurgu artik reddedilir ya da duzeltilir', () => {
  for (const bg of ['surface', 'hover', 'accent-soft']) {
    assert.ok(CONTRAST_PAIRS.some(([f, b, m]) => f === 'unread' && b === bg && m === 3), `unread/${bg} cifti`);
  }
  const colors = { ...defaultColors('koyu'), surface: '#c03030', text: '#ffffff', accent: '#ffffff' };
  const tokens = deriveTokens('koyu', colors);
  const unreadFails = checkContrast(tokens).filter((f) => f.fg === 'unread');
  assert.deepEqual(unreadFails, [], 'unread turetilirken yuzeye gore ayarlanmali');
  // bagimsiz hesap: unread yuzeyde 3:1
  assert.ok(wcag(colourOf(tokens, 'unread'), colourOf(tokens, 'surface')) >= 3);
  // autoFix her durumda gecen sonuc verir
  assert.deepEqual(checkContrast(deriveTokens('koyu', autoFix('koyu', colors))), []);
});

test('settleToDefaults: hep basarisiz denetimde taban varsayilanina doner; yalniz sorunlu satirlari ceker', () => {
  const defaults = defaultColors('koyu');
  const cur = { ...defaults, bg: '#111111', accent: '#222222' };
  assert.deepEqual(settleToDefaults('koyu', cur, defaults, () => [{ rows: ['bg'] }]), defaults);
  let n = 0;
  const once = () => (n++ === 0 ? [{ rows: ['accent'] }] : []);
  assert.deepEqual(settleToDefaults('koyu', cur, defaults, once), { ...cur, accent: defaults.accent });
  assert.deepEqual(settleToDefaults('koyu', cur, defaults, () => []), cur);
});

test('CONTRAST_PAIRS: CSS kullandigi alinti yazisi (kendi balon) ve cevrimici/cevrimdisi durum ciftlerini kapsar', () => {
  const has = (f, b, min) => CONTRAST_PAIRS.some(([x, y, m]) => x === f && y === b && m >= min);
  assert.ok(has('quote-text', 'quote-bg@own-bubble', 4.5));
  assert.ok(has('quote-text', 'quote-bg@surface', 4.5));
  for (const bg of ['surface', 'hover', 'accent-soft']) assert.ok(has('online', bg, 3), `online/${bg}`);
  for (const bg of ['surface', 'hover', 'accent-soft']) assert.ok(has('offline-ring', bg, 3), `offline-ring/${bg}`);
  // CSS'te gercekten kullaniliyorlar (kapsam yaniltici olmasin)
  assert.match(css, /\.quote[^{]*\{[^}]*var\(--quote-text\)/);
  assert.match(css, /var\(--online\)/);
  assert.match(css, /var\(--offline-ring\)/);
});

test('resolve: alfali belirtec temel zeminin ustune bindirilir (hover/accent-soft -> surface, digerleri -> bg, a@b)', () => {
  const near = (c, r, g, b) => assert.ok(Math.abs(c.r - r) < 1 && Math.abs(c.g - g) < 1 && Math.abs(c.b - b) < 1, JSON.stringify(c));
  const t = { bg: '#ffffff', surface: '#000000', hover: '#ffffff80', 'accent-soft': '#ffffff80', scrim: '#00000080', 'quote-bg': '#ffffff80' };
  near(resolve(t, 'hover'), 128, 128, 128); // surface (siyah) uzerine
  near(resolve(t, 'accent-soft'), 128, 128, 128);
  near(resolve(t, 'scrim'), 127, 127, 127); // varsayilan temel: bg (beyaz)
  near(resolve(t, 'surface'), 0, 0, 0); // opak: aynen
  near(resolve(t, 'quote-bg@surface'), 128, 128, 128);
  // checkContrast alfali zemini bindirilmis haliyle olcer: acik yazi, yari saydam beyaz hover'da okunmaz
  const ok = checkContrast({ ...deriveTokens('koyu', defaultColors('koyu')), hover: '#ffffff80' }).some((f) => f.fg === 'text' && f.bg === 'hover');
  assert.equal(ok, true, 'text, yari saydam beyaz hover uzerinde okunmaz');
});
