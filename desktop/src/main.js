import { app, BrowserWindow, Notification, dialog, ipcMain, nativeTheme, screen, session, shell } from 'electron';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveServer } from './resolve-server.js';
import { verifyServer } from './verify-server.js';
import { classifyOpen } from './external-policy.js';
import { getPinned, withConnection, withoutServer, readLocalIdentity, readLocalTlsFingerprint, identityFailureNotice } from './identity-store.js';
import { createCertTrust } from './cert-policy.js';
import { desktopUserAgent } from './user-agent.js';
import {
  connectAction,
  confirmAction,
  ownServerAction,
  isResultCurrent,
  shouldReconnect,
  isIdentityFailure,
  hostFailureMessage,
  shouldShowIdentityNotice,
} from './connect-policy.js';
import { loadConfig, saveConfig } from './config.js';
import { normalizeServerUrl } from './normalize-url.js';
import { windowOptions, webPreferences, backgroundFor, closeAction, isQuitShortcut } from './window-options.js';
import { themeFromConfig, withTheme, themeSourceFor, resolveDesktopTheme, isThemeSender } from './theme.js';
import { designFromConfig, withDesign } from './design.js';
import { isTrustedSender, isServerSender, shouldAllowNavigation } from './navigation.js';
import { io as ioClient } from 'socket.io-client';
import { createFolderAgent } from './folder-agent.js';
import { foldersWindowOptions, foldersWindowUrl, cleanFoldersSession, foldersBoundsFromConfig, withFoldersBounds } from './folders-window.js';
import { createPinnedAgent } from './pinned-agent.js';
import { createTray } from './tray.js';
import { mutedFromConfig, withMuted } from './notifications.js';
import { createRemindersService } from './reminders-service.js';
import { readFirewallPolicy } from './firewall-policy.js';
import { appBundlePath, uninstallBlockedReason } from './uninstall.js';
import { loginItemSettings, loginItemQuery, autostartStartupAction } from './autostart.js';
import { startServerProcess, lanUrls } from './server-host.js';
import { uninstallConfirm, purgeArgs, hasServerData, leftoverServerDataNotice, removalRule } from './cleanup.js';
import { needsWelcome, welcomeRecord } from './welcome.js';
import { shouldOfferFormerServer, formerServerPrompt, answeredConfig } from './former-server.js';
import { decideFound } from './found-policy.js';
import { networkServerKnown, HOST_CONFIRM, CHANGE_SERVER_CONFIRM } from './server-guard.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const connectFileUrl = pathToFileURL(path.join(here, 'connect.html')).href;
const welcomeFileUrl = pathToFileURL(path.join(here, 'welcome.html')).href;
const RETRY_INTERVAL_MS = 10_000;
const HOST_PORT = 3000;
const LOCAL_URL = `https://127.0.0.1:${HOST_PORT}`;
// Kendinden imzalı sertifika yalnızca verifyServer'ın imzalı kimliğe bağladığı parmak iziyle kabul edilir
// (session.setCertificateVerifyProc; tasarım 2026-12-03 §2.2). Aynı anda tek sunucu güvenilir.
// rebind: sunucunun sertifikası çalışırken değişirse (yeniden başlama, tls.crt yenilenmesi) kimlik hatırlanan
// kimlikle yeniden doğrulanır; reddetmek Chromium'da önbelleğe alınır ve uygulama yeniden başlayana kadar
// kurtarılamaz (bkz. cert-policy.js).
const certTrust = createCertTrust({ rebind: (url) => verifyServer(url, getPinned(loadConfig(configDir()))) });

// PC klasörü ajanı (tasarım 2026-12-09 §12): sunucuya ayrı soket; sertifika sabitlenir (pinned-agent).
let serverFingerprint = null;
const folderAgent = createFolderAgent({
  connect: (url, { token }) =>
    ioClient(url, {
      auth: { token, agent: true },
      transports: ['websocket'],
      // Sunucunun tarayıcı engeli (UA'da IpchatDesktop/<sürüm> ister) ajanı da kapsar; yoksa yükseltme 403 alır.
      extraHeaders: { 'User-Agent': `IpchatDesktop/${app.getVersion()}` },
      agent: createPinnedAgent(() => serverFingerprint),
      reconnectionDelayMax: 10_000,
    }),
  store: { load: () => loadConfig(configDir()), save: (c) => saveConfig(configDir(), c) },
  onChange: () => tray?.refresh(),
});

let win = null;
let tray = null;
let reminders = null;
let quitting = false;
let serverUrl = null;
let onConnectPage = false;
let retried = false;
let connecting = false;
let serverHost = null;
let firewallWarned = false;
let serverKnown = false;
let confirmingHost = false;
let confirmingChange = false;
let knownServers = [];
// Kullanıcının başlattığı her bağlantı değişikliğinde artar (submit/confirm/sunucu modu aç-kapa).
// connectToServer ve retryInBackground beklemeden önce bunu alır; sonra farklıysa sonucunu atar.
let connectGeneration = 0;
const stillCurrent = (startedGeneration, needsConnectPage = false) =>
  isResultCurrent({ startedGeneration, currentGeneration: connectGeneration, alive: Boolean(alive()), needsConnectPage, onConnectPage });
// Bir bağlanma sürerken gelen connectToServer isteği kaybolmasın: süren iş bitince bir kez çalışır.
let reconnectPending = false;
// Sabitleme yokken ağda tek sunucu bulunursa ona sorusuz bağlanılır (resolveServer autoPickSingle).
// Tepsiden "Başka bir sunucuya bağlan…" bunu false yapar: kullanıcı az önce ayrıldığı sunucuya geri
// atılmasın, tek girişli liste görsün. Kullanıcı bağlanınca (submit/confirm/sunucu modu) true olur;
// uygulama yeniden başlayınca da true'dur (modül durumu).
let autoPickSingle = true;
// "Sunucu bulundu" bilgi ekranı (tasarım 2026-11-27 §6.1; karar: found-policy.js decideFound).
// foundShownUrl: bilgi ekranı şu an bu adres için gösteriliyor (10 sn'lik deneme aynı ekranı yeniden
// kurup geri sayımı sıfırlamasın). showConnectPage başka bir modla çağrılınca ve openServer'da silinir.
// foundDismissedUrl: kullanıcı bu adres için "Başka bir adres yaz" dedi; oturum boyunca bu adres bilgi
// ekranıyla yeniden önerilmez. autoPickSingle'ın ayarlandığı yerlerde (kullanıcının başarılı bağlanışı:
// submit/confirm/kendi sunucusu; tepsideki "Başka bir sunucuya bağlan…" onayı) silinir.
let foundShownUrl = null;
let foundDismissedUrl = null;
// İlk açılış onayı bekleniyor (tasarım §7.4). Doğruyken yalnızca pencere ve welcome.html vardır:
// keşif/bağlanma, sunucu modu, otomatik başlatma kaydı, tepsi ve kalıntı uyarısı çalışmaz.
let welcomePending = false;
// Kendi sunucumuz kimlik dosyası okunamadığı için başlamadıysa yöneticiye açıklama gösterilir.
// identityNoticeShown: bu hata döneminde otomatik denemeler zaten gösterdi mi (sunucu başarıyla
// başlayınca sıfırlanır). identityNoticeOpen: pencere şu an açık mı (üst üste açılmasın).
let identityNoticeShown = false;
let identityNoticeOpen = false;

