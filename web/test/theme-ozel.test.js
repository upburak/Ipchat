import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  THEME_CHOICES,
  THEME_LABELS,
  THEME_GROUPS,
  CUSTOM_ACTION_LABEL,
  resolveTheme,
  applyTheme,
  readStoredCustom,
  storeCustom,
  loadBridgeCustom,
  saveBridgeCustom,
  saveBridgeTheme,
  chooseTheme,
  saveCustomTheme,
  previewCustom,
  endPreview,
  getCustom,
  getThemeChoice,
  initTheme,
  decideInitialTheme,
  subscribeTheme,
  THEME_PENDING_KEY,
} from '../src/lib/theme.js';
import { CUSTOM_STORAGE_KEY, CUSTOM_TOKEN_NAMES, defaultColors, makeCustom, deriveTokens } from '../src/lib/theme-custom.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}
const throwingStorage = {
  getItem() { throw new Error('SecurityError'); },
  setItem() { throw new Error('QuotaExceededError'); },
  removeItem() { throw new Error('SecurityError'); },
};
function fakeEnv(prefersDark = false) {
  const props = {};
  const listeners = new Set();
  const mql = {
    matches: prefersDark,
    addEventListener: (t, fn) => t === 'change' && listeners.add(fn),
    removeEventListener: (t, fn) => t === 'change' && listeners.delete(fn),
  };
  return {
    props,
    listeners,
    root: {
      dataset: {},
      style: {
        setProperty: (k, v) => { props[k] = v; },
        removeProperty: (k) => { delete props[k]; },
      },
    },
    meta: { content: 'dark' },
    matchMedia: () => mql,
  };
}
const custom = makeCustom('acik', { ...defaultColors('acik'), accent: '#7a2fa0' });
assert.ok(custom, 'test ozel temasi gecerli olmali');

test('Ozel secimi listede: THEME_CHOICES, etiket, menu grubu; Otomatik son', () => {
  assert.deepEqual(THEME_CHOICES, ['koyu', 'acik', 'cam-okyanus', 'cam-gece', 'cam-buz', 'cam-lavanta', 'ozel', 'otomatik']);
  assert.equal(THEME_LABELS.ozel, 'Özel');
  assert.deepEqual(THEME_GROUPS, [
    { label: 'Düz', choices: ['koyu', 'acik'] },
    { label: 'Cam', choices: ['cam-okyanus', 'cam-gece', 'cam-buz', 'cam-lavanta'] },
    { label: 'Kendi renklerin', choices: ['ozel'], action: 'customize' },
    { label: null, choices: ['otomatik'] },
  ]);
  assert.deepEqual(THEME_GROUPS.flatMap((g) => g.choices), THEME_CHOICES);
  assert.equal(CUSTOM_ACTION_LABEL, 'Özelleştir…');
});

test('resolveTheme: ozel, kayitli ozel temanin tabanina cozulur; kayit yoksa koyu', () => {
  assert.equal(resolveTheme('ozel', true, custom), 'acik');
  assert.equal(resolveTheme('ozel', false, makeCustom('koyu', defaultColors('koyu'))), 'koyu');
  assert.equal(resolveTheme('ozel', false, null), 'koyu');
  assert.equal(resolveTheme('ozel', false), 'koyu');
  assert.equal(resolveTheme('otomatik', false, custom), 'acik', 'Otomatik ozel temayi secmez');
  assert.equal(resolveTheme('otomatik', true, custom), 'koyu');
});

test('applyTheme ozel: data-theme taban adi, color-scheme tabana gore, belirtecler satir ici; baska temaya gecince temizlenir', () => {
  const env = fakeEnv();
  assert.equal(applyTheme('ozel', env, custom), 'acik');
  assert.equal(env.root.dataset.theme, 'acik');
  assert.equal(env.root.style.colorScheme, 'light');
  assert.equal(env.meta.content, 'light');
  assert.deepEqual(Object.keys(env.props).sort(), [...CUSTOM_TOKEN_NAMES].map((n) => `--${n}`).sort());
  assert.equal(env.props['--accent'], '#7a2fa0');
  // Koyu tabanli ozel
  const dark = makeCustom('koyu', defaultColors('koyu'));
  assert.equal(applyTheme('ozel', env, dark), 'koyu');
  assert.equal(env.root.style.colorScheme, 'dark');
  // Baska temaya gecis: satir ici belirtecler kalkar
  assert.equal(applyTheme('acik', env, custom), 'acik');
  assert.deepEqual(env.props, {});
  // Kayit yoksa ozel secimi koyuya duser ve belirtec yazmaz
  assert.equal(applyTheme('ozel', env, null), 'koyu');
  assert.deepEqual(env.props, {});
  // Otomatik de belirtec yazmaz
  applyTheme('ozel', env, custom);
  assert.equal(applyTheme('otomatik', env, custom), 'acik');
  assert.deepEqual(env.props, {});
  applyTheme.stop();
});

