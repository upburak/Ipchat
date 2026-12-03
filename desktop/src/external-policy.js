// Pencere açma / gezinme isteklerinin ne olacağı (saf mantık). Sunucunun kendi adresleri (özellikle
// /uploads/ dosya indirmeleri) ASLA sistem tarayıcısına gönderilmez: tarayıcı IpchatDesktop UA'sını
// taşımadığından sunucu 403 verir ve kendinden imzalı sertifikayı tanımaz. Bunlar uygulamanın
// kendi oturumunda indirilir.
//   'download': uygulama içinde indir (webContents.downloadURL)
//   'external': sistem tarayıcısında aç (shell.openExternal)
//   'deny'    : hiçbir şey yapma
export function classifyOpen(url, serverUrl) {
  let u;
  try {
    if (typeof url !== 'string') return 'deny';
    u = new URL(url);
  } catch {
    return 'deny';
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return 'deny';
  let sameOrigin = false;
  try {
    sameOrigin = typeof serverUrl === 'string' && serverUrl !== '' && new URL(serverUrl).origin === u.origin;
  } catch {
    sameOrigin = false;
  }
  if (sameOrigin) return /^\/uploads\//.test(u.pathname) ? 'download' : 'deny';
  // Sunucu adresi bilinmiyor ya da farklı: /uploads/ yolu yine de dışarı çıkmaz (yol büyük/küçük harf duyarsız).
  if (/^\/uploads\//i.test(u.pathname)) return 'deny';
  return 'external';
}