if (process.platform === 'win32') app.setAppUserModelId('com.ipchat.desktop');

const configDir = () => app.getPath('userData');
const alive = () => win && !win.isDestroyed();

// Tema (tasarım 2026-12-02-tema-menusu-design.md §5): seçim config.json'da `theme`; geçersiz/eksikse koyu.
// nativeTheme.themeSource pencere çerçevesini, sistem pencerelerini ve sayfalardaki prefers-color-scheme'i
// belirler (Otomatik = 'system'). Windows başlık çubuğuna etkisi sistem sürümüne bağlıdır; gerçek
// Electron'da DENENMEDİ.
const themeChoice = () => themeFromConfig(loadConfig(configDir()));
// Arayuz tasarimi (Derin Turkuaz / Ferah Kampus / Kompakt Masa): config.json `design`; masaustu sayfalarina ?design= ile gecer.
const designChoice = () => designFromConfig(loadConfig(configDir()));
const resolvedTheme = () => resolveDesktopTheme(themeChoice(), nativeTheme.shouldUseDarkColors);

function applyNativeTheme() {
  nativeTheme.themeSource = themeSourceFor(themeChoice());
  if (alive()) win.setBackgroundColor(backgroundFor(resolvedTheme()));
  reminders?.setTheme(themeChoice());
}

function serverPaths() {
  const bundle = path.join(here, '..', 'bundle');
  if (fs.existsSync(path.join(bundle, 'server', 'src', 'index.js'))) {
    return { entry: path.join(bundle, 'server', 'src', 'index.js'), webDist: path.join(bundle, 'web-dist') };
  }
  const root = path.join(here, '..', '..');
  return { entry: path.join(root, 'server', 'src', 'index.js'), webDist: path.join(root, 'web', 'dist') };
}

function refreshCounts() {
  tray?.update({ badge: pendingCount, unread: unreadCount });
  const total = pendingCount + unreadCount;
  if (process.platform === 'darwin' && total !== lastTotal) app.dock?.setBadge(total > 0 ? String(total) : '');
  lastTotal = total;
}

function setBadge(count) {
  pendingCount = count;
  refreshCounts();
}

function setUnreadCount(count) {
  unreadCount = count;
  refreshCounts();
}

const validCount = (count) => (Number.isInteger(count) && count > 0 ? Math.min(count, 99) : 0);

function validOpenTarget(open) {
  if (!open || (open.type !== 'user' && open.type !== 'group') || !Number.isInteger(open.id)) return null;
  return { type: open.type, id: open.id };
}

const activeNotifications = new Set();
let pendingCount = 0;
let unreadCount = 0;
let lastTotal = 0;
const clip = (value, max = 120) => String(value ?? '').slice(0, max);

ipcMain.handle('app:notify', (event, payload) => {
  if (!isServerSender(event.senderFrame?.url, serverUrl)) return;
  // Bildirim anahtarı kapalıysa yalnızca masaüstü bildirimi susar; rozet/sayaç ayrı kanallardan sürer.
  if (mutedFromConfig(loadConfig(configDir()))) return;
  const notification = new Notification({ title: clip(payload?.title), body: clip(payload?.body) });
  const open = validOpenTarget(payload?.open);
  activeNotifications.add(notification);
  notification.on('click', () => {
    showWindow();
    if (!alive()) return;
    if (open) win.webContents.send('ipchat:open-conversation', open);
    else win.webContents.send('ipchat:open-admin');
  });
  notification.on('close', () => activeNotifications.delete(notification));
  notification.on('click', () => activeNotifications.delete(notification));
  notification.show();
});

// Oturum belirteci (ajan için): yalnızca bağlı sunucunun sayfasından; geçersiz/null ajanı durdurur.
ipcMain.handle('agent:token', (event, token) => {
  if (!isServerSender(event.senderFrame?.url, serverUrl)) return;
  if (typeof token === 'string' && token.length > 0 && token.length <= 512 && serverUrl) folderAgent.start({ url: serverUrl, token });
  else folderAgent.stop();
});

function agentStatusText() {
  const { state, error } = folderAgent.status();
  if (state === 'connected') return 'Sunucuya bağlı';
  if (state === 'connecting') return 'Sunucuya bağlanıyor…';
  if (state === 'error') return `Sunucuya bağlanılamadı: ${error}`;
  return 'Bağlı değil (sohbete giriş yapınca bağlanır)';
}

async function unshareFolderFromTray(key) {
  const folder = folderAgent.folders().find((f) => f.key === key);
  if (!folder) return;
  const parent = alive() ? [win] : [];
  const ok = await dialog.showMessageBox(...parent, {
    type: 'warning',
    buttons: ['Vazgeç', 'Paylaşımı kaldır'],
    defaultId: 0,
    cancelId: 0,
    title: 'Ipchat',
    message: `"${folder.name}" paylaşımı kaldırılsın mı?`,
    detail: `${folder.path}\n\nKlasör herkesin listesinden kalkar ve yönetici onun için verdiği yetkiler silinir. Bilgisayarındaki dosyalara dokunulmaz. Tekrar paylaşırsan yetkileri yönetici baştan vermelidir.`,
  });
  if (ok.response === 1) folderAgent.removeFolder(key);
}

async function shareFolderFromTray() {
  const parent = alive() ? [win] : [];
  const r = await dialog.showOpenDialog(...parent, {
    title: 'Paylaşılacak klasörü seç',
    properties: ['openDirectory'],
  });
  if (r.canceled || !r.filePaths[0]) return false;
  const dir = r.filePaths[0];
  const ok = await dialog.showMessageBox(...parent, {
    type: 'question',
    buttons: ['Vazgeç', 'Paylaş'],
    defaultId: 0,
    cancelId: 0,
    title: 'Ipchat',
    message: 'Bu klasör paylaşılsın mı?',
    detail: `${dir}\n\nSunucudaki yönetici kimlerin göreceğini ve ne yapabileceğini (okuma, dosya bırakma, silme) belirler; onay verene kadar kimse göremez. Bu bilgisayar açık ve Ipchat çalışırken erişilir. İstediğin an paylaşımı kaldırabilirsin.`,
  });
  if (ok.response !== 1) return false;
  try {
    folderAgent.addFolder(dir, path.basename(dir));
    return true;
  } catch {
    dialog.showMessageBox({ type: 'warning', title: 'Ipchat', message: 'Klasör paylaşılamadı.', detail: 'Klasörü seçip tekrar dene.' });
    return false;
  }
}

