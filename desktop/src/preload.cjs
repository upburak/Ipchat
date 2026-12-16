const { contextBridge, ipcRenderer } = require('electron');

// Sayfa ilk boyanmadan once (web/index.html erken betigi) temayi bilmek icin eszamanli okuma: sunucu adresi
// (origin) ilk kez degisse bile Acik temali kullanici koyu bir yanip sonme gormez. Hata/yetkisiz -> null.
let themeSync = null;
try {
  const value = ipcRenderer.sendSync('theme:getSync');
  if (value && typeof value === 'object') themeSync = value;
} catch {
  themeSync = null;
}

contextBridge.exposeInMainWorld('ipchat', {
  submitServer: (text) => ipcRenderer.invoke('server:submit', text),
  confirmServer: (url, fingerprint) => ipcRenderer.invoke('server:confirm', url, fingerprint),
  hostServer: () => ipcRenderer.invoke('server:host'),
  // "Sunucu bulundu" ekranında "Başka bir adres yaz" (yalnızca connect.html; ana süreç göndericiyi denetler).
  dismissFound: (url) => ipcRenderer.invoke('server:found-dismiss', url),
  // İlk açılış onayı (yalnızca welcome.html kullanabilir; ana süreç göndericiyi denetler).
  getWelcomeText: () => ipcRenderer.invoke('welcome:text'),
  acceptWelcome: () => ipcRenderer.invoke('welcome:accept'),
  quitApp: () => ipcRenderer.invoke('welcome:quit'),
  // Tema seçimi (koyu | acik | otomatik), config.json'da saklanır; ana süreç göndericiyi ve değeri denetler.
  getTheme: () => ipcRenderer.invoke('theme:get'),
  getCalendarOn: () => ipcRenderer.invoke('calendar:get'),
  setCalendarOn: (value) => ipcRenderer.invoke('calendar:set', value),
  setFoldersSession: (value) => ipcRenderer.invoke('folders:session-set', value),
  getFoldersSession: () => ipcRenderer.invoke('folders:session-get'),
  onFoldersSession: (callback) => {
    const listener = (_e, value) => callback(value);
    ipcRenderer.on('ipchat:folders-session', listener);
    return () => ipcRenderer.removeListener('ipchat:folders-session', listener);
  },
  getFoldersOn: () => ipcRenderer.invoke('folders:get'),
  setFoldersOn: (value) => ipcRenderer.invoke('folders:set', value),
  onFoldersState: (callback) => {
    const listener = (_e, on) => callback(on === true);
    ipcRenderer.on('ipchat:folders-state', listener);
    return () => ipcRenderer.removeListener('ipchat:folders-state', listener);
  },
  setTheme: (choice) => ipcRenderer.invoke('theme:set', choice),
  // Arayüz tasarımı (turkuaz | ferah | kompakt), config.json'da saklanır; ana süreç göndericiyi ve değeri denetler.
  getDesign: () => ipcRenderer.invoke('design:get'),
  setDesign: (choice) => ipcRenderer.invoke('design:set', choice),
  themeSync,
  // Masaüstü bildirim anahtarı (config.json notificationsMuted); yalnızca bağlı sunucunun sayfası.
  getNotificationsMuted: () => ipcRenderer.invoke('notifications:getMuted'),
  setNotificationsMuted: (value) => ipcRenderer.invoke('notifications:setMuted', value),
  // Oturum belirteci ana sürece verilir (PC klasörü ajanı için); null = çıkış. Yalnızca bağlı sunucunun sayfası.
  shareFolder: () => ipcRenderer.invoke('folders:share'),
  setAgentToken: (token) => ipcRenderer.invoke('agent:token', token),
  notify: (payload) => ipcRenderer.invoke('app:notify', payload),
  setBadge: (count) => ipcRenderer.invoke('app:badge', count),
  setUnread: (count) => ipcRenderer.invoke('app:unread', count),
  onOpenConversation: (callback) => {
    const listener = (_e, payload) => callback(payload);
    ipcRenderer.on('ipchat:open-conversation', listener);
    return () => ipcRenderer.removeListener('ipchat:open-conversation', listener);
  },
  onOpenAdmin: (callback) => {
    ipcRenderer.removeAllListeners('ipchat:open-admin');
    ipcRenderer.on('ipchat:open-admin', () => callback());
  },
});
