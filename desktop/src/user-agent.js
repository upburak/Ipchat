// Masaüstü uygulamasının User-Agent belirteci (tasarım 2026-12-03 §2.4): sunucunun yumuşak tarayıcı engeli
// (server/src/browser-guard.js) bu ifadeyi arar. Bir güvenlik sınırı değildir.
export const UA_TOKEN = 'IpchatDesktop';

// Taban UA'ya " IpchatDesktop/<sürüm>" ekler; zaten varsa eskisi çıkarılıp yenisi eklenir (çoğalmaz).
export function desktopUserAgent(baseUa, version) {
  const base = typeof baseUa === 'string' ? baseUa.replace(/\s*IpchatDesktop\/\S*/g, '').trim() : '';
  const ver = typeof version === 'string' && /^[0-9A-Za-z.+-]{1,32}$/.test(version) ? version : '0';
  return `${base ? base + ' ' : ''}${UA_TOKEN}/${ver}`;
}