// Yönetici klasör penceresinden de aynı seçim: klasör BU bilgisayardan paylaşılır (tepsideki "Klasör paylaş…" ile aynı akış).
ipcMain.handle('folders:share', (event) => {
  if (!isServerSender(event.senderFrame?.url, serverUrl)) return false;
  return shareFolderFromTray();
});

ipcMain.handle('app:badge', (event, count) => {
  if (!isServerSender(event.senderFrame?.url, serverUrl)) return;
  setBadge(validCount(count));
});

ipcMain.handle('app:unread', (event, count) => {
  if (!isServerSender(event.senderFrame?.url, serverUrl)) return;
  setUnreadCount(validCount(count));
});

function updateTray() {
  tray?.update({ running: Boolean(serverHost), urls: serverHost ? lanUrls(HOST_PORT) : [], networkServerKnown: serverKnown });
}

async function uninstallEverything() {
  if (process.platform === 'win32') {
    shell.openExternal('ms-settings:appsfeatures');
    return;
  }
  const bundle = appBundlePath(process.execPath);
  const blocked = uninstallBlockedReason({ platform: process.platform, isPackaged: app.isPackaged, bundle });
  if (blocked) {
    dialog.showMessageBox({ type: 'info', title: 'Ipchat', message: 'Bu işlem şu an kullanılamıyor.', detail: blocked });
    return;
  }
  // Sunucu verisi dosya sisteminden okunur (sunucu modu kapalıyken de veri durabilir); silmeden önce.
  const serverDataPath = path.join(configDir(), 'server-data');
  // Yalnızca ENOENT "sunucu yok" demektir; başka her hata emin olamamak demektir ve korunur.
  let entries = null;
  let errorCode;
  try {
    entries = fs.readdirSync(serverDataPath);
  } catch (err) {
    errorCode = err?.code ?? 'UNKNOWN';
  }
  const keepServerData = hasServerData(entries, errorCode);
  const { response } = await dialog.showMessageBox({
    type: 'question',
    title: 'Ipchat',
    ...uninstallConfirm(keepServerData, serverDataPath),
  });
  if (response !== 0) return;
  quitting = true;
  await serverHost?.stop();
  serverHost = null;
  app.setLoginItemSettings(loginItemSettings(false));
  if (bundle) {
    try {
      await shell.trashItem(bundle);
    } catch {
      quitting = false;
      await dialog.showMessageBox({
        type: 'error',
        title: 'Ipchat',
        message: 'Uygulama Çöp Kutusu\'na taşınamadı.',
        detail: 'Hiçbir veri silinmedi. Uygulamayı Uygulamalar klasörüne taşıyıp tekrar dene.',
      });
      return;
    }
  }
  spawn('/bin/sh', purgeArgs(app.getPath('userData'), keepServerData), {
    detached: true,
    stdio: 'ignore',
  }).unref();
  app.exit(0);
}

async function checkFirewall() {
  const { restricted } = await readFirewallPolicy();
  tray?.update({ warning: restricted });
  if (restricted && !firewallWarned && alive()) {
    firewallWarned = true;
    dialog.showMessageBox(win, {
      type: 'warning',
      title: 'Ipchat',
      message: 'Bu bilgisayarın güvenlik duvarı kurum tarafından yönetiliyor.',
      detail:
        'Başka cihazlar bu bilgisayardaki sunucuya bağlanamayabilir. Sunucuyu başka bir bilgisayarda çalıştırmayı dene; bu bilgisayar istemci olarak sorunsuz çalışır.',
    });
  }
}

async function hostServer() {
  if (serverHost) return;
  const { entry, webDist } = serverPaths();
  serverHost = await startServerProcess({
    execPath: process.execPath,
    entry,
    port: HOST_PORT,
    dataDir: path.join(configDir(), 'server-data'),
    webDist,
    onExit: () => {
      serverHost = null;
      updateTray();
    },
  });
  identityNoticeShown = false; // sunucu başladı: kimlik hatası dönemi bitti
  updateTray();
  checkFirewall();
}

// Kimlik hatasıysa (sunucu 78 koduyla çıktı) açıklama penceresini gösterir; beklemez.
// userInitiated: kullanıcının tıklaması (bağlantı sayfası düğmesi ya da tepsi). Gösterildiyse true.
function notifyIdentityFailure(err, userInitiated) {
  const show = shouldShowIdentityNotice({
    error: err,
    userInitiated,
    shownThisEpisode: identityNoticeShown,
    open: identityNoticeOpen,
  });
  if (!show) return false;
  identityNoticeShown = true;
  identityNoticeOpen = true;
  const notice = identityFailureNotice(path.join(configDir(), 'server-data'));
  // Pencere tepsiye gizliyken ona bagli pencere (sheet) macOS'ta hic gorunmeyebilir.
  const parent = alive() && win.isVisible() ? win : undefined;
  dialog
    .showMessageBox(parent, { type: 'error', title: 'Ipchat', message: notice.message, detail: notice.detail })
    .catch(() => {})
    .finally(() => {
      identityNoticeOpen = false;
    });
  return true;
}

// Bağlanılan sunucuyu (adres ve kimlik) kaydeder. identity: nesne = sabitle, null = sabitlemeyi sil,
// undefined = dokunma. Ayar yazılamasa da bağlanmaya devam edilir.
function rememberConnection(url, identity, extra = {}) {
  try {
    saveConfig(configDir(), { ...withConnection(loadConfig(configDir()), url, identity), ...extra });
  } catch {
    /* ayar yazilamasa da baglanmaya devam et */
  }
}

