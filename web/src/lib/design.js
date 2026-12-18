// Arayuz tasarimi (yerlesim) secimi: Derin Turkuaz, Ferah Kampus, Kompakt Masa.
// Tema (renkler) ile bagimsizdir: tasarim yalnizca yerlesimi, yogunlugu ve kose yuvarlakligini degistirir,
// renkler her zaman secili temanin belirteclerinden (var(--...)) gelir. Saf yardimcilar; hicbiri atmaz.
// Sayfaya <html data-design="..."> olarak yazilir. web/index.html icindeki erken betik ayni kurali tekrar eder
// (test ikisini karsilastirir).

export const DESIGN_CHOICES = ['turkuaz', 'ferah', 'kompakt'];
export const DESIGN_LABELS = {
  turkuaz: 'Derin Turkuaz',
  ferah: 'Ferah Kampüs',
  kompakt: 'Kompakt Masa',
};
export const DESIGN_HINTS = {
  turkuaz: 'Üç sütun: liste, sohbet ve sağda sohbet özeti',
  ferah: 'Üst araç çubuğu ve filtreli liste',
  kompakt: 'Simge rıhtımı, yoğun satırlar ve durum şeridi',
};
export const DEFAULT_DESIGN = 'turkuaz';
export const DESIGN_STORAGE_KEY = 'ipchat-design';

export function isDesignChoice(value) {
  return typeof value === 'string' && DESIGN_CHOICES.includes(value);
}

export function normalizeDesign(value) {
  return isDesignChoice(value) ? value : DEFAULT_DESIGN;
}

// localStorage'a erisim bile atabilir (gizli pencere, engellenmis site verisi).
function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readStoredDesign(storage = defaultStorage()) {
  try {
    return normalizeDesign(storage?.getItem?.(DESIGN_STORAGE_KEY));
  } catch {
    return DEFAULT_DESIGN;
  }
}

export function storeDesign(choice, storage = defaultStorage()) {
  if (!isDesignChoice(choice) || typeof storage?.setItem !== 'function') return false;
  try {
    storage.setItem(DESIGN_STORAGE_KEY, choice);
    return true;
  } catch {
    return false;
  }
}

// Acilis karari: masaustu koprusunun eszamanli degeri (themeSync.design) gecerliyse o, yoksa yerel kayit,
// o da yoksa varsayilan. index.html erken betigi ayni kurali uygular.
export function decideInitialDesign({ sync, stored } = {}) {
  const fromSync = sync && typeof sync === 'object' ? sync.design : undefined;
  if (isDesignChoice(fromSync)) return fromSync;
  return normalizeDesign(stored);
}

function defaultRoot() {
  try {
    return globalThis.document?.documentElement ?? null;
  } catch {
    return null;
  }
}

export function applyDesign(choice, root = defaultRoot()) {
  const design = normalizeDesign(choice);
  if (root?.dataset) root.dataset.design = design;
  return design;
}

// Klavye kisayolu: Alt+Shift+1/2/3. Yazi alanindayken (input, textarea, contenteditable, select) hic
// calismaz; Ctrl/Cmd basiliyken de calismaz (sistem kisayollariyla cakismasin). Doner: tasarim ya da null.
const SHORTCUT_CODES = { Digit1: 'turkuaz', Digit2: 'ferah', Digit3: 'kompakt' };