test('applyTheme: style.setProperty olmayan eski/sahte ortamda atmaz', () => {
  const env = { root: { dataset: {}, style: {} }, meta: { content: '' }, matchMedia: null };
  assert.equal(applyTheme('ozel', env, custom), 'acik');
  assert.equal(applyTheme('koyu', env, null), 'koyu');
});

test('readStoredCustom / storeCustom: gecerli kayit, bozuk JSON, engelli depolama', () => {
  const storage = memoryStorage();
  assert.equal(storeCustom(custom, storage), true);
  assert.deepEqual(readStoredCustom(storage), custom);
  assert.equal(CUSTOM_STORAGE_KEY, 'ipchat-theme-custom');
  assert.ok(CUSTOM_STORAGE_KEY in storage.data);
  assert.equal(readStoredCustom(memoryStorage({ [CUSTOM_STORAGE_KEY]: '{bozuk' })), null);
  assert.equal(readStoredCustom(memoryStorage({ [CUSTOM_STORAGE_KEY]: JSON.stringify({ ...custom, base: 'mor' }) })), null);
  assert.equal(readStoredCustom(memoryStorage()), null);
  assert.equal(readStoredCustom(throwingStorage), null);
  assert.equal(storeCustom(custom, throwingStorage), false);
  assert.equal(storeCustom({ base: 'koyu' }, storage), false, 'gecersiz kayit yazilmaz');
  assert.equal(storeCustom(null, storage), false);
});

test('loadBridgeCustom / saveBridgeCustom / saveBridgeTheme: kopru yok, eski kopru, hata, gecersiz deger', async () => {
  assert.deepEqual(await loadBridgeCustom({ getCustomTheme: async () => custom }), custom);
  assert.equal(await loadBridgeCustom({ getCustomTheme: async () => ({ error: 'x' }) }), null);
  assert.equal(await loadBridgeCustom({ getCustomTheme: async () => ({ ...custom, base: 'mor' }) }), null);
  assert.equal(await loadBridgeCustom({ getCustomTheme: async () => { throw new Error('ipc'); } }), null);
  assert.equal(await loadBridgeCustom({}), null);
  assert.equal(await loadBridgeCustom(undefined), null);

  const sent = [];
  const bridge = { setCustomTheme: async (c) => { sent.push(c); return { ok: true }; } };
  assert.equal(await saveBridgeCustom(bridge, custom), true);
  assert.deepEqual(sent, [custom]);
  assert.equal(await saveBridgeCustom(bridge, { base: 'koyu' }), true, 'gecersiz kayit gonderilmez ama hata sayilmaz');
  assert.equal(sent.length, 1);
  assert.equal(await saveBridgeCustom({ setCustomTheme: async () => ({ error: 'Kaydedilemedi' }) }, custom), false);
  assert.equal(await saveBridgeCustom({ setCustomTheme: async () => { throw new Error('ipc'); } }, custom), false);
  assert.equal(await saveBridgeCustom({}, custom), true, 'eski istemci: kopru yok, bekleyen yazim sayilmaz');
  assert.equal(await saveBridgeCustom(undefined, custom), true);

  assert.equal(await saveBridgeTheme({ setTheme: async () => ({ ok: true }) }, 'acik'), true);
  assert.equal(await saveBridgeTheme({ setTheme: async () => ({ error: 'Tema kaydedilemedi' }) }, 'acik'), false);
  assert.equal(await saveBridgeTheme({ setTheme: async () => { throw new Error('x'); } }, 'acik'), false);
  assert.equal(await saveBridgeTheme({}, 'acik'), true);
});