// Kendi sunucumuz (sunucu modu): alt süreci başlatır, kimliği server-data'daki identity.pub'dan
// okur ve 127.0.0.1 yanıtının bu kimlikle eşleşmesini ister (aynı portu başka bir süreç tutuyorsa
// eşleşmez, bağlanılmaz). Eşleşirse sorusuz hatırlanır. Başarıda true, aksi halde false döner.
// startedGeneration: otomatik çağrıda (connectToServer) verilir; bu arada kullanıcı bağlantıyı
// değiştirdiyse sonuç atılır. Kullanıcının kendi isteğinde (enableServerMode) verilmez.
async function openOwnServer(extra = {}, startedGeneration) {
  const hadHost = Boolean(serverHost);
  await hostServer();
  const startedHere = hadHost ? null : serverHost; // bu çağrının başlattığı alt süreç
  const own = readLocalIdentity(path.join(configDir(), 'server-data'));
  // Kendi sunucumuz: kimlik identity.pub'dan, sertifika tls.crt'den; ağdan görülen ikisiyle de eşleşmeli.
  const ownTls = readLocalTlsFingerprint(path.join(configDir(), 'server-data'));
  const action = own && ownTls ? ownServerAction(await verifyServer(LOCAL_URL, own), ownTls) : { action: 'fail' };
  if (startedGeneration !== undefined && !stillCurrent(startedGeneration)) {
    // Sonuç atıldı. Bu arada sunucu modu kapatıldıysa (disableServerMode alt süreci henüz
    // yokken durduramadı) bu çağrının başlattığı sunucu sahipsiz kalmasın.
    if (startedHere && serverHost === startedHere && !loadConfig(configDir()).serverMode) {
      await startedHere.stop();
      if (serverHost === startedHere) serverHost = null;
      updateTray();
    }
    return false;
  }
  if (action.action !== 'open') {
    // Zaten bağlantı sayfasındaysak yeniden yükleme: sayfadaki hata satırı kaybolmasın.
    // (Ekran beklemeden önce değişir: aşağıdaki durdurma sırasında gelen bir kullanıcı kararını ezmez.)
    if (alive() && !onConnectPage) showConnectPage('manual');
    // Doğrulanamayan sunucu arkada çalışıp ağa yayın yapmasın: yalnızca BU çağrının başlattığı
    // alt süreç durdurulur; başka bir akışın başlattığına (hadHost) dokunulmaz.
    if (startedHere && serverHost === startedHere) {
      await startedHere.stop();
      if (serverHost === startedHere) serverHost = null;
      updateTray();
    }
    return false;
  }
  connectGeneration += 1; // bağlantı değişti: süren arka plan denemeleri sonuçlarını atsın
  autoPickSingle = true;
  foundDismissedUrl = null;
  rememberConnection(LOCAL_URL, action.identity, extra);
  retried = false;
  if (alive()) openServer(LOCAL_URL, action.tlsFingerprint);
  return true;
}

async function enableServerMode() {
  if (!(await openOwnServer({ serverMode: true }))) {
    return { error: 'Bu bilgisayardaki sunucunun kimliği doğrulanamadı; sunucuya bağlanılmadı' };
  }
  return undefined;
}

async function requestServerMode() {
  if (confirmingHost) return { cancelled: true };
  confirmingHost = true;
  try {
    // Pencere tepsiye gizliyken ona bagli pencere (sheet) macOS'ta hic gorunmeyebilir.
    const parent = alive() && win.isVisible() ? win : undefined;
    const { response } = await dialog.showMessageBox(parent, HOST_CONFIRM);
    if (response !== 0) return { cancelled: true };
    const failed = await enableServerMode();
    return failed ?? { ok: true };
  } catch (err) {
    // Kimlik hatası: ayrıntı pencerede; sayfaya kısa satır, tepsi ikinci bir pencere açmaz (notified).
    if (isIdentityFailure(err)) {
      notifyIdentityFailure(err, true);
      return { error: hostFailureMessage(err, HOST_PORT), notified: true };
    }
    return { error: hostFailureMessage(err, HOST_PORT) };
  } finally {
    confirmingHost = false;
  }
}

// Tepsiden "Bu bilgisayarı sunucu yap": hata sessizce atılmaz. Kimlik hatası penceresi
// requestServerMode içinde zaten gösterildiyse (notified) ikinci pencere açılmaz.
async function hostFromTray() {
  let result;
  try {
    result = await requestServerMode();
  } catch {
    result = { error: 'Sunucu başlatılamadı' };
  }
  if (!result?.error || result.notified) return;
  const parent = alive() && win.isVisible() ? win : undefined;
  dialog
    .showMessageBox(parent, { type: 'error', title: 'Ipchat', message: 'Sunucu modu açılamadı.', detail: result.error })
    .catch(() => {});
}

async function disableServerMode() {
  connectGeneration += 1; // eski ayarla başlamış denemeler yerel sunucuyu yeniden kaydetmesin
  // Adresle birlikte hatırlanan kimlik de silinir; yoksa eski kendi sunucusu yüzünden uyarı görülürdü.
  // Bilerek istemciye dönen eski sunucu bilgisayarına "daha önce sunucuydu" sorusu yeniden çıkmasın.
  saveConfig(configDir(), answeredConfig({ ...withoutServer(loadConfig(configDir())), serverMode: false }));
  await serverHost?.stop();
  serverHost = null;
  updateTray();
  retried = false;
  showWindow();
  connectToServer();
}

