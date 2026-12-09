import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  THEME_CHOICES,
  THEME_LABELS,
  THEME_GROUPS,
  isLightTheme,
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  isThemeChoice,
  normalizeTheme,
  resolveTheme,
  readStoredTheme,
  storeTheme,
  applyTheme,
  pickInitialTheme,
  loadBridgeTheme,
  saveBridgeTheme,
  chooseTheme,
  initTheme,
  getThemeChoice,
  subscribeTheme,
} from '../src/lib/theme.js';

// Sahte localStorage
function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
}
const throwingStorage = {
  getItem() {
    throw new Error('SecurityError');
  },
  setItem() {
    throw new Error('QuotaExceededError');
  },
};

// Sahte belge ve matchMedia
function fakeEnv(prefersDark) {
  const listeners = new Set();
  const mql = {
    matches: prefersDark,
    addEventListener: (type, fn) => type === 'change' && listeners.add(fn),
    removeEventListener: (type, fn) => type === 'change' && listeners.delete(fn),
  };
  const env = {
    root: { dataset: {}, style: {} },
    meta: { content: 'dark' },
    matchMedia: (q) => {
      assert.equal(q, '(prefers-color-scheme: dark)');
      return mql;
    },
    listeners,
    setDark(value) {
      mql.matches = value;
      for (const fn of [...listeners]) fn({ matches: value });
    },
  };
  return env;
}

test('secenekler, etiketler ve varsayilan', () => {
  assert.deepEqual(THEME_CHOICES, [
    'koyu', 'acik', 'grafit', 'kum',
    'cam-okyanus', 'cam-gece', 'cam-buz', 'cam-lavanta', 'cam-orman', 'cam-gunbatimi', 'cam-nane',
    'otomatik',
  ]);
  assert.deepEqual(THEME_LABELS, {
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
  });
  assert.equal(DEFAULT_THEME, 'koyu');
  assert.equal(THEME_STORAGE_KEY, 'ipchat-theme');
});

test('isThemeChoice / normalizeTheme: yalnizca on iki deger', () => {
  for (const c of THEME_CHOICES) {
    assert.equal(isThemeChoice(c), true);
    assert.equal(normalizeTheme(c), c);
  }
  for (const bad of ['', 'dark', 'light', 'Koyu', 'acik ', 'cam', 'cam-', 'cam-mor', 'Cam-Buz', 'cam-buz ', null, undefined, 1, {}, ['koyu'], 'toString', '__proto__']) {
    assert.equal(isThemeChoice(bad), false, String(bad));
    assert.equal(normalizeTheme(bad), 'koyu', String(bad));
  }
});

test('resolveTheme: Otomatik isletim sistemini izler, gecersiz deger koyu', () => {
  assert.equal(resolveTheme('koyu', false), 'koyu');
  assert.equal(resolveTheme('koyu', true), 'koyu');
  assert.equal(resolveTheme('acik', true), 'acik');
  assert.equal(resolveTheme('acik', false), 'acik');
  assert.equal(resolveTheme('otomatik', true), 'koyu');
  assert.equal(resolveTheme('otomatik', false), 'acik');
  // Cam temalar oldugu gibi kalir; Otomatik yalnizca Koyu/Acik arasinda cozulur
  for (const cam of ['cam-okyanus', 'cam-gece', 'cam-buz', 'cam-lavanta', 'cam-orman', 'cam-gunbatimi', 'cam-nane']) {
    assert.equal(resolveTheme(cam, true), cam);
    assert.equal(resolveTheme(cam, false), cam);
  }
  assert.equal(resolveTheme('cam-mor', false), 'koyu');
  assert.equal(resolveTheme('bozuk', false), 'koyu');
  assert.equal(resolveTheme(undefined, false), 'koyu');
});

