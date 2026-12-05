import { SIZE_PRESETS } from './calendar-window.js';

// Takvim penceresinin sağ tık menüsü (saf şablon; testli).
export function buildCalendarMenu({ pinned, alwaysOnTop, handlers }) {
  return [
    { label: 'Yeni hatırlatıcı…', click: handlers.newReminder },
    { label: 'Bugüne git', click: handlers.today },
    { type: 'separator' },
    {
      label: 'Boyut',
      submenu: Object.keys(SIZE_PRESETS).map((name) => ({ label: name, enabled: !pinned, click: () => handlers.setSize(name) })),
    },
    { label: 'Yerini sabitle', type: 'checkbox', checked: pinned, click: (item) => handlers.togglePin(item.checked) },
    { label: 'Her zaman üstte', type: 'checkbox', checked: alwaysOnTop, click: (item) => handlers.toggleOnTop(item.checked) },
    { type: 'separator' },
    { label: "CSV'ye aktar…", click: handlers.exportCsv },
    { label: "CSV'den al…", click: handlers.importCsv },
    { type: 'separator' },
    { label: 'Kapat', click: handlers.close },
  ];
}
