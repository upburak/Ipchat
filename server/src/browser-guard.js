// Tarayıcıdan girişin yumuşak engeli (tasarım 2026-12-03-tls-ve-kanal-baglama §2.4).
// Masaüstü uygulaması oturum userAgent'ına "IpchatDesktop/<sürüm>" ekler; bu ifade yoksa istek 403 alır.
// BU BİR GÜVENLİK SINIRI DEĞİLDİR (User-Agent taklit edilebilir): amaç kullanıcıların yanlışlıkla
// tarayıcıdan girmesini önlemek. Gerçek koruma TLS + kanal bağlamadır.
// IPCHAT_ALLOW_BROWSER=1 (geliştirme ve testler) engeli kapatır.

export const BLOCK_MESSAGE = 'Ipchat yalnızca masaüstü uygulamasından açılır.';

// Keşif ve kimlik doğrulaması uygulama açılmadan, kendi UA'larını taşımadan yapılır; yalnızca tam yol muaftır.
const EXEMPT_PATHS = new Set(['/api/health', '/api/identity']);
// Başında ya da boşlukla ayrılmış, tam büyük/küçük harfli ve sürüm numaralı belirteç.
const DESKTOP_UA = /(?:^|\s)IpchatDesktop\/\d/;

export function isDesktopUserAgent(ua) {
  return typeof ua === 'string' && DESKTOP_UA.test(ua);
}

const PAGE = `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ipchat</title>
<style>body{font-family:system-ui,sans-serif;background:#0a1018;color:#e6edf3;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:16px}
p{max-width:28rem;font-size:1.1rem;line-height:1.5;text-align:center}</style></head>
<body><p>${BLOCK_MESSAGE}</p></body></html>`;

export function browserGuard({ allowBrowser = false } = {}) {
  return (req, res, next) => {
    if (allowBrowser) return next();
    if (EXEMPT_PATHS.has(req.path)) return next();
    if (isDesktopUserAgent(req.headers['user-agent'])) return next();
    res.set('Cache-Control', 'no-store');
    if (String(req.headers.accept ?? '').includes('text/html')) {
      return res.status(403).type('html').send(PAGE);
    }
    return res.status(403).json({ error: BLOCK_MESSAGE });
  };
}

// Socket.IO / engine.io el sıkışması (polling ve websocket yükseltmesi) için `allowRequest`.
export function engineAllowRequest({ allowBrowser = false } = {}) {
  return (req, callback) => {
    if (allowBrowser || isDesktopUserAgent(req.headers['user-agent'])) return callback(null, true);
    callback(BLOCK_MESSAGE, false);
  };
}
