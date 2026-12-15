import os from 'node:os';

// İstek bu bilgisayarın kendisinden mi geldi? Döngü-geri adresleri ya da bu bilgisayarın ağ kartı adresleri.
// (Sunucu önünde ters vekil yoktur; req.ip doğrudan bağlanan taraftır.)
export function isLocalAddress(ip, interfaces = os.networkInterfaces()) {
  if (typeof ip !== 'string' || !ip) return false;
  const addr = ip.replace(/^::ffff:/i, '');
  if (addr === '::1' || addr === '127.0.0.1') return true;
  return Object.values(interfaces).some((list) => (list ?? []).some((n) => n.address === addr));
}
