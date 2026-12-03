// Tema secimi masaustu tarafi (tasarim 2026-12-02-tema-menusu-design.md §5). Saf islevler.
// Secim config.json'da `theme` alaninda durur; gecersiz ya da eksikse 'koyu' (varsayilan).

// Web ile ayni liste (test esitligi denetler); cam temalar tasarim 2026-12-03
export const THEME_CHOICES = ['koyu', 'acik', 'cam-okyanus', 'cam-gece', 'cam-buz', 'cam-lavanta', 'ozel', 'otomatik'];

export function normalizeTheme(value) {
  return typeof value === 'string' && THEME_CHOICES.includes(value) ? value : 'koyu';
}

export function themeFromConfig(config) {
  return normalizeTheme(config?.theme);
}

// Gecersiz secim yazilmaz (null doner); gecerliyse diger ayarlar korunarak yeni nesne.
export function withTheme(config, choice) {
  if (typeof choice !== 'string' || !THEME_CHOICES.includes(choice)) return null;
  return { ...(config ?? {}), theme: choice };
}

// Electron nativeTheme.themeSource: pencere cercevesi, sistem pencereleri ve sayfalardaki
// prefers-color-scheme bunu izler (Otomatik = 'system'). Ozel tema kayitli tabanina (koyu/acik) uyar.
export function themeSourceFor(choice, custom = null) {
  if (normalizeTheme(choice) === 'ozel') return custom?.base === 'acik' ? 'light' : 'dark';
  return {
    koyu: 'dark',
    acik: 'light',
    'cam-okyanus': 'dark',
    'cam-gece': 'dark',
    'cam-buz': 'light',
    'cam-lavanta': 'light',
    otomatik: 'system',
  }[normalizeTheme(choice)];
}

// Masaustu sayfalarina (connect.html, welcome.html) ?theme= ile giden deger: bu sayfalar yalnizca
// taban temalarin renklerini bilir; Ozel secimde kayitli TABAN gider (ozel renkler bu sayfalara tasinmaz).
export function pageThemeFor(choice, custom = null) {
  const c = normalizeTheme(choice);
  if (c === 'ozel') return custom?.base === 'acik' ? 'acik' : 'koyu';
  return c;
}

export function resolveDesktopTheme(choice, shouldUseDarkColors) {
  const c = normalizeTheme(choice);
  if (c === 'otomatik') return shouldUseDarkColors ? 'koyu' : 'acik';
  return c;
}

// Tema koprusunu yalnizca bagli sunucunun sayfasi (web arayuzu) ve uygulamanin kendi
// sayfalari (connect.html, welcome.html) kullanabilir.
export function isThemeSender(senderUrl, serverUrl, ownPageUrls) {
  if (typeof senderUrl !== 'string') return false;
  if (ownPageUrls.some((page) => senderUrl.startsWith(page))) return true;
  if (typeof serverUrl !== 'string') return false;
  try {
    return new URL(senderUrl).origin === new URL(serverUrl).origin;
  } catch {
    return false;
  }
}

// ---- Ozel tema (tasarim 2026-12-03-tema-ozellestirme-design.md)
// Kayit bicimi ve denetimi web/src/lib/theme-custom.js ile AYNI olmali (test web sanitizeCustom ile
// ayni kararlari verdigini denetler); okunurluk korumasi web'dedir, burada yalnizca bicim denetlenir.
export const CUSTOM_BASES = ['koyu', 'acik'];
export const COLOR_KEYS = ['bg', 'surface', 'text', 'accent', 'ownBubble', 'muted'];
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

export function sanitizeCustomConfig(raw) {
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
    if (!Object.hasOwn(rawColors, k) || typeof rawColors[k] !== 'string' || !HEX6.test(rawColors[k])) return null;
    colors[k] = rawColors[k].toLowerCase();
  }
  const tokens = {};
  for (const name of CUSTOM_TOKEN_NAMES) {
    if (!Object.hasOwn(rawTokens, name) || typeof rawTokens[name] !== 'string' || !HEX_TOKEN.test(rawTokens[name])) return null;
    tokens[name] = rawTokens[name].toLowerCase();
  }
  return { base: v.base, colors, tokens };
}

export function customFromConfig(config) {
  return sanitizeCustomConfig(config?.themeCustom);
}

// Gecersiz kayit yazilmaz (null doner); gecerliyse diger ayarlar korunarak yeni nesne.
export function withCustom(config, custom) {
  const clean = sanitizeCustomConfig(custom);
  if (!clean) return null;
  return { ...(config ?? {}), themeCustom: clean };
}