function showWindow() {
  if (!alive()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  retryInBackground();
}

function serverLabelFor(url) {
  const found = knownServers.find((server) => server.url === url);
  if (found?.name) return found.name;
  try {
    const host = new URL(url).hostname;
    return ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(host) ? 'bu bilgisayar' : host;
  } catch {
    return '';
  }
}

// extra: kimliği değişen sunucu ({ url, name, fingerprint }), 'changed' ekranı için;
// 'found' ekranı için bulunan sunucu ({ url, name }); 'blocked' için bağlanılamayan sunucu ({ kind, url, name }).
function showConnectPage(mode, servers = [], extra) {
  setBadge(0);
  setUnreadCount(0);
  if (servers.length) knownServers = servers;
  else if (extra?.url && extra?.name) knownServers = [{ url: extra.url, name: extra.name }];
  tray?.update({ connected: false, serverLabel: '' });
  const query = { mode, theme: themeChoice(), design: designChoice() };
  if (servers.length) query.servers = JSON.stringify(servers);
  if (extra) query[mode === 'found' ? 'found' : mode === 'blocked' ? 'blocked' : 'changed'] = JSON.stringify(extra);
  foundShownUrl = mode === 'found' ? extra?.url ?? null : null;
  serverUrl = null;
  serverFingerprint = null;
  folderAgent.stop();
  foldersSession = null;
  closeFolders();
  // clear() yalnızca BUNDAN SONRA sorulacak sertifika kararlarını reddeder. Chromium daha önce KABUL edilmiş bir
  // (host, sertifika) çiftini kendi önbelleğinde tutar ve açık bağlantılar sürer: clear sonrası aynı oturumdan
  // aynı sunucuya fetch hâlâ 200 verir (gerçek Electron 45'te ölçüldü, closeAllConnections de fark etmedi).
  // Bu sayfa yerel dosya olduğundan pratik sonucu yok; ama "hiçbir sertifika kabul edilmez" garantisi de değildir.
  certTrust.clear();
  onConnectPage = true;
  win.loadFile(path.join(here, 'connect.html'), { query }).catch(() => {});
}

// tlsFingerprint: verifyServer'ın imzalı kimliğe bağladığı sertifika parmak izi; sayfa yalnızca bununla açılır.
function openServer(url, tlsFingerprint) {
  setBadge(0);
  setUnreadCount(0);
  serverUrl = url;
  serverFingerprint = tlsFingerprint;
  certTrust.trust(url, tlsFingerprint);
  onConnectPage = false;
  foundShownUrl = null;
  tray?.update({ connected: true, serverLabel: serverLabelFor(url) });
  win.loadURL(url).catch(() => {});
}

// Süren bağlanma bittiğinde, o sürerken ertelenmiş bir connectToServer isteği varsa bir kez çalıştırır.
function runPendingReconnect() {
  const run = shouldReconnect({ pending: reconnectPending, alive: Boolean(alive()), quitting });
  reconnectPending = false; // yeniden çalıştırmadan önce temizlenir: sonsuz döngü yok
  if (run) connectToServer();
}

async function connectToServer() {
  if (connecting) {
    // Süren iş (bu arada nesil değiştiyse sonucunu atacak) bitince yeniden çalıştırılır.
    reconnectPending = true;
    return;
  }
  connecting = true;
  const started = connectGeneration; // beklemeden önce
  const autoPick = autoPickSingle; // beklemeden önce
  try {
    if (loadConfig(configDir()).serverMode) {
      try {
        await openOwnServer({}, started);
        return;
      } catch (err) {
        // Atılan (eski) denemenin hatası gösterilmez; kimlik hatası penceresi dönem başına bir kez.
        if (stillCurrent(started)) {
          showConnectPage('manual');
          notifyIdentityFailure(err, false);
        }
        return;
      }
    }
    const result = await resolveServer({ configDir: configDir(), autoPickSingle: autoPick });
    serverKnown = networkServerKnown(result);
    updateTray();
    // Bu arada kullanıcı başka sunucuya bağlandıysa (ya da onayladıysa) sonuç atılır.
    if (!stillCurrent(started)) return;
    if (result.status === 'ok') {
      const found = decideFound(result, { dismissedUrl: foundDismissedUrl, shownUrl: foundShownUrl });
      if (found === 'show') {
        // Bilgi ekranı: kaydetme ve açma yok; sayfa bağlanmayı doğrulanmış yoldan (server:submit) yapar.
        showConnectPage('found', [], { url: result.url, name: result.name });
      } else if (found === 'skip') {
        // Aynı adresin bilgi ekranı zaten açıksa (geri sayım sürüyor) yeniden kurulmaz; kullanıcı bu
        // adresi geri çevirdiyse elle adres sayfası.
        if (!(onConnectPage && result.url === foundShownUrl)) showConnectPage('manual');
      } else {
        rememberConnection(result.url, result.identity);
        openServer(result.url, result.tlsFingerprint);
      }
    } else if (result.status === 'changed') {
      const { url, name, fingerprint } = result;
      showConnectPage('changed', [], { url, name, fingerprint });
    } else if (result.status === 'blocked') {
      const { kind, url, name } = result;
      showConnectPage('blocked', [], { kind, url, name });
    } else {
      showConnectPage(result.status, result.servers);
    }
  } catch {
    if (stillCurrent(started)) showConnectPage('manual');
  } finally {
    connecting = false;
    runPendingReconnect();
  }
}

async function retryInBackground() {
  if (!onConnectPage || connecting || !alive()) return;
  connecting = true;
  const started = connectGeneration; // beklemeden önce
  const autoPick = autoPickSingle; // beklemeden önce
  try {
    const result = await resolveServer({ configDir: configDir(), autoPickSingle: autoPick });
    serverKnown = networkServerKnown(result);
    updateTray();
    // Yalnızca 'ok' işlenir; 'changed' arka planda ekran açmaz (kullanıcı zaten bağlantı sayfasında).
    // Bu arada kullanıcı bağlandıysa ya da sayfadan çıkıldıysa sonuç atılır.
    if (result.status === 'ok' && stillCurrent(started, true)) {
      const found = decideFound(result, { dismissedUrl: foundDismissedUrl, shownUrl: foundShownUrl });
      if (found === 'show') {
        // Elle adres/liste sayfasındaki kullanıcı bir anda geçirilmez: önce bilgi ekranı (geri sayımlı).
        showConnectPage('found', [], { url: result.url, name: result.name });
      } else if (found === 'open') {
        rememberConnection(result.url, result.identity);
        retried = false;
        openServer(result.url, result.tlsFingerprint);
      }
      // 'skip': aynı bilgi ekranı zaten açık ya da kullanıcı bu adresi geri çevirdi; sayfa olduğu gibi.
    }
  } catch {
    /* sessizce gec, sayfa oldugu gibi kalir */
  } finally {
    connecting = false;
    runPendingReconnect();
  }
}

async function changeServer() {
  if (confirmingChange) return;
  confirmingChange = true;
  try {
    // Pencere tepsiye gizliyken ona bagli pencere (sheet) macOS'ta hic gorunmeyebilir.
    const parent = alive() && win.isVisible() ? win : undefined;
    const { response } = await dialog.showMessageBox(parent, CHANGE_SERVER_CONFIRM);
    if (response !== 0) return;
    autoPickSingle = false; // disableServerMode içindeki connectToServer'dan ÖNCE
    foundDismissedUrl = null;
    await disableServerMode();
  } finally {
    confirmingChange = false;
  }
}

function createWindow() {
  win = new BrowserWindow({
    ...windowOptions(resolvedTheme()),
    icon: path.join(here, '..', 'assets', 'icon.png'),
    webPreferences: webPreferences(path.join(here, 'preload.cjs')),
  });
  win.once('ready-to-show', () => win.show());

  win.on('close', (event) => {
    if (welcomePending) {
      // Onay yokken tepsi de yok: kapatma düğmesi uygulamayı kapatır, arkada onaysız süreç kalmaz.
      if (!quitting) {
        quitting = true;
        app.quit();
      }
      return;
    }
    if (!quitting) {
      event.preventDefault();
      if (closeAction(process.platform, process.env.XDG_CURRENT_DESKTOP) === 'minimize') win.minimize();
      else win.hide();
    }
  });

  // Linux'ta (tepsisiz GNOME) çıkışın yedek yolu; tepsideki "Çık" ile aynı iş.
  win.webContents.on('before-input-event', (event, input) => {
    if (!isQuitShortcut(process.platform, input)) return;
    event.preventDefault();
    quitting = true;
    app.quit();
  });

  const wc = win.webContents;
  wc.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));

  // Sunucunun kendi adresleri (/uploads/ indirmeleri) sistem tarayıcısına gitmez: UA'sız olduğundan 403 alır
  // ve sertifikayı tanımaz. Uygulamanın kendi oturumunda indirilir (external-policy.js).
  const openOutside = (url) => {
    const what = classifyOpen(url, serverUrl);
    if (what === 'download') wc.downloadURL(url);
    else if (what === 'external') shell.openExternal(url);
  };

  wc.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });

  const guardNavigation = (event, url) => {
    // Onay ekranı hiçbir yere gidemez (welcome.html programla yüklenir; loadFile bu olayı tetiklemez).
    if (!welcomePending && shouldAllowNavigation(url, serverUrl, connectFileUrl)) return;
    event.preventDefault();
    openOutside(url);
  };
  wc.on('will-navigate', guardNavigation);
  wc.on('will-redirect', guardNavigation);

  wc.on('did-finish-load', () => {
    if (serverUrl && wc.getURL().startsWith(serverUrl)) retried = false;
  });

  wc.on('did-navigate', (_event, url, httpResponseCode) => {
    if (serverUrl && url.startsWith(serverUrl) && httpResponseCode >= 400) showConnectPage('manual');
  });

  wc.on('did-fail-load', async (_event, errorCode, _desc, _url, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    if (!serverUrl) {
      win.show();
      return;
    }
    if (retried) return showConnectPage('manual');
    retried = true;
    await connectToServer();
  });
}

