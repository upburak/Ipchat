// Tema secimi (tasarim 2026-12-02-tema-menusu-design.md). Saf yardimcilar; hicbiri atmaz.
// Secim: duz ('koyu' | 'acik' | 'grafit' | 'kum'), cam ('cam-okyanus' | 'cam-gece' | 'cam-buz' | 'cam-lavanta' |
// 'cam-orman' | 'cam-gunbatimi' | 'cam-nane') ya da 'otomatik'.
// Sayfaya her zaman COZULMUS deger yazilir (data-theme); Otomatik yalnizca Koyu/Acik arasinda cozulur.
// Eski 'ozel' (Ozel tema, kaldirildi) secimi gecersizdir ve Koyu'ya duser.
// web/index.html icindeki erken betik ayni kurallari tekrar eder (test ikisini de calistirir).

export const THEME_CHOICES = [
  'koyu', 'acik', 'grafit', 'kum',
  'cam-okyanus', 'cam-gece', 'cam-buz', 'cam-lavanta', 'cam-orman', 'cam-gunbatimi', 'cam-nane',
  'otomatik',
];
export const THEME_LABELS = {
  koyu: 'Koyu',
  acik: 'Açık',
  grafit: 'Grafit',
  kum: 'Kum',
  'cam-okyanus': 'Okyanus camı',
  'cam-gece': 'Gece camı',
  'cam-buz': 'Buz camı',
  'cam-lavanta': 'Lavanta camı',
  'cam-orman': 'Orman camı',
  'cam-gunbatimi': 'Gün batımı camı',
  'cam-nane': 'Nane camı',
  otomatik: 'Otomatik',
};
// Menudeki gruplar (tasarim 2026-12-03 §3): baslikli iki grup, sonra baslıksız Otomatik
export const THEME_GROUPS = [
  { label: 'Düz', choices: ['koyu', 'acik', 'grafit', 'kum'] },
  { label: 'Cam', choices: ['cam-okyanus', 'cam-gece', 'cam-buz', 'cam-lavanta', 'cam-orman', 'cam-gunbatimi', 'cam-nane'] },
  { label: null, choices: ['otomatik'] },
];
const LIGHT_THEMES = ['acik', 'kum', 'cam-buz', 'cam-lavanta', 'cam-nane'];

// color-scheme ailesi: Acik, Kum, Buz, Lavanta ve Nane acik; digerleri (bozuk deger dahil) koyu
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

export function resolveTheme(choice, prefersDark) {
  const c = normalizeTheme(choice);
  if (c === 'otomatik') return prefersDark ? 'koyu' : 'acik';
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

function setResolved(env, resolved) {
  const scheme = isLightTheme(resolved) ? 'light' : 'dark';
  if (env.root) {
    env.root.dataset.theme = resolved;
    if (env.root.style) env.root.style.colorScheme = scheme;
  }
  if (env.meta) env.meta.content = scheme;
}

let stopLive = () => {};

// Secimi uygular ve cozulmus degeri dondurur. Otomatik'te isletim sistemi ayari
// degisince canli gunceller; baska bir secime gecince (ya da applyTheme.stop()) dinleyici kalkar.
export function applyTheme(choice, env = defaultEnv()) {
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
  const resolved = c === 'otomatik' ? resolveTheme(c, mql ? Boolean(mql.matches) : true) : resolveTheme(c, false);
  setResolved(env, resolved);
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
  if (syncOk && !(pending && localOk)) return { choice: sync.theme, from: 'sync' };
  return { choice: localOk ? stored : DEFAULT_THEME, from: 'local' };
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

// ------------------------------------------------ uygulamadaki gecerli secim

let current = DEFAULT_THEME;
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
  applyTheme(choice, env);
  storeTheme(choice, storage);
  notify(choice);
}

// Kopruye yazar; yazamazsa bekleyen isareti koyar (sonraki acilista yerel secim kazanir)
let pushSeq = 0; // her yazima artan numara: yalniz EN SON yazimin sonucu isareti belirler
function pushToBridge(bridge, storage, { choice }) {
  const seq = ++pushSeq;
  const job = (async () => (choice ? saveBridgeTheme(bridge, choice) : true))();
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

// Acilis: erken betik (index.html) temayi ilk boyanistan once uyguladi; burada ayni karar (decideInitialTheme)
// eszamanli olarak yinelenir (yanip sonme olmasin) ve Otomatik dinleyicisi kurulur. Sonra masaustu kopru yaniti
// (getTheme) farkliysa o kazanir. Kopru beklenirken kullanici secim yaparsa kullanicinin secimi kalir.
// Masaustu yazimi onceki oturumda basarisiz olduysa (bekleyen isareti) yerel secim kazanir ve kopruye
// yeniden gonderilir.
export async function initTheme({ env, storage, bridge = defaultBridge() } = {}) {
  const stored = readStoredTheme(storage);
  const raw = readRawStoredTheme(storage);
  const decided = decideInitialTheme({ sync: readThemeSync(bridge), stored: raw, pending: isPending(storage) });
  setCurrent(decided.choice, { env, storage });
  const started = generation;
  const fromBridge = await loadBridgeTheme(bridge);
  if (started !== generation) return current;
  if (isPending(storage)) {
    pushToBridge(bridge, storage, { choice: stored });
    return current;
  }
  const picked = pickInitialTheme({ bridge: fromBridge, stored: current });
  if (picked !== current) setCurrent(picked, { env, storage });
  return current;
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
