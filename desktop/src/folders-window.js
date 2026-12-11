// Klasörler penceresi: saf yardımcılar (electron'a bağlı değil). Pencere, bağlı sunucunun web arayüzünü
// `?view=folders` ile açar (FoldersPanel tek başına); oturum ana pencereyle aynı origin'de paylaşılır.
// Tasarım: docs/superpowers/specs/2026-12-09-ortak-klasorler-design.md §14

import { visibleBounds } from './calendar-window.js';

const DEFAULT_SIZE = { width: 960, height: 620 };
const MIN = { width: 640, height: 420 };
const num = (v) => (Number.isFinite(v) ? Math.round(v) : null);
const clamp = (v, min, max, fallback) => {
  const n = num(v);
  return n === null ? fallback : Math.min(max, Math.max(min, n));
};

// Kayıtlı boyut/konum (config.json `foldersWindow`); bozuk değerler varsayılana ya da sınıra çekilir.
export function foldersBoundsFromConfig(config) {
  const raw = config && typeof config === 'object' && config.foldersWindow && typeof config.foldersWindow === 'object' ? config.foldersWindow : {};
  return {
    width: clamp(raw.width, MIN.width, 4000, DEFAULT_SIZE.width),
    height: clamp(raw.height, MIN.height, 4000, DEFAULT_SIZE.height),
    x: num(raw.x),
    y: num(raw.y),
  };
}

export function withFoldersBounds(config, bounds) {
  const base = config && typeof config === 'object' ? config : {};
  return { ...base, foldersWindow: foldersBoundsFromConfig({ foldersWindow: bounds }) };
}

export function foldersWindowUrl(serverUrl) {
  try {
    const u = new URL(serverUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return `${u.origin}/?view=folders`;
  } catch {
    return null;
  }
}

export function foldersWindowOptions(backgroundColor, bounds = foldersBoundsFromConfig(null), areas = []) {
  return {
    ...visibleBounds(bounds, areas),
    minWidth: MIN.width,
    minHeight: MIN.height,
    resizable: true,
    autoHideMenuBar: true,
    show: false,
    title: 'Ipchat Klasörler',
    backgroundColor,
  };
}

// Ana pencere oturumu bu biçimde ana sürece verir, klasörler penceresi oradan alır (belirteç bellekte tutulur).
// Geçersiz her şey null: pencere "oturum yok" gösterir.
const str = (v, max) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);
export function cleanFoldersSession(value) {
  const v = value && typeof value === 'object' ? value : null;
  const u = v && v.user && typeof v.user === 'object' ? v.user : null;
  const token = v && str(v.token, 512);
  const username = u && str(u.username, 200);
  if (!token || !username || !Number.isInteger(u.id) || u.id < 1) return null;
  const opt = (x) => (typeof x === 'string' && x.length <= 500 ? x : null);
  return {
    token,
    user: { id: u.id, username, isAdmin: u.isAdmin === true, displayName: opt(u.displayName), title: opt(u.title), avatarUrl: opt(u.avatarUrl) },
  };
}