ipcMain.handle('server:submit', async (event, text) => {
  if (!isTrustedSender(event.senderFrame?.url, connectFileUrl)) return { error: 'İzin verilmedi' };
  let url;
  try {
    url = normalizeServerUrl(text);
  } catch (err) {
    return { error: err.message };
  }
  // verifyServer'a yalnızca normalizeServerUrl çıktısı (https://host:port) verilir.
  const action = connectAction(await verifyServer(url, getPinned(loadConfig(configDir()))));
  if (action.action === 'confirm') {
    // Kimlik değişmiş: bağlanılmaz, hiçbir şey yazılmaz; sayfa onay ekranını gösterir.
    return { confirm: { url, name: serverLabelFor(url), ...action.info } };
  }
  if (action.action !== 'open') return { error: action.message };
  connectGeneration += 1; // kullanıcının kararı: süren arka plan denemeleri sonuçlarını atsın
  autoPickSingle = true;
  foundDismissedUrl = null;
  rememberConnection(url, action.identity);
  retried = false;
  openServer(url, action.tlsFingerprint);
  return { ok: true };
});

// Kullanıcı "Bağlan ve yeni sunucuyu hatırla" dedi: yeni nonce ile yeniden doğrula ve yalnızca
// kullanıcının gördüğü kimlik (kısa parmak izi; eski sunucu için '') hâlâ aynıysa bağlan.
ipcMain.handle('server:confirm', async (event, text, shown) => {
  if (!isTrustedSender(event.senderFrame?.url, connectFileUrl)) return { error: 'İzin verilmedi' };
  if (typeof text !== 'string' || typeof shown !== 'string') return { error: 'Geçersiz istek' };
  let url;
  try {
    url = normalizeServerUrl(text);
  } catch (err) {
    return { error: err.message };
  }
  const action = confirmAction(await verifyServer(url, getPinned(loadConfig(configDir()))), shown);
  if (action.action !== 'open') return { error: action.message };
  connectGeneration += 1; // kullanıcının kararı: süren arka plan denemeleri sonuçlarını atsın
  autoPickSingle = true;
  foundDismissedUrl = null;
  rememberConnection(url, action.identity);
  retried = false;
  openServer(url, action.tlsFingerprint);
  return { ok: true };
});

// Bilgi ekranında "Başka bir adres yaz": bu adres oturum boyunca bilgi ekranıyla yeniden önerilmez.
ipcMain.handle('server:found-dismiss', (event, url) => {
  if (!isTrustedSender(event.senderFrame?.url, connectFileUrl)) return { error: 'İzin verilmedi' };
  if (typeof url !== 'string' || url === '' || url.length > 2048) return { error: 'Geçersiz istek' };
  foundDismissedUrl = url;
  return { ok: true };
});

ipcMain.handle('server:host', async (event) => {
  if (!isTrustedSender(event.senderFrame?.url, connectFileUrl)) return { error: 'İzin verilmedi' };
  return requestServerMode();
});

// Onaydan sonra (ya da onay gerekmiyorsa hemen) çalışan açılış sırası. Normal açılış ve onay sonrası
// aynı fonksiyonu kullanır, iki yol birbirinden ayrışamaz. Yalnızca bir kez çalışır.
let startupDone = false;
// Kaldırılıp yeniden kurulan eski sunucu bilgisayarı: server-data duruyorsa bir kez sorar (tasarım 2026-12-15).
// Dönüş: sunucu modu başlatıldıysa true (ağ taraması atlanır).
async function offerFormerServer() {
  const dataPath = path.join(configDir(), 'server-data');
  let entries = null;
  try {
    entries = fs.readdirSync(dataPath);
  } catch {
    return false;
  }
  if (!shouldOfferFormerServer(loadConfig(configDir()), entries)) return false;
  const { response } = await dialog.showMessageBox(formerServerPrompt(dataPath));
  try {
    saveConfig(configDir(), answeredConfig(loadConfig(configDir())));
  } catch {
    /* yazılamadıysa bir sonraki açılışta yeniden sorulur */
  }
  if (response !== 0) return false;
  try {
    const failed = await enableServerMode();
    if (!failed) return true;
    dialog.showMessageBox({ type: 'error', title: 'Ipchat', message: 'Sunucu modu açılamadı.', detail: failed.error }).catch(() => {});
  } catch (err) {
    if (isIdentityFailure(err)) notifyIdentityFailure(err, true);
    else dialog.showMessageBox({ type: 'error', title: 'Ipchat', message: 'Sunucu modu açılamadı.', detail: hostFailureMessage(err, HOST_PORT) }).catch(() => {});
  }
  return false;
}

function startApp() {
  if (startupDone) return;
  startupDone = true;
  const config = loadConfig(configDir());
  if (autostartStartupAction(config, app.isPackaged) === 'clear') {
    app.setLoginItemSettings(loginItemSettings(false));
    try {
      saveConfig(configDir(), { ...config, autostartDefaultOff: true });
    } catch {
      /* yazılamadıysa bir sonraki açılışta yeniden temizlenir */
    }
  }
  if (process.platform === 'win32' && app.isPackaged) {
    // Önceki kaldırma hesapları geçici klasörde bıraktıysa yönetici bilsin; klasöre dokunulmaz.
    let tmpExists = false;
    try {
      tmpExists = fs.existsSync(path.join(path.dirname(configDir()), 'ipchat-server-data-tmp'));
    } catch {
      tmpExists = false;
    }
    const leftover = leftoverServerDataNotice(configDir(), tmpExists);
    if (leftover) dialog.showMessageBox({ type: 'warning', title: 'Ipchat', message: leftover.message, detail: leftover.detail });
  }
  reminders = createRemindersService({
    dir: configDir(),
    here,
    loadConfig,
    saveConfig,
    webPreferences: (preload) => webPreferences(preload),
    getBackground: () => backgroundFor(resolvedTheme()),
    getTheme: () => themeChoice(),
    getDesign: () => designChoice(),
  });
  tray = createTray({
    showWindow,
    changeServer,
    uninstall: uninstallEverything,
    hostServer: () => hostFromTray(),
    stopHosting: disableServerMode,
    quit: async () => {
      quitting = true;
      await serverHost?.stop();
      app.quit();
    },
    isAutoStart: () => app.getLoginItemSettings(loginItemQuery()).openAtLogin,
    setAutoStart: (value) => app.setLoginItemSettings(loginItemSettings(value)),
    isRemindersOn: () => reminders.isOn(),
    setRemindersOn: (value) => setRemindersFromTray(value),
    showCalendar: () => reminders.showCalendar(),
    isFoldersOn: foldersOn,
    setFoldersOn: (value) => (value ? openFolders() : closeFolders()),
    isNotificationsMuted: () => mutedFromConfig(loadConfig(configDir())),
    setNotificationsMuted: (value) => {
      setNotificationsMuted(value);
    },
    sharedFolders: () => folderAgent.folders(),
    shareFolder: shareFolderFromTray,
    agentStatus: agentStatusText,
    unshareFolder: unshareFolderFromTray,
  });
  // Kullanıcı isteği (10 Aralık): takvim her açılışta KAPALI başlar; kutu işaretliyken takvim penceresi yoktu.
  reminders.setOn(false);
  if (!alive()) createWindow(); // onay yolunda pencere zaten açık
  offerFormerServer()
    .catch(() => false)
    .then((started) => {
      if (!started) connectToServer();
    });
  setInterval(retryInBackground, RETRY_INTERVAL_MS).unref();
}

