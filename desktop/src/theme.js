// Tema secimi masaustu tarafi (tasarim 2026-12-02-tema-menusu-design.md §5). Saf islevler.
// Secim config.json'da `theme` alaninda durur; gecersiz ya da eksikse 'koyu' (varsayilan).

// Web ile ayni liste (test esitligi denetler); cam temalar tasarim 2026-12-03
export const THEME_CHOICES = [
  'koyu', 'acik', 'grafit', 'kum',
  'cam-okyanus', 'cam-gece', 'cam-buz', 'cam-lavanta', 'cam-orman', 'cam-gunbatimi', 'cam-nane',
  'otomatik',
];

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
// prefers-color-scheme bunu izler (Otomatik = 'system').
export function themeSourceFor(choice) {
  return {
    koyu: 'dark',
    acik: 'light',
    grafit: 'dark',
    kum: 'light',
    'cam-okyanus': 'dark',
    'cam-gece': 'dark',
    'cam-buz': 'light',
    'cam-lavanta': 'light',
    'cam-orman': 'dark',
    'cam-gunbatimi': 'dark',
    'cam-nane': 'light',
    otomatik: 'system',
  }[normalizeTheme(choice)];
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
