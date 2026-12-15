import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';

import { authRouter } from './routes/auth.js';
import { createAdminRouter } from './routes/admin.js';
import { startDiscovery } from './discovery.js';
import { dataDir } from './db.js';
import { loadOrCreateIdentity, IDENTITY_EXIT_CODE } from './identity.js';
import { loadOrCreateTls, TLS_EXIT_CODE } from './tls.js';
import { browserGuard, engineAllowRequest } from './browser-guard.js';
import { createIdentityRouter } from './routes/identity.js';
import { createProfileRouter } from './routes/profile.js';
import { messagesRouter } from './routes/messages.js';
import { uploadRouter } from './routes/upload.js';
import { uploadsStatic } from './uploads.js';
import { unreadRouter } from './routes/unread.js';
import { createFoldersRouter } from './routes/folders.js';
import { startMidnightTimer } from './status.js';
import { errorHandler } from './errors.js';
import { attachSockets } from './sockets/index.js';
import { startCleanupScheduler } from './cleanup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;

// Sunucu kimliği dinlemeden önce yüklenir; okunamazsa yeni anahtar üretilmez, sunucu başlamaz.
// Ayrı çıkış kodu: masaüstü uygulaması bunu görüp yöneticiye ne yapacağını anlatır.
let identity;
try {
  identity = loadOrCreateIdentity(dataDir);
} catch (err) {
  console.error('Hata: sunucu kimliği okunamadı, sunucu başlatılmıyor: ' + err.message);
  process.exit(IDENTITY_EXIT_CODE);
}

// Varsayılan HTTPS (kendinden imzalı sertifika, server-data/tls.*). Geliştirme: IPCHAT_TLS=0 düz HTTP.
// Tarayıcı engeli geliştirmede IPCHAT_ALLOW_BROWSER=1 ile kapanır (tasarım 2026-12-03 §2.1, §2.4).
const useTls = process.env.IPCHAT_TLS !== '0';
const allowBrowser = process.env.IPCHAT_ALLOW_BROWSER === '1';
let tls = null;
if (useTls) {
  try {
    tls = loadOrCreateTls(dataDir);
  } catch (err) {
    console.error('Hata: sunucunun sertifika dosyaları (tls.key, tls.crt) hazırlanamadı, sunucu başlatılmıyor. Veri klasörüne yazılabildiğinden ve diskin dolu olmadığından emin ol: ' + err.message);
    process.exit(TLS_EXIT_CODE);
  }
}

const app = express();
app.use(browserGuard({ allowBrowser }));
app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ ok: true, app: 'ipchat' }));

app.use('/uploads', uploadsStatic);

const server = tls ? https.createServer({ key: tls.key, cert: tls.cert }, app) : http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, allowRequest: engineAllowRequest({ allowBrowser }) });
attachSockets(io);
startMidnightTimer(io);

app.use('/api', createIdentityRouter(identity, { tlsFingerprint: tls?.fingerprint ?? '' }));
app.use('/api', authRouter);
app.use('/api', createAdminRouter(io));
app.use('/api', createProfileRouter(io));
app.use('/api', messagesRouter);
app.use('/api', uploadRouter);
app.use('/api', unreadRouter);
app.use('/api', createFoldersRouter(io));

const webDist = process.env.IPCHAT_WEB_DIST || path.join(__dirname, '..', '..', 'web', 'dist');
app.use(express.static(webDist));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
  res.sendFile(path.join(webDist, 'index.html'), (err) => {
    if (err) next();
  });
});

app.use(errorHandler);

const parentPid = Number(process.env.IPCHAT_PARENT_PID);
if (parentPid) {
  setInterval(() => {
    try {
      process.kill(parentPid, 0);
    } catch {
      process.exit(0);
    }
  }, 2000).unref();
}

function lanAddresses() {
  const addrs = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254')) {
        addrs.push(net.address);
      }
    }
  }
  return addrs;
}

server.listen(PORT, '0.0.0.0', () => {
  startDiscovery(Number(PORT), { fingerprint: identity.fingerprint, tls: Boolean(tls) });
  // Eski dosya teklifleri: açılışta ve her 24 saatte bir (ağ gerekmez).
  startCleanupScheduler(io);
  console.log('');
  console.log('======================================================');
  console.log('  Ipchat sunucusu calisiyor!');
  console.log('');
  const scheme = tls ? 'https' : 'http';
  console.log(`  Bu bilgisayarda:      ${scheme}://localhost:${PORT}`);
  const addrs = lanAddresses();
  if (addrs.length > 0) {
    console.log('  Agdaki diger cihazlar su adresi kullanmali:');
    for (const addr of addrs) {
      console.log(`      ${scheme}://${addr}:${PORT}`);
    }
  } else {
    console.log('  Uyari: LAN IP adresi bulunamadi, ag baglantisini kontrol edin.');
  }
  console.log('======================================================');
  console.log('');
});