test('THEME_GROUPS: Duz (dort), Cam (yedi), sonra Otomatik; her secenek tam bir kez; Ozel tema yok', () => {
  assert.deepEqual(THEME_GROUPS, [
    { label: 'Düz', choices: ['koyu', 'acik', 'grafit', 'kum'] },
    { label: 'Cam', choices: ['cam-okyanus', 'cam-gece', 'cam-buz', 'cam-lavanta', 'cam-orman', 'cam-gunbatimi', 'cam-nane'] },
    { label: null, choices: ['otomatik'] },
  ]);
  assert.equal(isThemeChoice('ozel'), false); // eski kayit Koyu'ya duser
  assert.deepEqual(THEME_GROUPS.flatMap((g) => g.choices), THEME_CHOICES);
});

test('isLightTheme: acik, Kum, Buz, Lavanta ve Nane acik ailedir; digerleri ve bozuk deger koyu', () => {
  for (const light of ['acik', 'kum', 'cam-buz', 'cam-lavanta', 'cam-nane']) assert.equal(isLightTheme(light), true, light);
  for (const dark of ['koyu', 'grafit', 'cam-okyanus', 'cam-gece', 'cam-orman', 'cam-gunbatimi', 'otomatik', 'bozuk', 'ozel', undefined]) assert.equal(isLightTheme(dark), false, String(dark));
});

test('applyTheme: cam temalarda data-theme, color-scheme ailesine gore ve meta uyar', () => {
  const env = fakeEnv(true);
  for (const [theme, scheme] of [['cam-okyanus', 'dark'], ['cam-gece', 'dark'], ['cam-buz', 'light'], ['cam-lavanta', 'light']]) {
    assert.equal(applyTheme(theme, env), theme);
    assert.equal(env.root.dataset.theme, theme);
    assert.equal(env.root.style.colorScheme, scheme, theme);
    assert.equal(env.meta.content, scheme, theme);
    assert.equal(env.listeners.size, 0);
  }
  // Otomatik cam temaya cozulmez (yalnizca koyu/acik)
  env.root.dataset.theme = 'x';
  assert.equal(applyTheme('otomatik', env), 'koyu');
  assert.equal(applyTheme('cam-mor', env), 'koyu');
  applyTheme.stop();
});

test('readStoredTheme: kayit yoksa, bozuksa ya da depolama atiyorsa koyu', () => {
  assert.equal(readStoredTheme(memoryStorage()), 'koyu');
  assert.equal(readStoredTheme(memoryStorage({ 'ipchat-theme': 'acik' })), 'acik');
  assert.equal(readStoredTheme(memoryStorage({ 'ipchat-theme': 'otomatik' })), 'otomatik');
  assert.equal(readStoredTheme(memoryStorage({ 'ipchat-theme': 'cam-buz' })), 'cam-buz');
  assert.equal(readStoredTheme(memoryStorage({ 'ipchat-theme': 'cam-mor' })), 'koyu');
  assert.equal(readStoredTheme(memoryStorage({ 'ipchat-theme': '"acik"' })), 'koyu');
  assert.equal(readStoredTheme(throwingStorage), 'koyu');
  assert.equal(readStoredTheme(null), 'koyu');
  assert.equal(readStoredTheme({}), 'koyu');
});

test('storeTheme: gecerli degeri yazar, gecersizi yazmaz, depolama atinca false', () => {
  const s = memoryStorage();
  assert.equal(storeTheme('acik', s), true);
  assert.equal(s.data['ipchat-theme'], 'acik');
  assert.equal(storeTheme('mor', s), false);
  assert.equal(s.data['ipchat-theme'], 'acik');
  assert.equal(storeTheme('koyu', throwingStorage), false);
  assert.equal(storeTheme('koyu', null), false);
});

test('readStoredTheme/storeTheme varsayilan depolama yokken (node) atmaz', () => {
  assert.equal(readStoredTheme(), 'koyu');
  assert.equal(storeTheme('acik'), false);
});