// Klasörler penceresi (takvim gibi aç/kapa). Bağlı sunucunun web arayüzünü `?view=folders` ile açar; yalnızca sunucu bağlıyken.
let foldersWin = null;
let foldersSession = null; // { token, user }: ana pencerenin oturumu, yalnızca bellekte
const foldersOn = () => Boolean(foldersWin && !foldersWin.isDestroyed());

function notifyFoldersState() {
  if (alive()) win.webContents.send('ipchat:folders-state', foldersOn());
  tray?.refresh();
}

function closeFolders() {
  if (foldersOn()) foldersWin.close();
}

function openFolders() {
  if (foldersOn()) {
    if (foldersWin.isMinimized()) foldersWin.restore();
    foldersWin.focus();
    return true;
  }
  const url = foldersWindowUrl(serverUrl);
  if (!url) return false;
  const w = new BrowserWindow({
    ...foldersWindowOptions(
      backgroundFor(resolvedTheme()),
      foldersBoundsFromConfig(loadConfig(configDir())),
      screen.getAllDisplays().map((d) => d.workArea)
    ),
    icon: path.join(here, '..', 'assets', 'icon.png'),
    webPreferences: webPreferences(path.join(here, 'preload.cjs')),
  });
  foldersWin = w;
  w.once('ready-to-show', () => w.show());
  const wc = w.webContents;
  wc.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  const openOutside = (target) => {
    const what = classifyOpen(target, serverUrl);
    if (what === 'download') wc.downloadURL(target);
    else if (what === 'external') shell.openExternal(target);
  };
  wc.setWindowOpenHandler(({ url: target }) => {
    openOutside(target);
    return { action: 'deny' };
  });
  const guard = (event, target) => {
    if (shouldAllowNavigation(target, serverUrl, connectFileUrl)) return;
    event.preventDefault();
    openOutside(target);
  };
  wc.on('will-navigate', guard);
  wc.on('will-redirect', guard);
  w.on('close', () => {
    // Kapanırken boyut/konum kaydedilir; yazılamazsa sessiz (sonraki açılış varsayılan).
    try {
      saveConfig(configDir(), withFoldersBounds(loadConfig(configDir()), w.getBounds()));
    } catch {
      /* kayıt yazılamadı */
    }
  });
  w.on('closed', () => {
    if (foldersWin === w) foldersWin = null;
    notifyFoldersState();
  });
  w.loadURL(url).catch(() => {});
  notifyFoldersState();
  return true;
}

// Tepsideki "Takvim ve hatırlatıcılar" kutusu. Açarken sınırlar açıkça söylenir (tasarım §11/§12).
function setRemindersFromTray(value) {
  const result = reminders.setOn(value);
  if (result.error) {
    dialog.showMessageBox({ type: 'warning', title: 'Ipchat', message: 'Takvim açılamadı.', detail: result.error });
  } else if (value) {
    reminders.showCalendar();
    dialog.showMessageBox({
      type: 'info',
      title: 'Ipchat',
      message: 'Takvim ve hatırlatıcılar açıldı.',
      detail:
        'Hatırlatıcılar yalnızca Ipchat çalışırken çalar (tepside açık olması yeterli); uygulama kapalıyken ya da bilgisayar kapalıyken çalmaz.\n\n' +
        'Hatırlatıcılar yalnızca bu bilgisayarda durur, sunucuya gitmez. Ipchat kaldırılırsa hatırlatıcılar da silinir; saklamak için takvimde sağ tıkla: "CSV\'ye aktar…".',
    });
  }
  tray?.refresh();
}

// İlk açılış onayı köprüleri: yalnızca welcome.html kullanabilir.
ipcMain.handle('welcome:text', (event) => {
  if (!isTrustedSender(event.senderFrame?.url, welcomeFileUrl)) return { error: 'İzin verilmedi' };
  return { removal: removalRule(process.platform) };
});

ipcMain.handle('welcome:accept', (event) => {
  if (!isTrustedSender(event.senderFrame?.url, welcomeFileUrl)) return { error: 'İzin verilmedi' };
  // Onay beklenmiyorsa (zaten verildi) açılış yeniden çalıştırılmaz.
  if (!welcomePending) return { error: 'Onay zaten verildi' };
  try {
    saveConfig(configDir(), { ...loadConfig(configDir()), welcomeAccepted: welcomeRecord(new Date()) });
  } catch {
    /* onay kaydedilemedi: bu oturum devam eder, bir sonraki açılışta ekran yeniden çıkar (tasarım §7.4.1) */
  }
  welcomePending = false;
  startApp();
  return { ok: true };
});

ipcMain.handle('welcome:quit', (event) => {
  if (!isTrustedSender(event.senderFrame?.url, welcomeFileUrl)) return { error: 'İzin verilmedi' };
  // Onay verildikten sonra bu köprüyle uygulama kapatılamaz.
  if (!welcomePending) return { error: 'Onay zaten verildi' };
  // Hiçbir şey kaydedilmez; bir sonraki açılışta ekran yeniden çıkar.
  quitting = true;
  app.quit();
  return { ok: true };
});

// Tema köprüsü: bağlı sunucunun sayfası (web arayüzü) ve uygulamanın kendi sayfaları okuyabilir;
// yazma yalnızca bağlı sunucunun sayfasından (menü oradadır). Değer yedi geçerli seçenekle (koyu, açık, otomatik ve dört cam teması) denetlenir.
ipcMain.handle('theme:get', (event) => {
  if (!isThemeSender(event.senderFrame?.url, serverUrl, [connectFileUrl, welcomeFileUrl])) return { error: 'İzin verilmedi' };
  return themeChoice();
});