test('chooseTheme ozel: kayitli ozel temayla uygular', () => {
  const env = fakeEnv();
  const storage = memoryStorage({ [CUSTOM_STORAGE_KEY]: JSON.stringify(custom) });
  // once kayitli ozeli yukle
  return initTheme({ env, storage, bridge: undefined }).then(() => {
    assert.deepEqual(getCustom(), custom);
    chooseTheme('ozel', { env, storage, bridge: undefined });
    assert.equal(env.root.dataset.theme, 'acik');
    assert.equal(env.props['--accent'], '#7a2fa0');
    assert.equal(storage.data['ipchat-theme'], 'ozel');
    chooseTheme('koyu', { env, storage, bridge: undefined });
    assert.deepEqual(env.props, {});
    applyTheme.stop();
  });
});

test('saveCustomTheme: gecerliyi kaydeder (yerel + kopru, once ozel sonra secim), uygular, haber verir; okunmazi reddeder', async () => {
  const env = fakeEnv();
  const storage = memoryStorage();
  const order = [];
  const bridge = {
    setCustomTheme: async (c) => { order.push(['custom', c.base]); return { ok: true }; },
    setTheme: async (t) => { order.push(['theme', t]); return { ok: true }; },
  };
  const seen = [];
  const stop = subscribeTheme((c) => seen.push(c));
  const colors = { ...defaultColors('koyu'), accent: '#ff8800' };
  const saved = saveCustomTheme('koyu', colors, { env, storage, bridge });
  assert.equal(saved.tokens.accent, '#ff8800');
  assert.equal(getThemeChoice(), 'ozel');
  assert.deepEqual(getCustom(), saved);
  assert.equal(env.props['--accent'], '#ff8800');
  assert.equal(storage.data['ipchat-theme'], 'ozel');
  assert.deepEqual(JSON.parse(storage.data[CUSTOM_STORAGE_KEY]), saved);
  assert.deepEqual(seen, ['ozel']);
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(order, [['custom', 'koyu'], ['theme', 'ozel']]);

  // okunmaz renk: reddedilir, hicbir sey degismez
  const before = { ...env.props };
  assert.equal(saveCustomTheme('koyu', { ...colors, text: '#0a1018' }, { env, storage, bridge }), null);
  assert.deepEqual(env.props, before);
  assert.deepEqual(getCustom(), saved);
  stop();
  applyTheme.stop();
});

test('previewCustom / endPreview: yalniz okunur renk uygulanir; vazgecince onceki hale doner; kaydedilmez', () => {
  const env = fakeEnv();
  const storage = memoryStorage();
  chooseTheme('acik', { env, storage, bridge: undefined });
  const good = previewCustom('koyu', { ...defaultColors('koyu'), accent: '#00cc66' }, { env });
  assert.equal(good.applied, true);
  assert.equal(good.failures.length, 0);
  assert.equal(env.root.dataset.theme, 'koyu');
  assert.equal(env.props['--accent'], '#00cc66');
  assert.equal(storage.data['ipchat-theme'], 'acik', 'onizleme kaydedilmez');
  assert.ok(!(CUSTOM_STORAGE_KEY in storage.data));
  const lastGood = { ...env.props };

  // okunmaz: uygulanmaz, sayfa son iyi onizlemede kalir, hatalar doner
  const bad = previewCustom('koyu', { ...defaultColors('koyu'), text: '#0a1018' }, { env });
  assert.equal(bad.applied, false);
  assert.ok(bad.failures.length > 0);
  assert.deepEqual(env.props, lastGood);

  endPreview({ env });
  assert.equal(env.root.dataset.theme, 'acik');
  assert.deepEqual(env.props, {});
  applyTheme.stop();
});

