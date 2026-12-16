// Hatırlatıcı + takvim: ana süreç bağlantısı (electron'a bağlı; mantık reminders-*.js ve calendar-*.js'de).
// Tasarım: docs/superpowers/specs/2026-12-05-hatirlatici-takvim-design.md
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { BrowserWindow, Menu, Notification, dialog, ipcMain, screen } from 'electron';
import { createReminderStore } from './reminders-store.js';
import { dueReminders, isValidDate, localMs } from './reminders-core.js';
import { planNotifications } from './reminders-notify.js';
import { toCsv, fromCsv, MAX_CSV_BYTES } from './reminders-csv.js';
import { calendarFromConfig, withCalendar, calendarWindowOptions, SIZE_PRESETS } from './calendar-window.js';
import { buildCalendarMenu } from './calendar-menu.js';
import { isTrustedSender } from './navigation.js';

const TICK_MS = 30_000;
const SAVE_DEBOUNCE_MS = 400;

export function createRemindersService({ dir, here, loadConfig, saveConfig, webPreferences, getBackground, getTheme, getDesign }) {
  const calendarFileUrl = pathToFileURL(path.join(here, 'calendar.html')).href;
  const preloadPath = path.join(here, 'calendar-preload.cjs');
  let store = null;
  let timer = null;
  let win = null;
  let saveTimer = null;

  const config = () => calendarFromConfig(loadConfig(dir));
  const saveCalendar = (patch) => {
    try {
      saveConfig(dir, withCalendar(loadConfig(dir), patch));
    } catch {
      /* ayar yazılamadı: bir sonraki açılışta varsayılan konum/boyut kullanılır */
    }
  };
  const alive = () => win && !win.isDestroyed();
  const send = (channel, payload) => {
    if (alive()) win.webContents.send(channel, payload);
  };

  function tick(startup = false) {
    if (!store) return;
    try {
      const now = Date.now();
      const plan = planNotifications(dueReminders(store.list(), now, { startup }));
      if (!plan.length) return;
      for (const n of plan) {
        if (Notification.isSupported()) {
          const note = new Notification({ title: n.title, body: n.body });
          note.on('click', () => showCalendar());
          note.show();
        }
      }
      store.markNotified(plan.flatMap((n) => n.ids), now);
      send('cal:changed');
    } catch (err) {
      console.error('Hatırlatıcı denetimi başarısız:', err?.message);
    }
  }

  // Eklenen/değişen iş zaten "şimdi" bildirilecek durumdaysa (geçmiş saat, bugünün saatsiz işi) ilk bildirim
  // hemen çıkmasın: kullanıcı onu şu an kendisi görüyor.
  function settle(item) {
    if (!item) return;
    if (dueReminders([item], Date.now()).timed.length || dueReminders([item], Date.now()).untimed.length) {
      store.markNotified([item.id], Date.now());
    }
  }

  function guard(event) {
    return Boolean(store) && isTrustedSender(event.senderFrame?.url, calendarFileUrl);
  }
  const fail = (err) => ({ error: err instanceof Error && err.message ? err.message : 'İşlem yapılamadı.' });

  ipcMain.handle('cal:month', (event, month) => {
    if (!guard(event) || typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month)) return { error: 'İzin verilmedi' };
    return { days: store.daysWithItems(month) };
  });
  ipcMain.handle('cal:day', (event, date) => {
    if (!guard(event) || !isValidDate(date)) return { error: 'İzin verilmedi' };
    return { items: store.listForDay(date) };
  });
  ipcMain.handle('cal:add', (event, entry) => {
    if (!guard(event) || !entry || typeof entry !== 'object') return { error: 'İzin verilmedi' };
    try {
      const item = store.add({ date: entry.date, time: entry.time, title: entry.title });
      settle(item);
      return { ok: true };
    } catch (err) {
      return fail(err);
    }
  });
  ipcMain.handle('cal:update', (event, id, patch) => {
    if (!guard(event) || typeof id !== 'string' || !patch || typeof patch !== 'object') return { error: 'İzin verilmedi' };
    try {
      if (!store.update(id, { date: patch.date, time: patch.time, title: patch.title })) return { error: 'Kayıt bulunamadı.' };
      settle(store.list().find((it) => it.id === id));
      return { ok: true };
    } catch (err) {
      return fail(err);
    }
  });
  ipcMain.handle('cal:done', (event, id, done) => {
    if (!guard(event) || typeof id !== 'string') return { error: 'İzin verilmedi' };
    try {
      return store.setDone(id, done === true) ? { ok: true } : { error: 'Kayıt bulunamadı.' };
    } catch (err) {
      return fail(err);
    }
  });
  ipcMain.handle('cal:remove', (event, id) => {
    if (!guard(event) || typeof id !== 'string') return { error: 'İzin verilmedi' };
    try {
      return store.remove(id) ? { ok: true } : { error: 'Kayıt bulunamadı.' };
    } catch (err) {
      return fail(err);
    }
  });

  async function exportCsv() {
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: "Hatırlatıcıları CSV'ye aktar",
      defaultPath: 'hatirlaticilar.csv',
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    });
    if (canceled || !filePath) return;
    try {
      const items = store.list();
      fs.writeFileSync(filePath, toCsv(items), 'utf8');
      send('cal:notice', { text: `${items.length} hatırlatıcı dışa aktarıldı.` });
    } catch (err) {
      send('cal:notice', { text: `Dışa aktarılamadı: ${err?.message || 'dosya yazılamadı'}`, error: true });
    }
  }

  async function importCsv() {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: "CSV'den hatırlatıcı al",
      properties: ['openFile'],
      filters: [{ name: 'CSV', extensions: ['csv', 'txt'] }],
    });
    if (canceled || !filePaths?.[0]) return;
    try {
      if (fs.statSync(filePaths[0]).size > MAX_CSV_BYTES) throw new Error('CSV dosyası çok büyük.');
      const { rows, invalid } = fromCsv(fs.readFileSync(filePaths[0], 'utf8'));
      const result = store.importRows(rows);
      for (const item of store.list()) if (!item.done) settle(item);
      send('cal:changed');
      send('cal:notice', {
        text: `${result.added} eklendi, ${result.duplicates} zaten vardı, ${invalid + result.invalid} satır atlandı.`,
      });
    } catch (err) {
      send('cal:notice', { text: `İçe aktarılamadı: ${err?.message || 'dosya okunamadı'}`, error: true });
    }
  }

  ipcMain.on('cal:context', (event) => {
    if (!guard(event) || !alive()) return;
    const cfg = config();
    const menu = Menu.buildFromTemplate(
      buildCalendarMenu({
        pinned: cfg.pinned,
        alwaysOnTop: cfg.alwaysOnTop,
        handlers: {
          newReminder: () => send('cal:command', 'new'),
          today: () => send('cal:command', 'today'),
          setSize: (name) => {
            const size = SIZE_PRESETS[name];
            if (!size || !alive() || config().pinned) return;
            win.setSize(size.width, size.height);
            saveCalendar(size);
          },
          togglePin: (value) => {
            saveCalendar({ pinned: value });
            if (!alive()) return;
            win.setResizable(!value);
            win.setMovable(!value);
          },
          toggleOnTop: (value) => {
            saveCalendar({ alwaysOnTop: value });
            if (alive()) win.setAlwaysOnTop(value);
          },
          exportCsv,
          importCsv,
          close: () => alive() && win.close(),
        },
      })
    );
    menu.popup({ window: win });
  });

  function showCalendar() {
    if (!store) return;
    if (alive()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      return;
    }
    const cfg = config();
    const options = calendarWindowOptions(cfg, {
      areas: screen.getAllDisplays().map((d) => d.workArea),
      backgroundColor: getBackground(),
    });
    win = new BrowserWindow({ ...options, webPreferences: webPreferences(preloadPath) });
    win.setMenuBarVisibility(false);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.once('ready-to-show', () => win?.show());
    const persistBounds = () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        if (!alive() || win.isMinimized()) return;
        const b = win.getBounds();
        saveCalendar({ x: b.x, y: b.y, width: b.width, height: b.height });
      }, SAVE_DEBOUNCE_MS);
    };
    win.on('moved', persistBounds);
    win.on('resized', persistBounds);
    win.on('closed', () => {
      clearTimeout(saveTimer);
      win = null;
    });
    // design: arayuz tasarimi (kose/yogunluk); eski cagiranda getDesign yoksa sayfa varsayilana duser
    const design = typeof getDesign === 'function' ? getDesign() : undefined;
    win.loadFile(path.join(here, 'calendar.html'), { query: { theme: getTheme(), ...(design ? { design } : {}) } }).catch(() => {});
  }

  function start() {
    if (store) return { ok: true };
    try {
      store = createReminderStore({ dir });
    } catch (err) {
      store = null;
      return { error: `Hatırlatıcı dosyası açılamadı: ${err?.message || 'bilinmeyen hata'}` };
    }
    if (store.recoveredFrom) {
      dialog.showMessageBox({
        type: 'warning',
        title: 'Ipchat',
        message: 'Hatırlatıcı dosyası okunamadı.',
        detail: `Bozuk dosya silinmedi, şu adla kenara alındı:\n${path.join(dir, store.recoveredFrom)}\n\nTakvim boş başladı.`,
      });
    }
    tick(true);
    timer = setInterval(() => tick(false), TICK_MS);
    timer.unref?.();
    return { ok: true };
  }

  function stop() {
    clearInterval(timer);
    timer = null;
    clearTimeout(saveTimer);
    if (alive()) win.destroy();
    win = null;
    store = null;
  }

  return {
    isOn: () => config().enabled,
    start,
    stop,
    showCalendar,
    // Sohbet teması değişti (ya da Otomatik'te sistem değişti): açık takvim penceresi canlı güncellenir.
    setTheme(choice) {
      if (!alive()) return;
      win.setBackgroundColor(getBackground());
      win.webContents.send('cal:theme', choice);
    },
    setOn(on) {
      if (on) {
        const result = start();
        if (result.error) return result;
        saveCalendar({ enabled: true });
        return { ok: true };
      }
      saveCalendar({ enabled: false });
      stop();
      return { ok: true };
    },
  };
}
