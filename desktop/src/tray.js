import { Tray, Menu, nativeImage, clipboard, app } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const image = (name) =>
  nativeImage.createFromPath(path.join(here, '..', 'assets', name)).resize({ width: 18, height: 18 });

import { applyState, alertCount, tooltipLines } from './tray-state.js';
import { buildTrayTemplate } from './tray-menu.js';

export function createTray({ showWindow, changeServer, uninstall, hostServer, stopHosting, quit, isAutoStart, setAutoStart, isRemindersOn, setRemindersOn, showCalendar, isFoldersOn, setFoldersOn, isNotificationsMuted, setNotificationsMuted, sharedFolders, agentStatus, shareFolder, unshareFolder }) {
  const normalIcon = image('icon.png');
  const serverIcon = image('icon-server.png');
  const alertIcon = image('icon-alert.png');
  const serverAlertIcon = image('icon-server-alert.png');
  const tray = new Tray(normalIcon);
  tray.setToolTip('Ipchat');

  const state = { running: false, urls: [], badge: 0, unread: 0, warning: false, networkServerKnown: false, connected: false, serverLabel: '' };

  const rebuild = () => {
    const muted = isNotificationsMuted();
    const items = buildTrayTemplate({
      state,
      version: app.getVersion(),
      platform: process.platform,
      autoStart: isAutoStart(),
      remindersOn: isRemindersOn(),
      foldersOn: isFoldersOn(),
      notificationsMuted: muted,
      sharedFolders: sharedFolders(),
      agentStatus: agentStatus(),
      handlers: {
        shareFolder: async () => {
          await shareFolder();
          rebuild();
        },
        unshareFolder: async (key) => {
          await unshareFolder(key);
          rebuild();
        },
        showWindow,
        setNotificationsMuted: (value) => {
          setNotificationsMuted(value);
          rebuild();
        },
        changeServer,
        uninstall,
        hostServer,
        stopHosting,
        quit,
        showCalendar,
        setFoldersOn: (value) => {
          setFoldersOn(value);
          rebuild();
        },
        setRemindersOn: (value) => {
          setRemindersOn(value);
          rebuild();
        },
        copy: (url) => clipboard.writeText(url),
        setAutoStart: (value) => {
          setAutoStart(value);
          rebuild();
        },
      },
    });
    tray.setContextMenu(Menu.buildFromTemplate(items));
    const alert = alertCount(state) > 0;
    tray.setImage(state.running ? (alert ? serverAlertIcon : serverIcon) : alert ? alertIcon : normalIcon);
    if (process.platform === 'darwin') tray.setTitle(alert ? String(alertCount(state)) : '');
    const lines = tooltipLines(state, muted);
    tray.setToolTip(lines.length ? lines.join('\n') : 'Ipchat');
  };

  rebuild();
  tray.on('click', showWindow);
  return {
    refresh: rebuild,
    update(next) {
      if (applyState(state, next)) rebuild();
    },
  };
}
