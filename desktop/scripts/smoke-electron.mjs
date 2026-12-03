// Gerçek Electron duman testi (npm test'e GİRMEZ): sunucu + uygulama açılır, yalnızca doğrulanan
// parmak iziyle sertifika kabul edilir, UA ifadesi sunucuya ulaşır.
// Kullanım (başsız Linux): xvfb-run -a node desktop/scripts/smoke-electron.mjs
// Önkoşul: electron indirilmiş (node node_modules/electron/install.js) ve web/dist derlenmiş.
// Sonuç: her denetim için "OK"/"HATA" satırı; en az bir hata varsa çıkış kodu 1.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadOrCreateTls } from '../../server/src/tls.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..');
const electronBin = path.join(root, 'node_modules', '.bin', 'electron');
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'OK   ' : 'HATA '} ${name}${detail ? ' :: ' + detail : ''}`);
};

const freePort = () =>
  new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));

async function until(fn, ms = 30000, step = 250) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > end) return null;
    await sleep(step);
  }
}

// CDP: tek bir sayfa hedefine bağlanıp ifade değerlendirir.
async function cdpSession(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) pending.get(msg.id)(msg);
  };
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const my = ++id;
      pending.set(my, resolve);
      ws.send(JSON.stringify({ id: my, method, params }));
    });
  return {
    async evaluate(expression) {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      return r.result?.result?.value;
    },
    close: () => ws.close(),
  };
}

// CORS açık küçük HTTPS sunucusu (sayfadan fetch edilir).
async function corsServer(tls) {
  const server = https.createServer({ key: tls.key, cert: tls.cert }, (req, res) => {
    res.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': 'application/json' });
    res.end('{"app":"baska"}');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return server;
}

const children = [];
const cleanup = () => {
  for (const c of children) {
    try {
      c.kill('SIGKILL');
    } catch {
      /* kapalı */
    }
  }
};
process.on('exit', cleanup);

async function main() {
  if (!fs.existsSync(path.join(root, 'web', 'dist', 'index.html'))) throw new Error('web/dist yok: önce npm run build');
  if (!fs.existsSync(path.join(root, 'node_modules', 'electron', 'dist'))) throw new Error('electron indirilmemiş');

  const dataDir = tmp('ipchat-smoke-data-');
  const userData = tmp('ipchat-smoke-user-');
  const port = await freePort();
  const debugPort = await freePort();

  // 1) Gerçek sunucu (varsayılan: HTTPS + tarayıcı engeli açık).
  const server = spawn(process.execPath, [path.join(root, 'server', 'src', 'index.js')], {
    env: { ...process.env, PORT: String(port), IPCHAT_DATA_DIR: dataDir, IPCHAT_TLS: '', IPCHAT_ALLOW_BROWSER: '', IPCHAT_PARENT_PID: String(process.pid) },
    stdio: 'ignore',
  });
  children.push(server);
  const tlsReady = await until(async () => fs.existsSync(path.join(dataDir, 'tls.crt')) && fs.existsSync(path.join(dataDir, 'ipchat.db')), 20000);
  check('sunucu açıldı ve sertifika üretti', Boolean(tlsReady));
  const tls = loadOrCreateTls(dataDir); // dosyadan okur (üretmez)
  const up = await until(
    () =>
      new Promise((resolve) => {
        https.get({ host: '127.0.0.1', port, path: '/api/health', rejectUnauthorized: false }, (res) => {
          res.resume();
          resolve(res.statusCode === 200);
        }).on('error', () => resolve(false));
      }),
    20000
  );
  check('sunucu HTTPS sağlık ucuna cevap veriyor', Boolean(up));

  // 2) İkinci sunucular: biri FARKLI sertifikalı, biri AYNI sertifikalı (aynı host 127.0.0.1, başka port).
  const otherTls = loadOrCreateTls(tmp('ipchat-smoke-other-'));
  const differentCert = await corsServer(otherTls);
  const sameCert = await corsServer(tls);

  // 3) Uygulama ayarı: bu adres hatırlanır, kimlik sabitlenmemiş (ilk görülen, TOFU).
  fs.writeFileSync(path.join(userData, 'config.json'), JSON.stringify({ lastServer: `https://127.0.0.1:${port}` }));

  // 4) Gerçek Electron (xvfb altında çalışıyorsa DISPLAY vardır).
  const electron = spawn(
    electronBin,
    [path.join(root, 'desktop'), '--no-sandbox', '--disable-gpu', `--user-data-dir=${userData}`, `--remote-debugging-port=${debugPort}`],
    { env: { ...process.env }, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  children.push(electron);
  let electronOut = '';
  electron.stdout.on('data', (d) => (electronOut += d));
  electron.stderr.on('data', (d) => (electronOut += d));

  const target = await until(async () => {
    const list = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
    return list.find((t) => t.type === 'page' && t.url.startsWith(`https://127.0.0.1:${port}`)) ?? null;
  }, 45000);
  check('uygulama sunucu sayfasını https ile açtı (sertifika, doğrulanan parmak iziyle kabul edildi)', Boolean(target), target?.url ?? electronOut.slice(-400));
  if (!target) return;

  const page = await cdpSession(target.webSocketDebuggerUrl);
  await sleep(1500);
  const ua = await page.evaluate('navigator.userAgent');
  check('sayfanın User-Agent değerinde IpchatDesktop/<sürüm> var', /IpchatDesktop\/\d/.test(String(ua)), String(ua));
  const body = await page.evaluate('document.body ? document.body.innerText : ""');
  check('sunucu arayüzü geldi (403 "yalnızca masaüstü" sayfası DEĞİL)', typeof body === 'string' && !body.includes('yalnızca masaüstü uygulamasından açılır'), String(body).slice(0, 80));
  const title = await page.evaluate('document.title');
  check('sayfa başlığı Ipchat', String(title).includes('Ipchat'), String(title));

  const fetchOk = (url) => page.evaluate(`fetch(${JSON.stringify(url)}).then(r => r.status, e => 'HATA:' + e.message)`);
  check('sayfa, kendi sunucusuna (doğrulanan sertifika) fetch yapabiliyor', (await fetchOk(`https://127.0.0.1:${port}/api/health`)) === 200);
  const sameStatus = await fetchOk(`https://127.0.0.1:${sameCert.address().port}/x`);
  check('AYNI sertifikayı sunan sunucu kabul edilir (karar parmak iziyle, host aynı)', sameStatus === 200, String(sameStatus));
  const diffStatus = await fetchOk(`https://127.0.0.1:${differentCert.address().port}/x`);
  check('aynı hostta FARKLI sertifika sunan sunucu REDDEDİLİR (parmak izi uyuşmuyor)', typeof diffStatus === 'string' && diffStatus.startsWith('HATA'), String(diffStatus));

  // Socket.IO (wss) sayfa içinden: yetkisiz belirteçle el sıkışma tamamlanıp "Yetkisiz" gelmeli (UA + TLS geçti).
  const wss = await page.evaluate(`new Promise((resolve) => {
    const s = new WebSocket('wss://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket');
    s.onopen = () => { s.close(); resolve('açıldı'); };
    s.onerror = () => resolve('HATA');
    setTimeout(() => resolve('zaman aşımı'), 8000);
  })`);
  check('wss (WebSocket) bağlantısı UA ve doğrulanan sertifikayla açılıyor', wss === 'açıldı', String(wss));

  page.close();
  differentCert.close();
  sameCert.close();

  // 5) Kimlik, ayar dosyasına sabitlendi mi (TOFU)?
  const saved = JSON.parse(fs.readFileSync(path.join(userData, 'config.json'), 'utf8'));
  check('ilk bağlanışta sunucu kimliği config.json içine sabitlendi', typeof saved.serverIdentity?.fingerprint === 'string' && saved.lastServer === `https://127.0.0.1:${port}`);
  const fp = crypto.createHash('sha256').update(new crypto.X509Certificate(tls.cert).raw).digest('hex');
  check('(bilgi) sunucu sertifika parmak izi', fp === tls.fingerprint, fp.slice(0, 16));
}

try {
  await main();
} catch (err) {
  check('duman testi çalıştı', false, err.message);
} finally {
  cleanup();
}
const failed = results.filter((r) => !r).length;
console.log(failed ? `\n${failed} denetim BAŞARISIZ` : '\nTüm denetimler geçti');
process.exit(failed ? 1 : 0);
