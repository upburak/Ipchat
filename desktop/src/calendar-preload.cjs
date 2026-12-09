const { contextBridge, ipcRenderer } = require('electron');

// Takvim penceresinin köprüsü: yalnızca aşağıdaki işlemler; ham ipcRenderer sayfaya verilmez.
const on = (channel, cb) => {
  const handler = (_event, payload) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('calendar', {
  getMonth: (month) => ipcRenderer.invoke('cal:month', month),
  getDay: (date) => ipcRenderer.invoke('cal:day', date),
  add: (entry) => ipcRenderer.invoke('cal:add', entry),
  update: (id, patch) => ipcRenderer.invoke('cal:update', id, patch),
  setDone: (id, done) => ipcRenderer.invoke('cal:done', id, done),
  remove: (id) => ipcRenderer.invoke('cal:remove', id),
  contextMenu: (date) => ipcRenderer.send('cal:context', date),
  onCommand: (cb) => on('cal:command', cb),
  onChanged: (cb) => on('cal:changed', cb),
  onTheme: (cb) => on('cal:theme', cb),
  onNotice: (cb) => on('cal:notice', cb),
});