test('initTheme: yerel ozel kayit; kopru ozeli yerelden farkliysa kopru kazanir ve yerele yazilir', async () => {
  const env = fakeEnv();
  const local = makeCustom('koyu', defaultColors('koyu'));
  const storage = memoryStorage({ 'ipchat-theme': 'ozel', [CUSTOM_STORAGE_KEY]: JSON.stringify(local) });
  const bridge = { getTheme: async () => 'ozel', getCustomTheme: async () => custom, setTheme: async () => ({ ok: true }), setCustomTheme: async () => ({ ok: true }) };
  assert.equal(await initTheme({ env, storage, bridge }), 'ozel');
  assert.deepEqual(getCustom(), custom);
  assert.equal(env.root.dataset.theme, 'acik');
  assert.deepEqual(JSON.parse(storage.data[CUSTOM_STORAGE_KEY]), custom);
  // kopru ozel vermezse (eski istemci/bos config) yerel kayit kalir
  const env2 = fakeEnv();
  assert.equal(await initTheme({ env: env2, storage: memoryStorage({ 'ipchat-theme': 'ozel', [CUSTOM_STORAGE_KEY]: JSON.stringify(local) }), bridge: { getTheme: async () => 'ozel', getCustomTheme: async () => null } }), 'ozel');
  assert.deepEqual(getCustom(), local);
  // bozuk kayit: ozel secimi gercekten koyuya duser (menu de Koyu gosterir), atmaz
  const env3 = fakeEnv();
  assert.equal(await initTheme({ env: env3, storage: memoryStorage({ 'ipchat-theme': 'ozel', [CUSTOM_STORAGE_KEY]: '{bozuk' }), bridge: undefined }), 'koyu');
  assert.equal(getThemeChoice(), 'koyu');
  assert.equal(getCustom(), null);
  assert.equal(env3.root.dataset.theme, 'koyu');
  assert.deepEqual(env3.props, {});
  applyTheme.stop();
});

test('bekleyen kopru yazimi: kopru yazamazsa isaret konur; sonraki acilista yerel secim kazanir ve yeniden gonderilir', async () => {
  const env = fakeEnv();
  const storage = memoryStorage();
  const failing = { setTheme: async () => ({ error: 'Tema kaydedilemedi' }) };
  chooseTheme('acik', { env, storage, bridge: failing });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(storage.data[THEME_PENDING_KEY], '1');

  // masaustunde config.json eski ('koyu') degeri tutuyor; yerel secim kazanmali ve kopruye geri yazilmali
  const sent = [];
  const bridge = { getTheme: async () => 'koyu', setTheme: async (c) => { sent.push(c); return { ok: true }; } };
  assert.equal(await initTheme({ env, storage, bridge }), 'acik');
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(sent, ['acik']);
  assert.ok(!(THEME_PENDING_KEY in storage.data), 'basarili yazimdan sonra isaret kalkar');
  // isaret yokken kopru kazanir (onceki davranis)
  assert.equal(await initTheme({ env, storage, bridge }), 'koyu');

  // basarili yazim isareti temizler
  chooseTheme('acik', { env, storage, bridge: failing });
  await new Promise((r) => setTimeout(r, 0));
  chooseTheme('koyu', { env, storage, bridge: { setTheme: async () => ({ ok: true }) } });
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(!(THEME_PENDING_KEY in storage.data));
  applyTheme.stop();
});