test('applyTheme: data-theme cozulmus degeri, color-scheme ve meta uyar', () => {
  const env = fakeEnv(false);
  assert.equal(applyTheme('acik', env), 'acik');
  assert.equal(env.root.dataset.theme, 'acik');
  assert.equal(env.root.style.colorScheme, 'light');
  assert.equal(env.meta.content, 'light');
  assert.equal(applyTheme('koyu', env), 'koyu');
  assert.equal(env.root.dataset.theme, 'koyu');
  assert.equal(env.root.style.colorScheme, 'dark');
  assert.equal(env.meta.content, 'dark');
  assert.equal(applyTheme('bozuk', env), 'koyu');
  assert.equal(env.listeners.size, 0, 'Otomatik degilken dinleyici olmamali');
});

test('applyTheme Otomatik: isletim sistemi degisince canli gunceller, baska secime gecince dinleyici kalkar', () => {
  const env = fakeEnv(true);
  assert.equal(applyTheme('otomatik', env), 'koyu');
  assert.equal(env.root.dataset.theme, 'koyu');
  assert.equal(env.listeners.size, 1);
  env.setDark(false);
  assert.equal(env.root.dataset.theme, 'acik');
  assert.equal(env.meta.content, 'light');
  env.setDark(true);
  assert.equal(env.root.dataset.theme, 'koyu');
  // ikinci kez Otomatik: dinleyici birikmez
  applyTheme('otomatik', env);
  assert.equal(env.listeners.size, 1);
  applyTheme('acik', env);
  assert.equal(env.listeners.size, 0);
  env.setDark(true);
  assert.equal(env.root.dataset.theme, 'acik', 'Acik secildiyse isletim sistemi degisimi etkilemez');
});

test('applyTheme: donen durdurma islevi dinleyiciyi kaldirir (bilesen kapaninca)', () => {
  const env = fakeEnv(false);
  applyTheme('otomatik', env);
  assert.equal(env.listeners.size, 1);
  applyTheme.stop();
  assert.equal(env.listeners.size, 0);
  applyTheme.stop(); // ikinci kez zararsiz
});

test('applyTheme: eski addListener API ve matchMedia yoklugu', () => {
  const added = [];
  const removed = [];
  const env = {
    root: { dataset: {}, style: {} },
    meta: null,
    matchMedia: () => ({ matches: false, addListener: (fn) => added.push(fn), removeListener: (fn) => removed.push(fn) }),
  };
  assert.equal(applyTheme('otomatik', env), 'acik');
  assert.equal(added.length, 1);
  applyTheme('koyu', env);
  assert.equal(removed.length, 1);
  // matchMedia yoksa Otomatik koyuya duser, atmaz
  const bare = { root: { dataset: {}, style: {} } };
  assert.equal(applyTheme('otomatik', bare), 'koyu');
  assert.equal(bare.root.dataset.theme, 'koyu');
  // matchMedia atarsa da atmaz
  const broken = { root: { dataset: {}, style: {} }, matchMedia: () => { throw new Error('x'); } };
  assert.equal(applyTheme('otomatik', broken), 'koyu');
  applyTheme.stop();
});

test('pickInitialTheme: masaustu ayari kazanir, yoksa yerel kayit, o da yoksa koyu', () => {
  assert.equal(pickInitialTheme({ bridge: 'acik', stored: 'koyu' }), 'acik');
  assert.equal(pickInitialTheme({ bridge: null, stored: 'otomatik' }), 'otomatik');
  assert.equal(pickInitialTheme({ bridge: 'mor', stored: 'acik' }), 'acik');
  assert.equal(pickInitialTheme({}), 'koyu');
  assert.equal(pickInitialTheme(), 'koyu');
});

