import { spawn } from 'node:child_process';
import https from 'node:https';
import os from 'node:os';

export function lanUrls(port, interfaces = os.networkInterfaces()) {
  const urls = [];
  for (const list of Object.values(interfaces)) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254')) {
        urls.push(`https://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

// Sunucu kendinden imzalı sertifikayla HTTPS konuşur; sağlık sorusunda zincir doğrulanmaz (yalnızca "ayakta mı").
// Kimlik ve kanal doğrulaması ayrıca verifyServer ile yapılır.
function healthy(port) {
  return new Promise((resolve) => {
    const req = https.get(
      { host: '127.0.0.1', port, path: '/api/health', rejectUnauthorized: false, agent: false, timeout: 800 },
      (res) => {
        let body = '';
        res.on('data', (d) => {
          if (body.length < 4096) body += d;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body)?.app === 'ipchat');
          } catch {
            resolve(false);
          }
        });
        res.on('error', () => resolve(false));
      }
    );
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

export function startServerProcess({ execPath, entry, port, dataDir, webDist, timeoutMs = 10000, onExit }) {
  return new Promise((resolve, reject) => {
    const child = spawn(execPath, [entry], {
      // Sunucu modunda TLS ve tarayıcı engeli her zaman açıktır; ortamdan gelen geliştirme bayrakları taşınmaz.
      env: {
        ...process.env,
        IPCHAT_TLS: '',
        IPCHAT_ALLOW_BROWSER: '',
        ELECTRON_RUN_AS_NODE: '1',
        PORT: String(port),
        IPCHAT_DATA_DIR: dataDir,
        IPCHAT_WEB_DIST: webDist,
        IPCHAT_PARENT_PID: String(process.pid),
      },
      stdio: 'ignore',
      windowsHide: true,
    });

    let exited = false;
    let settled = false;
    // exitCode: alt süreç sağlıklı olmadan kendisi çıktıysa çıkış kodu (ör. kimlik hatası 78).
    // Zaman aşımı ya da başlatma hatasında yoktur.
    const failStart = (exitCode) => {
      if (settled) return;
      settled = true;
      if (!exited) child.kill();
      const err = new Error('Sunucu başlatılamadı');
      if (Number.isInteger(exitCode)) err.exitCode = exitCode;
      reject(err);
    };

    child.on('error', () => failStart());
    child.on('exit', (code) => {
      exited = true;
      if (!settled) failStart(code);
      else onExit?.(code);
    });

    const deadline = Date.now() + timeoutMs;
    (async () => {
      while (!settled && Date.now() < deadline) {
        if (exited) return;
        if (await healthy(port)) {
          settled = true;
          resolve({
            port,
            stop: () =>
              new Promise((done) => {
                if (exited) return done();
                child.once('exit', () => done());
                child.kill();
              }),
          });
          return;
        }
        await new Promise((r) => setTimeout(r, 200));
      }
      failStart();
    })();
  });
}
