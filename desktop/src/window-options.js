// Pencerenin ilk boyanis rengi: web --bg ile ayni (test esitligi denetler), pencere ilk karede
// yanlis renkte parlamasin. theme = cozulmus tema ('koyu' | 'acik'); baska her deger koyu.
const BACKGROUNDS = { koyu: '#0a1018', acik: '#e8edf2' };

export function backgroundFor(theme) {
  return theme === 'acik' ? BACKGROUNDS.acik : BACKGROUNDS.koyu;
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
