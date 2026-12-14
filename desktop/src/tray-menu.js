import { connectionLine } from './tray-state.js';

// Tepsi menüsü şablonu (saf: electron'a bağlı değil, testlenebilir).
// Üst düzey: durum, sürüm, Aç, takvim satırları, Ayarlar ▸, Çık. Sunucu, bağlantı, otomatik başlatma ve
// kaldırma maddeleri yanlışlıkla tıklanmasın diye "Ayarlar" alt menüsündedir.
export function buildTrayTemplate({ state, version, platform, autoStart, remindersOn = false, foldersOn = false, notificationsMuted = false, sharedFolders = [], agentStatus = '', handlers }) {
  const settings = [];
  if (state.running) {
    settings.push({ label: 'Sunucu: Çalışıyor', enabled: false });
    for (const url of state.urls) {
      settings.push({ label: `Adres: ${url}`, click: () => handlers.copy(url) });
    }
    if (state.warning) {
      settings.push({ label: 'Uyarı: güvenlik duvarı kurum ilkesiyle yönetiliyor', enabled: false });
    }
    settings.push({ label: 'Sunucu modunu kapat', click: handlers.stopHosting });
  } else {
    settings.push(
      state.networkServerKnown
        ? { label: 'Ağda zaten bir sunucu var', enabled: false }
        : { label: 'Bu bilgisayarı sunucu yap', click: handlers.hostServer }
    );
    settings.push({ label: 'Başka bir sunucuya bağlan…', click: handlers.changeServer });
  }
  // Linux'ta otomatik başlatma çalışmaz, kaldırma apt ile yapılır: iki madde de gösterilmez.
  if (platform !== 'linux') {
    settings.push(
      { type: 'separator' },
      {
        label: 'Bilgisayar açılınca kendiliğinden başlat',
        type: 'checkbox',
        checked: autoStart,
        click: (item) => handlers.setAutoStart(item.checked),
      },
      { type: 'separator' },
      { label: platform === 'win32' ? "Ipchat'i kaldır…" : "Ipchat'i tamamen kaldır…", click: handlers.uninstall }
    );
  }

  return [
    { label: connectionLine(state), enabled: false },
    { label: `Ipchat v${version} (bu bilgisayardaki uygulama)`, enabled: false },
    { label: 'Aç', click: handlers.showWindow },
    { type: 'separator' },
    {
      label: 'Takvim ve hatırlatıcılar',
      type: 'checkbox',
      checked: remindersOn,
      click: (item) => handlers.setRemindersOn(item.checked),
    },
    { label: 'Takvimi göster', enabled: remindersOn, click: handlers.showCalendar },
    {
      label: 'Klasörler penceresi',
      type: 'checkbox',
      checked: foldersOn,
      enabled: state.connected,
      click: (item) => handlers.setFoldersOn(item.checked),
    },
    { type: 'separator' },
    {
      label: 'Bildirimleri kapat',
      type: 'checkbox',
      checked: notificationsMuted,
      click: (item) => handlers.setNotificationsMuted(item.checked),
    },
    { type: 'separator' },
    {
      label: 'Paylaşılan klasörler (bu bilgisayar)',
      submenu: [
        ...(agentStatus ? [{ label: agentStatus, enabled: false }] : []),
        { label: 'Klasör paylaş…', click: handlers.shareFolder },
        ...sharedFolders.map((f) => ({ label: `Paylaşımı kaldır…: ${f.name}`, click: () => handlers.unshareFolder(f.key) })),
        { type: 'separator' },
        { label: 'Klasörü kimin göreceğini sunucudaki yönetici belirler.', enabled: false },
      ],
    },
    { label: 'Ayarlar', submenu: settings },
    { type: 'separator' },
    { label: 'Çık', click: handlers.quit },
  ];
}