test('index.html erken betigi: ozel tema belirtecleri ilk boyanista uygulanir; bozuk kayit koyu', () => {
  const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');
  const body = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
  assert.match(body, /ipchat-theme-custom/);
  const run = ({ stored, custom: c, bridge, dark = false, throws = false }) => {
    const props = {};
    const root = { dataset: { theme: 'koyu' }, style: { setProperty: (k, v) => { props[k] = v; } } };
    const meta = { content: 'dark' };
    const document = { documentElement: root, querySelector: () => meta };
    const localStorage = {
      getItem: (k) => {
        if (throws) throw new Error('blocked');
        return k === 'ipchat-theme' ? stored ?? null : k === 'ipchat-theme-custom' ? c ?? null : null;
      },
    };
    const matchMedia = () => ({ matches: dark });
    const window = { localStorage, matchMedia, ipchat: bridge };
    new Function('window', 'document', 'localStorage', 'matchMedia', body)(window, document, localStorage, matchMedia);
    return { theme: root.dataset.theme, scheme: root.style.colorScheme, meta: meta.content, props };
  };
  const good = JSON.stringify(custom);
  let r = run({ stored: 'ozel', custom: good });
  assert.equal(r.theme, 'acik');
  assert.equal(r.scheme, 'light');
  assert.equal(r.meta, 'light');
  assert.deepEqual(Object.keys(r.props).sort(), CUSTOM_TOKEN_NAMES.map((n) => `--${n}`).sort());
  assert.equal(r.props['--accent'], '#7a2fa0');
  // ozel secili degilse belirtec yazilmaz
  r = run({ stored: 'acik', custom: good });
  assert.deepEqual(r.props, {});
  // bozuk / eksik / tehlikeli kayit: koyu, belirtec yok
  for (const bad of ['{bozuk', null, JSON.stringify({ ...custom, base: 'mor' }), JSON.stringify({ ...custom, tokens: { ...custom.tokens, bg: 'url(http://evil)' } }), JSON.stringify({ ...custom, tokens: { ...custom.tokens, bg: undefined } })]) {
    r = run({ stored: 'ozel', custom: bad });
    assert.equal(r.theme, 'koyu', String(bad));
    assert.deepEqual(r.props, {}, String(bad));
  }
  // bilinmeyen anahtar yazilmaz
  r = run({ stored: 'ozel', custom: JSON.stringify({ ...custom, tokens: { ...custom.tokens, 'x-evil': '#000000' } }) });
  assert.ok(!('--x-evil' in r.props));
  // masaustu eszamanli kopru (preload): yerel kayittan once gelir; origin degisiminde bile dogru tema
  r = run({ stored: null, bridge: { themeSync: { theme: 'ozel', custom } } });
  assert.equal(r.theme, 'acik');
  assert.equal(r.props['--accent'], '#7a2fa0');
  r = run({ stored: 'koyu', bridge: { themeSync: { theme: 'acik', custom: null } } });
  assert.equal(r.theme, 'acik');
  // gecersiz kopru verisi yerel kayda doner; engelli depolama koyu
  r = run({ stored: 'acik', bridge: { themeSync: { theme: 'mor' } } });
  assert.equal(r.theme, 'acik');
  r = run({ stored: 'acik', bridge: { themeSync: 5 } });
  assert.equal(r.theme, 'acik');
  r = run({ stored: 'acik', throws: true });
  assert.equal(r.theme, 'koyu');
  // turetilmis harita kullanilir: deriveTokens ile birebir
  assert.deepEqual(deriveTokens('acik', custom.colors), custom.tokens);
});

test('decideInitialTheme: masaustu eszamanli degeri onceliklidir; bekleyen isaret varken yerel kazanir', () => {
  const sync = { theme: 'acik', custom: null };
  assert.deepEqual(decideInitialTheme({ sync, stored: 'koyu', pending: false }).choice, 'acik');
  assert.deepEqual(decideInitialTheme({ sync, stored: 'koyu', pending: true }).choice, 'koyu');
  // bekleyen ama yerel kayit yok: kopru degeri
  assert.equal(decideInitialTheme({ sync, stored: null, pending: true }).choice, 'acik');
  // kopru yok / gecersiz: yerel; yerel de yoksa koyu
  assert.equal(decideInitialTheme({ sync: undefined, stored: 'acik' }).choice, 'acik');
  assert.equal(decideInitialTheme({ sync: { theme: 'mor' }, stored: 'acik' }).choice, 'acik');
  assert.equal(decideInitialTheme({ sync: 5, stored: 'mor' }).choice, 'koyu');
  assert.equal(decideInitialTheme({ sync, stored: 'koyu' }).from, 'sync');
});

