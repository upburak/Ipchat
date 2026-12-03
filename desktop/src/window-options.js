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

export function backgroundFor(theme) {
  return Object.hasOwn(BACKGROUNDS, theme) ? BACKGROUNDS[theme] : BACKGROUNDS.koyu;
}

export function windowOptions(theme = 'koyu') {
  return {
    width: 800,
    height: 620,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    autoHideMenuBar: true,
    title: 'Ipchat',
    show: false,
    backgroundColor: backgroundFor(theme),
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