test('loadBridgeTheme: kopru yok, eski kopru, hata ve gecersiz deger null; gecerli deger doner', async () => {
  assert.equal(await loadBridgeTheme(undefined), null);
  assert.equal(await loadBridgeTheme({}), null); // eski masaustu istemcisi: getTheme yok
  assert.equal(await loadBridgeTheme({ getTheme: async () => 'acik' }), 'acik');
  assert.equal(await loadBridgeTheme({ getTheme: async () => 'mor' }), null);
  assert.equal(await loadBridgeTheme({ getTheme: async () => ({ error: 'İzin verilmedi' }) }), null);
  assert.equal(await loadBridgeTheme({ getTheme: async () => { throw new Error('ipc'); } }), null);
  assert.equal(await loadBridgeTheme({ getTheme: () => { throw new Error('sync'); } }), null);
});

test('saveBridgeTheme: hicbir durumda atmaz, gecersiz degeri gondermez', async () => {
  const sent = [];
  await saveBridgeTheme({ setTheme: async (c) => sent.push(c) }, 'acik');
  await saveBridgeTheme({ setTheme: async (c) => sent.push(c) }, 'mor');
  assert.deepEqual(sent, ['acik']);
  await saveBridgeTheme(undefined, 'acik');
  await saveBridgeTheme({}, 'acik');
  await saveBridgeTheme({ setTheme: async () => { throw new Error('ipc'); } }, 'acik');
  await saveBridgeTheme({ setTheme: () => { throw new Error('sync'); } }, 'acik');
});

