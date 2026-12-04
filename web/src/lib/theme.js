// Tema secimi (tasarim 2026-12-02-tema-menusu-design.md). Saf yardimcilar; hicbiri atmaz.
// Secim: 'koyu' | 'acik' | 'cam-okyanus' | 'cam-gece' | 'cam-buz' | 'cam-lavanta' | 'ozel' | 'otomatik'.
// Sayfaya her zaman COZULMUS deger yazilir (data-theme); Otomatik yalnizca Koyu/Acik arasinda cozulur.
// 'ozel' (tasarim 2026-12-03-tema-ozellestirme-design.md): data-theme kayitli ozel temanin TABANI
// (koyu | acik) olur, turetilmis belirtecler documentElement.style uzerine satir ici yazilir.
// web/index.html icindeki erken betik ayni kurallari tekrar eder (test ikisini de calistirir).
import { CUSTOM_STORAGE_KEY, CUSTOM_TOKEN_NAMES, normalizeCustom, makeCustom as makeCustomSafe, deriveTokens, checkContrast } from './theme-custom.js';

export const THEME_CHOICES = ['koyu', 'acik', 'cam-okyanus', 'cam-gece', 'cam-buz', 'cam-lavanta', 'ozel', 'otomatik'];
export const THEME_LABELS = {
  koyu: 'Koyu',
  acik: 'Açık',
  'cam-okyanus': 'Okyanus camı',
  'cam-gece': 'Gece camı',
  'cam-buz': 'Buz camı',
  'cam-lavanta': 'Lavanta camı',
  ozel: 'Özel',
  otomatik: 'Otomatik',
};
export const CUSTOM_ACTION_LABEL = 'Özelleştir…';
// Menudeki gruplar (tasarim 2026-12-03 §3): baslikli iki grup, sonra baslıksız Otomatik
export const THEME_GROUPS = [
  { label: 'Düz', choices: ['koyu', 'acik'] },
  { label: 'Cam', choices: ['cam-okyanus', 'cam-gece', 'cam-buz', 'cam-lavanta'] },
  // action: menude Ozel'in altina "Ozellestir…" maddesi gelir
  { label: 'Kendi renklerin', choices: ['ozel'], action: 'customize' },
  { label: null, choices: ['otomatik'] },
];
const LIGHT_THEMES = ['acik', 'cam-buz', 'cam-lavanta'];

// color-scheme ailesi: Acik, Buz ve Lavanta acik; digerleri (bozuk deger dahil) koyu
export function isLightTheme(value) {
  return typeof value === 'string' && LIGHT_THEMES.includes(value);
}
export const DEFAULT_THEME = 'koyu';
export const THEME_STORAGE_KEY = 'ipchat-theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

export function isThemeChoice(value) {
  return typeof value === 'string' && THEME_CHOICES.includes(value);
}

export function normalizeTheme(value) {
  return isThemeChoice(value) ? value : DEFAULT_THEME;
}

export function resolveTheme(choice, prefersDark, custom = null) {
  const c = normalizeTheme(choice);
  if (c === 'otomatik') return prefersDark ? 'koyu' : 'acik';
  if (c === 'ozel') return custom?.base === 'acik' ? 'acik' : 'koyu';
  return c;
}

