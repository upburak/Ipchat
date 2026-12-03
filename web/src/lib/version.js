// Arayüzün derlendiği sürüm (vite.config.js `define` ile gömülür). Testte/derlemesiz ortamda tanımsızdır.
export const formatVersion = (v) => (typeof v === 'string' && /^\d+\.\d+\.\d+/.test(v) ? `Ipchat v${v}` : '');

export const APP_VERSION_LABEL = formatVersion(typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '');