test('index.html erken betigi ayni anahtari ve degerleri kullanir (yanip sonme yok)', () => {
  const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');
  const script = /<script>([\s\S]*?)<\/script>/.exec(html);
  assert.ok(script, 'index.html icinde satir ici tema betigi yok');
  const head = html.slice(0, html.indexOf('</head>'));
  assert.ok(head.includes(script[0]), 'tema betigi <head> icinde olmali (ilk boyanistan once)');
  assert.ok(head.indexOf(script[0]) < head.search(/<script type="module"|<link/) || head.search(/<script type="module"|<link/) === -1);
  const body = script[1];
  assert.match(body, /ipchat-theme/);
  assert.match(body, /prefers-color-scheme: dark/);
  assert.match(body, /try\s*\{/);
  for (const c of ['koyu', 'acik', 'otomatik', 'grafit', 'kum', 'cam-okyanus', 'cam-gece', 'cam-buz', 'cam-lavanta', 'cam-orman', 'cam-gunbatimi', 'cam-nane']) assert.ok(body.includes(`'${c}'`), c);
});

// Erken betik gercekten calistirilir: sahte belgeyle her secim dogru data-theme verir, atmaz.
test('index.html erken betigi calisir: kayitli secim, Otomatik ve engelli depolama', () => {
  const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');
  const body = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
  const run = ({ stored, dark, throws }) => {
    const root = { dataset: { theme: 'koyu' }, style: {} };
    const meta = { content: 'dark' };
    const document = { documentElement: root, querySelector: () => meta };
    const localStorage = { getItem: (k) => { if (throws) throw new Error('blocked'); return k === 'ipchat-theme' ? stored : null; } };
    const matchMedia = () => ({ matches: dark });
    const window = { localStorage, matchMedia };
    new Function('window', 'document', 'localStorage', 'matchMedia', body)(window, document, localStorage, matchMedia);
    return [root.dataset.theme, root.style.colorScheme, meta.content];
  };
  assert.deepEqual(run({ stored: null, dark: false }), ['koyu', 'dark', 'dark']);
  assert.deepEqual(run({ stored: 'acik', dark: true }), ['acik', 'light', 'light']);
  assert.deepEqual(run({ stored: 'otomatik', dark: false }), ['acik', 'light', 'light']);
  assert.deepEqual(run({ stored: 'otomatik', dark: true }), ['koyu', 'dark', 'dark']);
  assert.deepEqual(run({ stored: 'mor', dark: false }), ['koyu', 'dark', 'dark']);
  assert.deepEqual(run({ stored: 'cam-okyanus', dark: false }), ['cam-okyanus', 'dark', 'dark']);
  assert.deepEqual(run({ stored: 'cam-gece', dark: false }), ['cam-gece', 'dark', 'dark']);
  assert.deepEqual(run({ stored: 'cam-buz', dark: true }), ['cam-buz', 'light', 'light']);
  assert.deepEqual(run({ stored: 'cam-lavanta', dark: true }), ['cam-lavanta', 'light', 'light']);
  assert.deepEqual(run({ stored: 'cam-mor', dark: false }), ['koyu', 'dark', 'dark']);
  assert.deepEqual(run({ stored: 'constructor', dark: false }), ['koyu', 'dark', 'dark']);
  assert.deepEqual(run({ stored: 'acik', dark: false, throws: true }), ['koyu', 'dark', 'dark']);
});

test('chooseTheme: uygular, yerel kayda ve kopruye yazar, aboneleri haberdar eder', async () => {
  const env = fakeEnv(false);
  const storage = memoryStorage();
  const sent = [];
  const bridge = { setTheme: async (c) => sent.push(c) };
  const seen = [];
  const stop = subscribeTheme((c) => seen.push(c));
  assert.equal(chooseTheme('acik', { env, storage, bridge }), 'acik');
  await Promise.resolve();
  assert.equal(getThemeChoice(), 'acik');
  assert.equal(env.root.dataset.theme, 'acik');
  assert.equal(storage.data['ipchat-theme'], 'acik');
  assert.deepEqual(sent, ['acik']);
  assert.deepEqual(seen, ['acik']);
  // gecersiz secim hicbir sey degistirmez
  assert.equal(chooseTheme('mor', { env, storage, bridge }), 'acik');
  assert.deepEqual(seen, ['acik']);
  // depolama atsa da tema uygulanir
  assert.equal(chooseTheme('otomatik', { env, storage: throwingStorage, bridge }), 'otomatik');
  assert.equal(env.root.dataset.theme, 'acik');
  stop();
  chooseTheme('koyu', { env, storage, bridge });
  assert.deepEqual(seen, ['acik', 'otomatik'], 'abonelikten cikinca haber gelmemeli');
  applyTheme.stop();
});

test('initTheme: masaustu ayari yerel kayittan farkliysa kazanir ve yerel kayda yazilir, kopruye geri yazilmaz', async () => {
  const env = fakeEnv(false);
  const storage = memoryStorage({ 'ipchat-theme': 'koyu' });
  const sent = [];
  const bridge = { getTheme: async () => 'acik', setTheme: async (c) => sent.push(c) };
  assert.equal(await initTheme({ env, storage, bridge }), 'acik');
  assert.equal(env.root.dataset.theme, 'acik');
  assert.equal(storage.data['ipchat-theme'], 'acik');
  assert.deepEqual(sent, []);
  applyTheme.stop();
});

test('initTheme: kopru yoksa ya da eski istemciyse yerel kayit; kopru beklerken kullanici secerse onun secimi kalir', async () => {
  const env = fakeEnv(true);
  assert.equal(await initTheme({ env, storage: memoryStorage({ 'ipchat-theme': 'otomatik' }), bridge: undefined }), 'otomatik');
  assert.equal(env.root.dataset.theme, 'koyu');
  assert.equal(env.listeners.size, 1, 'Otomatik icin canli dinleyici kurulmali');
  assert.equal(await initTheme({ env, storage: memoryStorage({ 'ipchat-theme': 'acik' }), bridge: {} }), 'acik');
  assert.equal(await initTheme({ env, storage: throwingStorage, bridge: {} }), 'koyu');

  let release;
  const slow = { getTheme: () => new Promise((r) => { release = r; }), setTheme: async () => {} };
  const storage = memoryStorage();
  const pending = initTheme({ env, storage, bridge: slow });
  chooseTheme('acik', { env, storage, bridge: slow });
  release('otomatik');
  assert.equal(await pending, 'acik');
  assert.equal(env.root.dataset.theme, 'acik');
  applyTheme.stop();
});