test('initTheme: masaustu themeSync ile ilk eszamanli adim erken betigin boyadigi temayi bozmaz (yanip sonme yok)', async () => {
  const env = fakeEnv();
  const writes = [];
  let theme = 'acik'; // erken betik themeSync'ten bunu boyadi
  Object.defineProperty(env.root.dataset, 'theme', { get: () => theme, set: (v) => { theme = v; writes.push(v); }, enumerable: true });
  const storage = memoryStorage({ 'ipchat-theme': 'koyu' }); // yeni origin degil ama yerel eski deger farkli
  const bridge = { themeSync: { theme: 'acik', custom: null }, getTheme: async () => 'acik', getCustomTheme: async () => null };
  const p = initTheme({ env, storage, bridge });
  assert.equal(theme, 'acik', 'eszamanli kisimdan sonra tema ayni');
  assert.ok(!writes.includes('koyu'), `koyuya gecici donus: ${writes}`);
  assert.equal(await p, 'acik');
  assert.ok(!writes.includes('koyu'), `koyuya gecici donus: ${writes}`);
  assert.equal(storage.data['ipchat-theme'], 'acik');
  // bekleyen isaretle erken betik de yerel secimi boyar; initTheme ayni degeri secer
  const env2 = fakeEnv();
  const st2 = memoryStorage({ 'ipchat-theme': 'koyu', [THEME_PENDING_KEY]: '1' });
  const p2 = initTheme({ env: env2, storage: st2, bridge });
  assert.equal(env2.root.dataset.theme, 'koyu');
  await p2;
  applyTheme.stop();
});

test('bekleyen isaret yarisi: yalniz en son yazimin sonucu isareti belirler', async () => {
  const env = fakeEnv();
  const storage = memoryStorage();
  const bridge = {
    calls: 0,
    setTheme(c) {
      const n = ++this.calls;
      return n === 1 ? new Promise((r) => setTimeout(() => r({ ok: true }), 50)) : Promise.resolve({ error: 'x' });
    },
  };
  chooseTheme('acik', { env, storage, bridge }); // gec ve basarili
  chooseTheme('koyu', { env, storage, bridge }); // hemen basarisiz
  await new Promise((r) => setTimeout(r, 90));
  assert.equal(storage.data[THEME_PENDING_KEY], '1', 'eski basarili yazim yeni basarisizin isaretini silmemeli');
  // tersi: eski gec basarisiz, yeni basarili -> isaret yok
  const st2 = memoryStorage();
  const b2 = {
    calls: 0,
    setTheme() {
      const n = ++this.calls;
      return n === 1 ? new Promise((r) => setTimeout(() => r({ error: 'x' }), 50)) : Promise.resolve({ ok: true });
    },
  };
  chooseTheme('acik', { env, storage: st2, bridge: b2 });
  chooseTheme('koyu', { env, storage: st2, bridge: b2 });
  await new Promise((r) => setTimeout(r, 90));
  assert.ok(!(THEME_PENDING_KEY in st2.data));
  applyTheme.stop();
});

test('initTheme: yerel ozel kayit yok ama kopru gecerli ozel tema veriyorsa Ozel secili kalir', async () => {
  const env = fakeEnv();
  const storage = memoryStorage({ 'ipchat-theme': 'ozel' });
  const bridge = { getTheme: async () => 'ozel', getCustomTheme: async () => custom };
  assert.equal(await initTheme({ env, storage, bridge }), 'ozel');
  assert.equal(env.root.dataset.theme, 'acik');
  applyTheme.stop();
});

test('erken betik ile decideInitialTheme ayni degeri secer (sync x yerel x bekleyen matrisi)', () => {
  const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');
  const body = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
  const paint = ({ sync, stored, pending }) => {
    const root = { dataset: { theme: 'koyu' }, style: { setProperty() {} } };
    const localStorage = {
      getItem: (k) => (k === 'ipchat-theme' ? stored ?? null : k === 'ipchat-theme-pending' ? (pending ? '1' : null) : k === 'ipchat-theme-custom' ? JSON.stringify(custom) : null),
    };
    const window = { localStorage, matchMedia: () => ({ matches: false }), ipchat: sync === undefined ? undefined : { themeSync: sync } };
    new Function('window', 'document', body)(window, { documentElement: root, querySelector: () => null });
    return root.dataset.theme;
  };
  const syncs = [undefined, { theme: 'koyu' }, { theme: 'acik' }, { theme: 'cam-gece' }, { theme: 'otomatik' }, { theme: 'mor' }, 5];
  const storeds = [null, 'koyu', 'acik', 'cam-buz', 'otomatik', 'mor'];
  let n = 0;
  for (const sync of syncs) for (const stored of storeds) for (const pending of [false, true]) {
    const d = decideInitialTheme({ sync, stored, pending });
    assert.equal(paint({ sync, stored, pending }), resolveTheme(d.choice, false), JSON.stringify({ sync, stored, pending }));
    n++;
  }
  assert.equal(n, 84);
});