export function isEditableTarget(target) {
  if (!target || typeof target !== 'object') return false;
  if (target.isContentEditable === true) return true;
  const tag = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function designFromShortcut(event) {
  if (!event || typeof event !== 'object') return null;
  if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return null;
  if (event.repeat) return null;
  if (isEditableTarget(event.target)) return null;
  return SHORTCUT_CODES[event.code] ?? null;
}

// Ferah Kampus listesindeki filtre sekmeleri (Tumu / Okunmamis / Gruplar / Kisiler).
export const ROSTER_FILTERS = ['all', 'unread', 'groups', 'people'];
export const ROSTER_FILTER_LABELS = { all: 'Tümü', unread: 'Okunmamış', groups: 'Gruplar', people: 'Kişiler' };

export function normalizeRosterFilter(value) {
  return ROSTER_FILTERS.includes(value) ? value : 'all';
}

// Kisi ve grup listelerini secili filtreye gore daraltir. unread: { 'user:3': 2, 'group:5': 1 }.
export function filterRoster({ contacts = [], groups = [], unread = {}, filter = 'all' } = {}) {
  const f = normalizeRosterFilter(filter);
  const counts = unread && typeof unread === 'object' ? unread : {};
  const hasUnread = (key) => Number(counts[key]) > 0;
  const people = Array.isArray(contacts) ? contacts : [];
  const grs = Array.isArray(groups) ? groups : [];
  return {
    contacts: f === 'groups' ? [] : f === 'unread' ? people.filter((c) => hasUnread(`user:${c?.id}`)) : people,
    groups: f === 'people' ? [] : f === 'unread' ? grs.filter((g) => hasUnread(`group:${g?.id}`)) : grs,
  };
}

// Okunmamis sayisi rozeti: 0/gecersiz -> '' (rozet yok), 1-99 -> sayi, 100+ -> '99+'.
export function unreadBadgeText(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return '';
  return v > 99 ? '99+' : String(Math.floor(v));
}

// Ana alanda hangi bolum gorunur: ayni anda tek bolum secili gorunsun (kisi satiri yalnizca sohbet gorunurken).
export function mainView({ showAdmin = false, showFolders = false } = {}) {
  if (showAdmin) return 'admin';
  if (showFolders) return 'folders';
  return 'chat';
}

// Derin Turkuaz sag paneli: acik sohbetin son dosyalari (en yenisi once). Temizlenmis ve bilgi satiri
// mesajlari atlanir; isOwn (files.js isOwnUploadUrl) yabanci adresleri eler. Hic atmaz.
export function recentAttachments(messages, { limit = 6, isOwn = () => true } = {}) {
  if (!Array.isArray(messages)) return [];
  const out = [];
  for (let i = messages.length - 1; i >= 0 && out.length < limit; i--) {
    const m = messages[i];
    if (!m || typeof m !== 'object') continue;
    if (m.kind === 'system' || m.file_cleaned_at) continue;
    if (typeof m.file_url !== 'string' || !m.file_url) continue;
    let own = false;
    try {
      own = Boolean(isOwn(m.file_url));
    } catch {
      own = false;
    }
    if (own) out.push(m);
  }
  return out;
}

// Sunucu adresinden kisa etiket (ornek: 'https://192.168.1.14:3000' -> '192.168.1.14:3000'); bozuksa ''.
export function serverLabel(url) {
  if (typeof url !== 'string' || !url) return '';
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

// ------------------------------------------------ uygulamadaki gecerli secim

let current = DEFAULT_DESIGN;
const subscribers = new Set();

const defaultBridge = () => {
  try {
    return globalThis.window?.ipchat;
  } catch {
    return undefined;
  }
};

export function getDesign() {
  return current;
}

export function subscribeDesign(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

function setCurrent(choice, { root, storage } = {}) {
  current = applyDesign(choice, root);
  storeDesign(current, storage);
  for (const fn of [...subscribers]) {
    try {
      fn(current);
    } catch {
      /* abone hatasi digerlerini durdurmaz */
    }
  }
}

// Kullanicinin secimi: hemen uygular, saklar, masaustu koprusu varsa ona da yazar (hata secimi engellemez).
export function chooseDesign(choice, { root, storage, bridge = defaultBridge() } = {}) {
  if (!isDesignChoice(choice)) return current;
  setCurrent(choice, { root, storage });
  try {
    const r = typeof bridge?.setDesign === 'function' ? bridge.setDesign(choice) : null;
    if (r && typeof r.catch === 'function') r.catch(() => {});
  } catch {
    /* kopru yazamadi: yerel kayit yine de kaldi */
  }
  return current;
}

function readSync(bridge) {
  try {
    return bridge?.themeSync;
  } catch {
    return undefined;
  }
}

function readRaw(storage = defaultStorage()) {
  try {
    return storage?.getItem?.(DESIGN_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

// Acilis: erken betik (index.html) data-design'i zaten yazdi; burada ayni karar yinelenir.
export function initDesign({ root, storage, bridge = defaultBridge() } = {}) {
  setCurrent(decideInitialDesign({ sync: readSync(bridge), stored: readRaw(storage) }), { root, storage });
  return current;
}