// localStorage'a erisim bile atabilir (gizli pencere, engellenmis site verisi).
function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readStoredTheme(storage = defaultStorage()) {
  try {
    return normalizeTheme(storage?.getItem?.(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME;
  }
}

export function storeTheme(choice, storage = defaultStorage()) {
  if (!isThemeChoice(choice) || typeof storage?.setItem !== 'function') return false;
  try {
    storage.setItem(THEME_STORAGE_KEY, choice);
    return true;
  } catch {
    return false;
  }
}

export const THEME_PENDING_KEY = 'ipchat-theme-pending';

export function readStoredCustom(storage = defaultStorage()) {
  try {
    return normalizeCustom(storage?.getItem?.(CUSTOM_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function storeCustom(custom, storage = defaultStorage()) {
  const clean = normalizeCustom(custom);
  if (!clean || typeof storage?.setItem !== 'function') return false;
  try {
    storage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

// Masaustu config.json yazimi basarisiz olursa yerel secim kazansin diye isaret (sonraki acilista kopru degeri ezmesin)
function setPending(on, storage = defaultStorage()) {
  try {
    if (on) storage?.setItem?.(THEME_PENDING_KEY, '1');
    else storage?.removeItem?.(THEME_PENDING_KEY);
  } catch {
    /* depolama yoksa isaret de yok */
  }
}
function isPending(storage = defaultStorage()) {
  try {
    return storage?.getItem?.(THEME_PENDING_KEY) === '1';
  } catch {
    return false;
  }
}

function defaultEnv() {
  const doc = globalThis.document;
  return {
    root: doc?.documentElement ?? null,
    meta: doc?.querySelector?.('meta[name="color-scheme"]') ?? null,
    matchMedia: typeof globalThis.matchMedia === 'function' ? (q) => globalThis.matchMedia(q) : null,
  };
}

// Ozel temanin satir ici belirtecleri: yalnizca ozel secili ve kayit gecerliyken yazilir, aksi halde hepsi kaldirilir
function setCustomTokens(env, tokens) {
  const style = env.root?.style;
  if (!style) return;
  try {
    for (const name of CUSTOM_TOKEN_NAMES) {
      if (tokens) style.setProperty?.(`--${name}`, tokens[name]);
      else style.removeProperty?.(`--${name}`);
    }
  } catch {
    /* sahte/eski ortam */
  }
}

function setResolved(env, resolved, tokens = null) {
  const scheme = isLightTheme(resolved) ? 'light' : 'dark';
  if (env.root) {
    env.root.dataset.theme = resolved;
    if (env.root.style) env.root.style.colorScheme = scheme;
  }
  if (env.meta) env.meta.content = scheme;
  setCustomTokens(env, tokens);
}

let stopLive = () => {};

// Secimi uygular ve cozulmus degeri dondurur. Otomatik'te isletim sistemi ayari
// degisince canli gunceller; baska bir secime gecince (ya da applyTheme.stop()) dinleyici kalkar.
export function applyTheme(choice, env = defaultEnv(), custom = null) {
  stopLive();
  stopLive = () => {};
  const c = normalizeTheme(choice);
  let mql = null;
  if (c === 'otomatik' && typeof env.matchMedia === 'function') {
    try {
      mql = env.matchMedia(DARK_QUERY);
    } catch {
      mql = null;
    }
  }
  // matchMedia yoksa Otomatik koyuya duser (varsayilan tema)
  const resolved = c === 'otomatik' ? resolveTheme(c, mql ? Boolean(mql.matches) : true) : resolveTheme(c, false, custom);
  setResolved(env, resolved, c === 'ozel' && custom ? custom.tokens : null);
  if (mql) {
    const onChange = (e) => setResolved(env, resolveTheme('otomatik', Boolean(e?.matches ?? mql.matches)));
    try {
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onChange);
        stopLive = () => mql.removeEventListener('change', onChange);
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(onChange);
        stopLive = () => mql.removeListener(onChange);
      }
    } catch {
      stopLive = () => {};
    }
  }
  return resolved;
}

applyTheme.stop = () => {
  try {
    stopLive();
  } catch {
    /* yok say */
  }
  stopLive = () => {};
};

// Acilista hangi secim boyanir: TEK karar yeri (web/index.html erken betigi ayni kurali tekrar eder; test
// ikisini karsilastirir). Masaustu eszamanli degeri (themeSync) oncelikli; bekleyen isaret (masaustu yazimi
// basarisiz oldu) ve gecerli yerel kayit varsa yerel kazanir. from: 'sync' | 'local'.
export function decideInitialTheme({ sync, stored, pending = false } = {}) {
  const syncOk = Boolean(sync) && typeof sync === 'object' && isThemeChoice(sync.theme);
  const localOk = isThemeChoice(stored);
  if (syncOk && !(pending && localOk)) return { choice: sync.theme, custom: sync.custom ?? null, from: 'sync' };
  return { choice: localOk ? stored : DEFAULT_THEME, custom: null, from: 'local' };
}

// Masaustunde ana surecin config.json'u kazanir (tasarim §5); yoksa bu bilgisayardaki kayit.
export function pickInitialTheme({ bridge, stored } = {}) {
  if (isThemeChoice(bridge)) return bridge;
  return normalizeTheme(stored);
}

// window.ipchat koprusu: tarayicida yok, eski masaustu istemcisinde getTheme/setTheme yok.
export async function loadBridgeTheme(bridge) {
  try {
    if (typeof bridge?.getTheme !== 'function') return null;
    const value = await bridge.getTheme();
    return isThemeChoice(value) ? value : null;
  } catch {
    return null;
  }
}

// Doner: true = yazildi ya da yazilacak kopru yok (eski istemci); false = kopru var ama yazamadi.
// Hata secimi engellemez, yerel kayit yine yazilir; false bekleyen yazim isareti icin kullanilir.
export async function saveBridgeTheme(bridge, choice) {
  try {
    if (!isThemeChoice(choice) || typeof bridge?.setTheme !== 'function') return true;
    const result = await bridge.setTheme(choice);
    return !result?.error;
  } catch {
    return false;
  }
}

export async function loadBridgeCustom(bridge) {
  try {
    if (typeof bridge?.getCustomTheme !== 'function') return null;
    return normalizeCustom(await bridge.getCustomTheme());
  } catch {
    return null;
  }
}

export async function saveBridgeCustom(bridge, custom) {
  try {
    const clean = normalizeCustom(custom);
    if (!clean || typeof bridge?.setCustomTheme !== 'function') return true;
    const result = await bridge.setCustomTheme(clean);
    return !result?.error;
  } catch {
    return false;
  }
}

// ------------------------------------------------ uygulamadaki gecerli secim

let current = DEFAULT_THEME;
let currentCustom = null; // gecerli kayitli ozel tema ({ base, colors, tokens }) ya da null
let generation = 0; // kullanicinin her seciminde artar: gec gelen kopru yaniti onu ezmesin
const subscribers = new Set();

const defaultBridge = () => {
  try {
    return globalThis.window?.ipchat;
  } catch {
    return undefined;
  }
};

export function getThemeChoice() {
  return current;
}

export function getCustom() {
  return currentCustom;
}

export function subscribeTheme(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

function notify(choice) {
  for (const fn of [...subscribers]) {
    try {
      fn(choice);
    } catch {
      /* abone hatasi digerlerini durdurmaz */
    }
  }
}

function setCurrent(choice, { env, storage }) {
  current = choice;
  applyTheme(choice, env, currentCustom);
  storeTheme(choice, storage);
  notify(choice);
}

// Kopruye yazar; yazamazsa bekleyen isareti koyar (sonraki acilista yerel secim kazanir)
let pushSeq = 0; // her yazima artan numara: yalniz EN SON yazimin sonucu isareti belirler
function pushToBridge(bridge, storage, { choice, custom }) {
  const seq = ++pushSeq;
  const job = (async () => {
    let ok = true;
    if (custom) ok = (await saveBridgeCustom(bridge, custom)) && ok;
    if (choice) ok = (await saveBridgeTheme(bridge, choice)) && ok;
    return ok;
  })();
  job.then((ok) => { if (seq === pushSeq) setPending(!ok, storage); }).catch(() => {});
  return job;
}

// Kullanicinin secimi: hemen uygular, bu bilgisayarda saklar ve masaustu koprusune yazar.
export function chooseTheme(choice, { env, storage, bridge = defaultBridge() } = {}) {
  if (!isThemeChoice(choice)) return current;
  generation++;
  setCurrent(choice, { env, storage });
  pushToBridge(bridge, storage, { choice });
  return current;
}

// Ozel temayi kaydeder ve secer. Renkler okunmuyorsa (koruma) kaydedilmez ve null doner.
export function saveCustomTheme(base, colors, { env, storage, bridge = defaultBridge() } = {}) {
  const custom = makeCustomSafe(base, colors);
  if (!custom) return null;
  generation++;
  currentCustom = custom;
  storeCustom(custom, storage);
  setCurrent('ozel', { env, storage });
  pushToBridge(bridge, storage, { custom, choice: 'ozel' });
  return custom;
}

// Canli onizleme: yalniz okunurlugu gecen renkler uygulanir (pencerenin kendisi okunmaz olmasin);
// gecmiyorsa sayfa son iyi gorunumde kalir. Kaydetmez, aboneleri haberdar etmez.
export function previewCustom(base, colors, { env } = {}) {
  const tokens = deriveTokens(base, colors);
  const failures = checkContrast(tokens);
  if (failures.length === 0) {
    applyTheme('ozel', env, { base, colors, tokens });
    return { applied: true, failures, tokens };
  }
  return { applied: false, failures, tokens };
}

// Onizlemeyi bitirir: kayitli (gecerli) secime ve ozel temaya geri doner
export function endPreview({ env } = {}) {
  applyTheme(current, env, currentCustom);
}

// Acilis: erken betik (index.html) temayi ilk boyanistan once uyguladi; burada ayni karar (decideInitialTheme)
// eszamanli olarak yinelenir (yanip sonme olmasin) ve Otomatik dinleyicisi kurulur. Sonra masaustu kopru yaniti
// (getTheme/getCustomTheme) farkliysa o kazanir. Kopru beklenirken kullanici secim yaparsa kullanicinin secimi
// kalir. Masaustu yazimi onceki oturumda basarisiz olduysa (bekleyen isareti) yerel secim kazanir ve kopruye
// yeniden gonderilir. Kayitli ozel tema okunmuyorsa secim de gercekten Koyu'ya duser.
export async function initTheme({ env, storage, bridge = defaultBridge() } = {}) {
  const stored = readStoredTheme(storage);
  const raw = readRawStoredTheme(storage);
  const decided = decideInitialTheme({ sync: readThemeSync(bridge), stored: raw, pending: isPending(storage) });
  const storedCustom = readStoredCustom(storage);
  currentCustom = decided.from === 'sync' ? (normalizeCustom(decided.custom) ?? (decided.choice === 'ozel' ? null : storedCustom)) : storedCustom;
  setCurrent(settleChoice(decided.choice), { env, storage });
  const started = generation;
  const [fromBridge, customFromBridge] = await Promise.all([loadBridgeTheme(bridge), loadBridgeCustom(bridge)]);
  if (started !== generation) return current;
  if (isPending(storage)) {
    pushToBridge(bridge, storage, { choice: stored, custom: currentCustom });
    return current;
  }
  const nextCustom = customFromBridge ?? currentCustom;
  const customChanged = JSON.stringify(nextCustom) !== JSON.stringify(currentCustom);
  if (customChanged) {
    currentCustom = nextCustom;
    storeCustom(nextCustom, storage);
  }
  const picked = settleChoice(pickInitialTheme({ bridge: fromBridge, stored: current }));
  if (picked !== current || customChanged) setCurrent(settleChoice(picked), { env, storage });
  return current;
}

// Gecerli kayitli ozel tema yokken 'ozel' secimi Koyu'ya duser (menu de dogru gosterir)
function settleChoice(choice) {
  return choice === 'ozel' && !currentCustom ? DEFAULT_THEME : choice;
}

function readRawStoredTheme(storage = defaultStorage()) {
  try {
    return storage?.getItem?.(THEME_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

function readThemeSync(bridge) {
  try {
    return bridge?.themeSync;
  } catch {
    return undefined;
  }
}