// Ana ekrandaki "Takvim" düğmesi: tepsideki "Takvim ve hatırlatıcılar" kutusuyla aynı iş (yalnızca bağlı sunucunun sayfası).
ipcMain.handle('calendar:get', (event) => {
  if (!isThemeSender(event.senderFrame?.url, serverUrl, [])) return { error: 'İzin verilmedi' };
  return reminders.isOn();
});

ipcMain.handle('calendar:set', (event, value) => {
  if (!isThemeSender(event.senderFrame?.url, serverUrl, [])) return { error: 'İzin verilmedi' };
  if (typeof value !== 'boolean') return { error: 'Geçersiz değer' };
  setRemindersFromTray(value);
  return reminders.isOn();
});

// Klasörler penceresi oturumu: ana pencere verir (null = çıkış, pencere kapanır), klasörler penceresi okur.
ipcMain.handle('folders:session-set', (event, value) => {
  if (!isServerSender(event.senderFrame?.url, serverUrl)) return;
  foldersSession = cleanFoldersSession(value);
  if (!foldersSession) closeFolders();
  else if (foldersOn()) foldersWin.webContents.send('ipchat:folders-session', foldersSession);
});

ipcMain.handle('folders:session-get', (event) => {
  if (!isServerSender(event.senderFrame?.url, serverUrl)) return null;
  return foldersSession;
});

// Klasörler penceresi düğmesi (ana ekran + tepsi): yalnızca bağlı sunucunun sayfası.
ipcMain.handle('folders:get', (event) => {
  if (!isThemeSender(event.senderFrame?.url, serverUrl, [])) return { error: 'İzin verilmedi' };
  return foldersOn();
});

ipcMain.handle('folders:set', (event, value) => {
  if (!isThemeSender(event.senderFrame?.url, serverUrl, [])) return { error: 'İzin verilmedi' };
  if (typeof value !== 'boolean') return { error: 'Geçersiz değer' };
  if (value) openFolders();
  else closeFolders();
  return foldersOn();
});

ipcMain.handle('theme:set', (event, choice) => {
  if (!isThemeSender(event.senderFrame?.url, serverUrl, [])) return { error: 'İzin verilmedi' };
  const next = withTheme(loadConfig(configDir()), choice);
  if (!next) return { error: 'Geçersiz tema' };
  try {
    saveConfig(configDir(), next);
  } catch {
    return { error: 'Tema kaydedilemedi' };
  }
  applyNativeTheme();
  return { ok: true, theme: choice };
});

// Arayüz tasarımı köprüsü: okuma bağlı sunucunun sayfası ve uygulamanın kendi sayfaları; yazma yalnızca
// bağlı sunucunun sayfasından (menü oradadır). Değer üç geçerli seçenekle denetlenir; yeni değer bir sonraki
// açılan masaüstü sayfasında (bağlantı, ilk açılış, takvim) uygulanır.
ipcMain.handle('design:get', (event) => {
  if (!isThemeSender(event.senderFrame?.url, serverUrl, [connectFileUrl, welcomeFileUrl])) return { error: 'İzin verilmedi' };
  return designChoice();
});

ipcMain.handle('design:set', (event, choice) => {
  if (!isThemeSender(event.senderFrame?.url, serverUrl, [])) return { error: 'İzin verilmedi' };
  const next = withDesign(loadConfig(configDir()), choice);
  if (!next) return { error: 'Geçersiz tasarım' };
  try {
    saveConfig(configDir(), next);
  } catch {
    return { error: 'Tasarım kaydedilemedi' };
  }
  return { ok: true, design: choice };
});

// Bildirim anahtarı köprüsü: yalnızca bağlı sunucunun sayfası; tepsi kutusuyla aynı config.json alanı.
function setNotificationsMuted(value) {
  const next = withMuted(loadConfig(configDir()), value);
  if (!next) return { error: 'Geçersiz değer' };
  try {
    saveConfig(configDir(), next);
  } catch {
    return { error: 'Bildirim ayarı kaydedilemedi' };
  }
  return { ok: true, muted: value };
}

ipcMain.handle('notifications:getMuted', (event) => {
  if (!isThemeSender(event.senderFrame?.url, serverUrl, [])) return { error: 'İzin verilmedi' };
  return mutedFromConfig(loadConfig(configDir()));
});

ipcMain.handle('notifications:setMuted', (event, value) => {
  if (!isThemeSender(event.senderFrame?.url, serverUrl, [])) return { error: 'İzin verilmedi' };
  return setNotificationsMuted(value);
});

// preload.cjs sayfa boyanmadan önce eşzamanlı sorar (yanıp sönme olmasın); yetkisiz gönderene null.
ipcMain.on('theme:getSync', (event) => {
  if (!isThemeSender(event.senderFrame?.url, serverUrl, [])) {
    event.returnValue = null;
    return;
  }
  event.returnValue = { theme: themeChoice(), design: designChoice() };
});

// Oturum: (1) sunucu yumuşak tarayıcı engeli için UA'ya IpchatDesktop/<sürüm> eklenir; (2) kendinden imzalı
// sertifika yalnızca doğrulanan host + parmak iziyle kabul edilir, başka her sertifika reddedilir.
// Pencere (ve onay ekranı) açılmadan ÖNCE çağrılır.
function configureSession() {
  const ses = session.defaultSession;
  ses.setUserAgent(desktopUserAgent(ses.getUserAgent(), app.getVersion()));
  ses.setCertificateVerifyProc((request, callback) => certTrust.verifyProc(request, callback));
}

function start() {
  app.on('second-instance', showWindow);
  app.on('activate', showWindow);
  app.on('before-quit', () => {
    folderAgent.stop();
    quitting = true;
    reminders?.stop();
    serverHost?.stop();
  });
  app.on('window-all-closed', () => {
    /* tepside yasamaya devam eder */
  });

  app.whenReady().then(() => {
    configureSession();
    // Pencere çerçevesi ve sistem iletişim kutuları seçilen temayı izlesin (pencere açılmadan önce;
    // Windows başlık çubuğunda etkisi sistem sürümüne bağlı, gerçek Electron'da denenmedi).
    nativeTheme.themeSource = themeSourceFor(themeChoice());
    // Otomatik'te işletim sistemi ayarı değişince pencere zemini de değişsin (sayfalar kendileri izler).
    nativeTheme.on('updated', () => {
      if (alive()) win.setBackgroundColor(backgroundFor(resolvedTheme()));
      reminders?.setTheme(themeChoice());
    });
    if (needsWelcome(loadConfig(configDir()), app.isPackaged)) {
      // Kapı (tasarım §7.4): yalnızca pencere ve onay ekranı. Gerisi welcome:accept'te startApp ile.
      welcomePending = true;
      createWindow();
      win.loadFile(path.join(here, 'welcome.html'), { query: { theme: themeChoice(), design: designChoice() } }).catch(() => {});
      return;
    }
    startApp();
  });
}

if (app.requestSingleInstanceLock()) {
  start();
} else {
  app.exit(0);
}
