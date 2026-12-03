// Bağlanma kararı (saf mantık): verifyServer sonucuna göre ne yapılacağını söyler.
// Arayüz/ana süreç bu kararları olduğu gibi uygular; kendi başına karar vermez.
import { shortFingerprint, IDENTITY_EXIT_CODE, TLS_EXIT_CODE } from './identity.js';

const MSG_INVALID = 'Bu sunucunun kimliği doğrulanamadı';
const MSG_UNREACHABLE = 'Bu adreste Ipchat sunucusu bulunamadı';
const MSG_CHANGED = 'Sunucu kimliği az önce değişti. Yeniden dene.';
// Şifresiz (düz HTTP) eski sunucu: bağlanılmaz (tasarım 2026-12-03 §2.3).
export const MSG_INSECURE = 'Bu sunucu şifresiz (eski sürüm). Sunucu bilgisayarını da güncelle.';
// İmzalı TLS parmak izi bağlantının sunduğu sertifikayla uyuşmuyor: araya giren olabilir; bağlanılmaz (§2.2).
export const MSG_CHANNEL = 'Bu sunucunun şifreleme anahtarı kimliğiyle uyuşmuyor; araya biri girmiş olabilir. Bağlanma.';

const HEX64_RE = /^[0-9a-f]{64}$/;
const error = (message) => ({ action: 'error', message });
const hasIdentity = (r) =>
  typeof r?.identity?.publicKey === 'string' && typeof r?.identity?.fingerprint === 'string';
const hasTls = (r) => typeof r?.tlsFingerprint === 'string' && HEX64_RE.test(r.tlsFingerprint);
// Bağlanmaya yeter: doğrulanmış kimlik VE bağlantının doğrulanmış sertifika parmak izi.
const usable = (r) => hasIdentity(r) && hasTls(r);

// Adrese bağlanırken: açılsın mı, kullanıcıya sorulsun mu, hata mı.
export function connectAction(result) {
  switch (result?.state) {
    case 'known':
    case 'new':
      // Kimliksiz ya da sertifika parmak izsiz "known/new" olmamalı; olursa güvenli yön: bağlanma.
      return usable(result)
        ? { action: 'open', identity: result.identity, tlsFingerprint: result.tlsFingerprint }
        : error(MSG_INVALID);
    case 'changed':
      return usable(result)
        ? { action: 'confirm', info: { fingerprint: shortFingerprint(result.identity.fingerprint) } }
        : error(MSG_INVALID);
    case 'insecure':
      return error(MSG_INSECURE);
    case 'channel':
      return error(MSG_CHANNEL);
    case 'unreachable':
      return error(MSG_UNREACHABLE);
    case 'invalid':
    default:
      return error(MSG_INVALID);
  }
}

// Kullanıcı onayladıktan sonra yeniden doğrulanan sonuç için: yalnızca kullanıcının
// GÖRDÜĞÜ kimlikle (shown, kısa parmak izi) hâlâ aynıysa bağlan.
export function confirmAction(result, shown) {
  if (typeof shown !== 'string' || shown === '') return error(MSG_CHANGED);
  if (
    (result?.state === 'changed' || result?.state === 'known' || result?.state === 'new') &&
    usable(result) &&
    shortFingerprint(result.identity.fingerprint) === shown
  ) {
    return { action: 'open', identity: result.identity, tlsFingerprint: result.tlsFingerprint };
  }
  return error(MSG_CHANGED);
}

// Kendi sunucumuza bağlanırken: sabitlenmiş kimlikle tam eşleşme (known) VE bağlantının sunduğu sertifika
// parmak izinin server-data/tls.crt dosyasındakiyle aynı olması (localTlsFingerprint) şart.
export function ownServerAction(result, localTlsFingerprint) {
  if (result?.state !== 'known' || !usable(result)) return { action: 'fail' };
  if (typeof localTlsFingerprint !== 'string' || result.tlsFingerprint !== localTlsFingerprint) return { action: 'fail' };
  return { action: 'open', identity: result.identity, tlsFingerprint: result.tlsFingerprint };
}

// Arka planda başlayan bir bağlanma denemesinin sonucu hâlâ uygulanabilir mi?
// Deneme başlarken alınan nesil (startedGeneration) kullanıcı bağlantıyı değiştirince artar;
// değiştiyse, pencere kapandıysa ya da (needsConnectPage) artık bağlantı sayfasında değilsek
// sonuç atılır: kullanıcının kararı arka plan sonucuyla geri alınmasın.
export function isResultCurrent(state) {
  const { startedGeneration, currentGeneration, alive, needsConnectPage = false, onConnectPage = false } = state ?? {};
  if (!Number.isInteger(startedGeneration) || startedGeneration !== currentGeneration) return false;
  if (alive !== true) return false;
  return !needsConnectPage || onConnectPage === true;
}

// Süren bir bağlanma (connectToServer/retryInBackground) bitince, o sürerken gelen ve
// "connecting" yüzünden ertelenen yeniden bağlanma isteği şimdi çalıştırılsın mı?
// Yalnızca gerçekten bekleyen istek varsa, pencere açıksa ve uygulama kapanmıyorsa.
export function shouldReconnect(state) {
  const { pending, alive, quitting } = state ?? {};
  return pending === true && alive === true && quitting === false;
}

// Kendi sunucumuz kimlik dosyası okunamadığı için mi başlamadı? (startServerProcess hatasındaki çıkış kodu)
export function isIdentityFailure(err) {
  return err?.exitCode === IDENTITY_EXIT_CODE;
}

// Bağlantı sayfasındaki kısa satır; ayrıntı ayrı pencerede (identityFailureNotice) gösterilir.
export const IDENTITY_FAILURE_LINE = 'Sunucu kimlik dosyası okunamadı; ayrıntı için açılan pencereye bak';

export const TLS_FAILURE_LINE =
  'Sunucunun sertifika dosyaları hazırlanamadı (disk dolu ya da veri klasörüne yazılamıyor olabilir)';

// "Bu bilgisayar sunucu olsun" başarısız olunca sayfada gösterilecek satır. Port mesajı yalnızca
// kimlik hatası OLMAYAN durumlar içindir.
export function hostFailureMessage(err, port) {
  if (isIdentityFailure(err)) return IDENTITY_FAILURE_LINE;
  if (err?.exitCode === TLS_EXIT_CODE) return TLS_FAILURE_LINE;
  return `Sunucu başlatılamadı (${port} portu başka bir programda kullanılıyor olabilir)`;
}

// Kimlik hatası penceresi gösterilsin mi? Kullanıcının tıklamasına (düğme/tepsi) her seferinde bir
// açıklama verilir; otomatik denemeler (açılış, ertelenmiş yeniden bağlanma) bir hata dönemi boyunca
// en fazla bir kez gösterir. Pencere zaten açıksa ikincisi açılmaz.
export function shouldShowIdentityNotice(state) {
  const { error, userInitiated = false, shownThisEpisode = false, open = false } = state ?? {};
  if (!isIdentityFailure(error) || open === true) return false;
  return userInitiated === true || shownThisEpisode !== true;
}
