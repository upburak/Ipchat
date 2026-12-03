import { discoverServers } from './discovery-client.js';
import { loadConfig } from './config.js';
import { verifyServer } from './verify-server.js';
import { getPinned } from './identity-store.js';
import { shortFingerprint } from './identity.js';

function hostnameOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return String(url);
  }
}

// Eski yapılandırmalardaki http:// adresi artık https:// olarak doğrulanır (sunucu yalnızca HTTPS konuşur).
function upgradeToHttps(url) {
  return typeof url === 'string' ? url.replace(/^http:\/\//i, 'https://') : url;
}

// ok sonucuna doğrulanan sertifika parmak izini ekler (main.js bunu setCertificateVerifyProc için saklar).
const withTls = (result, r) => (r?.tlsFingerprint ? { ...result, tlsFingerprint: r.tlsFingerprint } : result);

// Doğrulama hata fırlatırsa o aday ulaşılamaz sayılır; resolveServer hiçbir zaman fırlatmaz.
async function safeVerify(verify, url, pinned) {
  try {
    const result = await verify(url, pinned);
    return result && typeof result === 'object' ? result : { state: 'unreachable' };
  } catch {
    return { state: 'unreachable' };
  }
}

async function safeDiscover(discover) {
  try {
    const list = await discover();
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// Sunucuyu seçer. Ayar dosyasına HİÇBİR ŞEY yazmaz (adresi ve kimliği main.js kaydeder).
// Sıra: kayıtlı adres -> (en çok bir kez) keşif -> sabitlenmiş kimliği taşıyan sunucu -> uyarı/seçim.
// autoPickSingle (varsayılan true): false ise sabitleme yokken tek aday da liste olarak sunulur
// (tepsiden "Başka bir sunucuya bağlan…": kullanıcı az önce ayrıldığı sunucuya geri atılmasın).
export async function resolveServer({ configDir, discover = discoverServers, verify = verifyServer, autoPickSingle = true }) {
  const config = loadConfig(configDir);
  const remembered = upgradeToHttps(config.lastServer);
  const pinned = getPinned(config);

  // 1) Kayıtlı adres.
  let rememberedBlocked; // şifresiz eski sunucu ya da kanal uyuşmazlığı: bağlanılmaz, ama kullanıcıya söylenir
  let rememberedChanged; // adres başka bir sunucuya geçmiş olabilir: keşfe devam, uyarıyı sona sakla
  if (remembered) {
    const r = await safeVerify(verify, remembered, pinned);
    if (r.state === 'known' || r.state === 'new') return withTls({ status: 'ok', url: remembered, identity: r.identity }, r);
    if (r.state === 'changed') rememberedChanged = r;
    if (r.state === 'insecure' || r.state === 'channel') rememberedBlocked = r;
    // unreachable | invalid: bu adrese bağlanılmaz, keşfe devam.
  }

  // 2) Keşif (en çok bir kez); kayıtlı adres zaten denendi, tekrar doğrulanmaz.
  const discovered = await safeDiscover(discover);
  const candidates = discovered.filter((s) => s && s.url !== remembered);
  const results = await Promise.all(candidates.map((s) => safeVerify(verify, s.url, pinned)));

  // 3) Sabitlenmiş kimliği taşıyan sunucu varsa adres değişmiş demektir: uyarısız bağlan.
  const knownIdx = results.findIndex((r) => r.state === 'known');
  if (knownIdx !== -1) return withTls({ status: 'ok', url: candidates[knownIdx].url, identity: results[knownIdx].identity }, results[knownIdx]);

  const nameOf = (url) => discovered.find((s) => s && s.url === url)?.name || hostnameOf(url);

  // Bağlanılamayan ama kullanıcıya söylenmesi gereken sunucu: araya girme olasılığı (channel) şifresizden (insecure) önce.
  const blockedScreen = () => {
    const entries = [];
    if (rememberedBlocked) entries.push({ url: remembered, kind: rememberedBlocked.state });
    candidates.forEach((s, i) => {
      if (results[i].state === 'insecure' || results[i].state === 'channel') entries.push({ url: s.url, kind: results[i].state });
    });
    const pick = entries.find((e) => e.kind === 'channel') ?? entries[0];
    return pick ? { status: 'blocked', kind: pick.kind, url: pick.url, name: nameOf(pick.url) } : null;
  };

  if (pinned) {
    // 4) Sabitlenmiş kimlik yok edilemedi: kimliği tanınmayanlar (kayıtlı adres dahil).
    const unfamiliar = [];
    if (rememberedChanged) unfamiliar.push({ url: remembered, name: nameOf(remembered), result: rememberedChanged });
    candidates.forEach((s, i) => {
      if (results[i].state === 'changed') unfamiliar.push({ url: s.url, name: s.name || hostnameOf(s.url), result: results[i] });
    });
    if (unfamiliar.length === 1) {
      const { url, name, result } = unfamiliar[0];
      return {
        status: 'changed',
        url,
        name,
        fingerprint: result.identity ? shortFingerprint(result.identity.fingerprint) : '',
      };
    }
    if (unfamiliar.length > 1) {
      return { status: 'choose', servers: unfamiliar.map(({ url, name }) => ({ url, name, unfamiliar: true })) };
    }
    return blockedScreen() ?? { status: 'manual' };
  }

  // 5) Sabitleme yok: yeni/desteklenmeyen adaylar.
  //    Tam bir aday varsa (ve autoPickSingle) liste gösterilmez: ona bağlanılır (kimliği varsa main.js sabitler: ilk gördüğüne güven).
  //    İki ya da daha çok aday varsa kullanıcıya sorulur.
  const idxs = candidates.map((_, i) => i).filter((i) => results[i].state === 'new');
  if (idxs.length === 1 && autoPickSingle !== false) {
    const i = idxs[0];
    const url = candidates[i].url;
    // name + autoPicked: arayüz "sunucu bulundu" bilgi ekranını yalnızca bu durumda gösterir.
    return withTls({ status: 'ok', url, identity: results[i].identity, name: nameOf(url), autoPicked: true }, results[i]);
  }
  if (idxs.length >= 1) return { status: 'choose', servers: idxs.map((i) => candidates[i]) };

  // 6) Hiçbiri (bağlanılamayan şifresiz/uyuşmayan sunucu varsa kullanıcıya söylenir).
  return blockedScreen() ?? { status: 'manual' };
}
