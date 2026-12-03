// Gerçek Electron duman testi (npm test'e GİRMEZ): sunucu + uygulama açılır, yalnızca doğrulanan
// parmak iziyle sertifika kabul edilir, UA ifadesi sunucuya ulaşır; gerçek arayüzde dosya kartı ve resim
// görüntüleyici İNDİRMESİ uygulama içinde çalışır; sunucu sertifikası çalışırken yenilenince uygulama
// yeniden başlatılmadan kurtarılır. SINIR: Windows/Mac'te Türkçe dosya adının kaydedilmesi burada denenemez
// (başsız Chromium ASCII olmayan adı 'download' diye kaydeder).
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
import { io } from 'socket.io-client';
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
    send,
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

// Yerel döngü sunucusuna, sertifika denetimi kapalı (yalnızca bu betik; Electron'a env geçmez) küçük istek yardımcısı.
function rawRequest(port, method, p, headers, body) {
  return new Promise((resolve, reject) => {
    const req = https.request({ host: '127.0.0.1', port, path: p, method, headers, rejectUnauthorized: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = {};
        try { json = JSON.parse(text); } catch { /* json değil */ }
        resolve({ status: res.statusCode, json });
      });
    });
    req.on('error', reject);
    req.end(body);
  });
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
  const startServer = () => {
    const c = spawn(process.execPath, [path.join(root, 'server', 'src', 'index.js')], {
      env: { ...process.env, PORT: String(port), IPCHAT_DATA_DIR: dataDir, IPCHAT_TLS: '', IPCHAT_ALLOW_BROWSER: '', IPCHAT_PARENT_PID: String(process.pid) },
      stdio: 'ignore',
    });
    children.push(c);
    return c;
  };
  let server = startServer();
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

  // --- Dosya indirme (K1): kart/görüntüleyici indirmesi uygulamanın KENDİ oturumunda olmalı ---
  // Gerçek arayüzden: yönetici hesabı + dosya gönderen ikinci kullanıcı (API + socket.io, masaüstü UA'sıyla).
  const UA = 'IpchatDesktop/0 smoke';
  const api = async (method, p, body, token) => {
    const data = body ? JSON.stringify(body) : undefined;
    return rawRequest(port, method, p, { 'content-type': 'application/json', 'user-agent': UA, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(data ? { 'content-length': Buffer.byteLength(data) } : {}) }, data);
  };
  const admin = (await api('POST', '/api/register', { username: 'yonetici', password: 'parola1234' })).json;
  const ali = (await api('POST', '/api/register', { username: 'ali', password: 'parola1234' })).json;
  await api('POST', `/api/admin/users/${ali.userId}/approve`, null, admin.token);
  const aliLogin = (await api('POST', '/api/login', { username: 'ali', password: 'parola1234' })).json;
  const upload = async (name, type, bytes) => {
    const boundary = '----smoke' + crypto.randomBytes(8).toString('hex');
    const head = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`, 'utf8');
    const data = Buffer.concat([head, Buffer.from(bytes), Buffer.from(`\r\n--${boundary}--\r\n`)]);
    const res = await rawRequest(port, 'POST', '/api/upload', { 'user-agent': UA, authorization: `Bearer ${aliLogin.token}`, 'content-type': `multipart/form-data; boundary=${boundary}`, 'content-length': data.length }, data);
    return res.json;
  };
  const TXT = 'Merhaba Ipchat indirme denemesi\n';
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const txtUp = await upload('Öğrenci Listesi.txt', 'text/plain', Buffer.from(TXT));
  const pngUp = await upload('Sınıf resmi.png', 'image/png', PNG);
  const sock = io(`https://127.0.0.1:${port}`, { auth: { token: aliLogin.token }, rejectUnauthorized: false, extraHeaders: { 'user-agent': UA }, transports: ['websocket'] });
  await new Promise((resolve, reject) => {
    sock.on('connect', resolve);
    sock.on('connect_error', reject);
  });
  const send = (up) =>
    new Promise((resolve) => sock.emit('message:send', { recipientType: 'user', recipientId: admin.userId, fileUrl: up.url, fileName: up.fileName, fileType: up.fileType }, resolve));
  const sent = [await send(txtUp), await send(pngUp)];
  check('hazırlık: iki dosya mesajı (metin + resim) sunucuya gitti', sent.every((a) => a && !a.error), JSON.stringify(sent).slice(0, 120));
  sock.close();

  // Uygulamanın kendi sayfasında yönetici olarak giriş (gerçek form), sonra ali'nin sohbeti.
  await page.evaluate(`(() => {
    const set = (id, v) => { const el = document.getElementById(id); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
    set('login-username', 'yonetici'); set('login-password', 'parola1234');
    document.querySelector('form button[type=submit]').click();
  })()`);
  const waitPage = async (expr, ms = 15000) => until(async () => (await page.evaluate(expr)) || null, ms, 300);
  const clickText = (sel, text) => `(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.includes(${JSON.stringify(text)})); if (!el) return false; el.click(); return true; })()`;
  // İlk girişte 4 haneli PIN belirlenir (atlanamaz): 1234 ve ✓.
  const pressKey = (k) => page.evaluate(`(() => { const b = [...document.querySelectorAll('button.pin-key')].find((e) => e.textContent.trim() === ${JSON.stringify(k)}); if (b && !b.disabled) b.click(); return Boolean(b); })()`);
  await waitPage(`document.body.innerText.includes('PIN')`, 8000);
  await sleep(500);
  for (const d of ['1', '2', '3', '4']) {
    await pressKey(d);
    await sleep(250);
  }
  await pressKey('✓');
  await sleep(1200);
  check('gerçek arayüzde giriş yapıldı (kişi listesi göründü)', Boolean(await waitPage(`document.body.innerText.includes('ali')`)), String(await page.evaluate('document.body.innerText')).slice(0, 80));
  await page.evaluate(`(() => { const el = [...document.querySelectorAll('.contact-list .contact-name')].find((e) => e.textContent.trim() === 'ali'); if (el) el.closest('[class*=contact]').click(); const row = el?.parentElement?.parentElement; if (row) row.click(); })()`);
  const cardReady = await waitPage(`Boolean(document.querySelector('a.file-card'))`);
  check('sohbette dosya kartı (a.file-card) ve resim düğmesi görünüyor', Boolean(cardReady) && Boolean(await page.evaluate(`Boolean(document.querySelector('button.image-open'))`)));

  const attrs = await page.evaluate(`(() => { const a = document.querySelector('a.file-card'); return a ? JSON.stringify({ target: a.getAttribute('target'), rel: a.getAttribute('rel'), download: a.hasAttribute('download'), href: a.getAttribute('href') }) : ''; })()`);
  const cardAttrs = attrs ? JSON.parse(attrs) : {};
  check('dosya kartı target=_blank DEĞİL ve download niteliği var', cardAttrs.target === null && cardAttrs.download === true, attrs);

  // İndirme: CDP Browser.setDownloadBehavior ile klasöre; tıklama sonrası dosya oraya inmeli.
  const dlDir = tmp('ipchat-smoke-dl-');
  const ver = await (await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json();
  const browser = await cdpSession(ver.webSocketDebuggerUrl);
  const dlSet = await browser.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir, eventsEnabled: true });
  check('(bilgi) CDP indirme klasörü ayarlandı', !dlSet.result?.error && !dlSet.error, JSON.stringify(dlSet).slice(0, 100));
  await page.evaluate(`document.querySelector('a.file-card').click()`);
  const landed = await until(async () => fs.readdirSync(dlDir).filter((f) => !f.endsWith('.crdownload'))[0] ?? null, 15000);
  check('dosya kartına tıklayınca dosya UYGULAMA İÇİNDE indi (403/sertifika hatası yok)', Boolean(landed) && fs.readFileSync(path.join(dlDir, landed), 'utf8') === TXT, `inen dosya: ${landed}`);
  // Dürüst not: başsız Chromium ASCII olmayan adı genellikle farklı kaydeder; Windows'taki Türkçe ad ayrıca denenmedi.
  console.log(`BİLGİ  inen dosyanın adı bu ortamda: ${landed} (Windows'ta "Öğrenci Listesi.txt" olup olmadığı BURADA doğrulanamaz)`);

  // Resim görüntüleyici İndir yolu: büyüt → İndir.
  await page.evaluate(`document.querySelector('button.image-open').click()`);
  const viewerOk = await waitPage(`Boolean(document.querySelector('a.viewer-download'))`);
  const vAttrs = await page.evaluate(`(() => { const a = document.querySelector('a.viewer-download'); return a ? JSON.stringify({ target: a.getAttribute('target'), download: a.hasAttribute('download') }) : ''; })()`);
  check('görüntüleyici İndir bağlantısı açıldı: target yok, download var', Boolean(viewerOk) && vAttrs.includes('"target":null') && vAttrs.includes('"download":true'), vAttrs);
  // Başsız Chromium her iki dosyaya da 'download' adını verdiği için ilk inen dosya kenara alınır.
  if (landed) fs.renameSync(path.join(dlDir, landed), path.join(dlDir, 'ilk-indirme'));
  const before = new Set(fs.readdirSync(dlDir));
  await page.evaluate(`document.querySelector('a.viewer-download').click()`);
  const landed2 = await until(async () => fs.readdirSync(dlDir).filter((f) => !before.has(f) && !f.endsWith('.crdownload'))[0] ?? null, 15000);
  check('görüntüleyici İndir: resim uygulama içinde indi ve baytlar aynı', Boolean(landed2) && fs.readFileSync(path.join(dlDir, landed2)).equals(PNG), `inen dosya: ${landed2}; klasör: ${fs.readdirSync(dlDir).join(', ')}`);
  browser.close();

  // --- Sertifika çalışırken yenilenirse (Ö1): sunucu yeniden başlar, tls.crt silinir; uygulama yeniden başlamadan kurtarılmalı ---
  const fpBefore = crypto.createHash('sha256').update(new crypto.X509Certificate(fs.readFileSync(path.join(dataDir, 'tls.crt'))).raw).digest('hex');
  server.kill('SIGKILL');
  await sleep(1000);
  fs.rmSync(path.join(dataDir, 'tls.crt'));
  server = startServer();
  const up2 = await until(
    () =>
      new Promise((resolve) => {
        https.get({ host: '127.0.0.1', port, path: '/api/health', rejectUnauthorized: false }, (res) => (res.resume(), resolve(res.statusCode === 200))).on('error', () => resolve(false));
      }),
    20000
  );
  const fpAfter = crypto.createHash('sha256').update(new crypto.X509Certificate(fs.readFileSync(path.join(dataDir, 'tls.crt'))).raw).digest('hex');
  check('sunucu yeni sertifikayla yeniden başladı (aynı kimlik, farklı sertifika)', Boolean(up2) && fpAfter !== fpBefore, `${fpBefore.slice(0, 8)} -> ${fpAfter.slice(0, 8)}`);
  const first = await page.evaluate(`fetch('https://127.0.0.1:${port}/api/health').then(r => r.status, e => 'HATA:' + e.message)`);
  check('sayfa yeni sertifikalı sunucuya UYGULAMA YENİDEN BAŞLAMADAN fetch yapabiliyor (kimlik yeniden doğrulandı)', first === 200, String(first));
  await sleep(2000);
  const again = await page.evaluate(`fetch('https://127.0.0.1:${port}/api/health').then(r => r.status, e => 'HATA:' + e.message)`);
  check('2 sn sonra yine 200 (kalıcı kurtarma, önbellekli ret yok)', again === 200, String(again));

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
