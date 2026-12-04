// Pencerenin ilk boyanis rengi: web --bg ile ayni (test esitligi denetler), pencere ilk karede
// yanlis renkte parlamasin. Cam temalarda --bg, --page-bg degradesinin UST rengidir.
// theme = cozulmus tema (Otomatik degil); bilinmeyen her deger koyu.
const BACKGROUNDS = {
  koyu: '#0a1018',
  acik: '#e8edf2',
  'cam-okyanus': '#0b1620',
  'cam-gece': '#121326',
  'cam-buz': '#e3edf5',
  'cam-lavanta': '#ebe6f4',
};

// Ozel temada ilk boyanis rengi kullanicinin sectigi Zemin'dir (#rrggbb degilse koyu)
export function backgroundFor(theme, custom = null) {
  if (theme === 'ozel') {
    const bg = custom?.colors?.bg;
    return typeof bg === 'string' && /^#[0-9a-f]{6}$/i.test(bg) ? bg.toLowerCase() : BACKGROUNDS.koyu;
  }
  return Object.hasOwn(BACKGROUNDS, theme) ? BACKGROUNDS[theme] : BACKGROUNDS.koyu;
}

export function windowOptions(theme = 'koyu', custom = null) {
  return {
    width: 880,
    height: 682,
    center: true,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    autoHideMenuBar: true,
    title: 'Ipchat',
    show: false,
    backgroundColor: backgroundFor(theme, custom),
  };
}

export function webPreferences(preloadPath) {
  return {
    preload: preloadPath,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    backgroundThrottling: false,
  };
}
