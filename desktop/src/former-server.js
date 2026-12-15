// "Bu bilgisayar daha önce sunucuydu" algılaması. Saf mantık; main.js bu dosyadan karar alır.
// Tasarım: docs/superpowers/specs/2026-12-15-eski-sunucu-algilama-design.md.

// Sunucu ilk çalışınca identity.pub ve ipchat.db üretir; kaldırmada yalnızca server-data korunur, bu yüzden iz sayılır.
export function isFormerServerEntries(entries) {
  return Array.isArray(entries) && (entries.includes('identity.pub') || entries.includes('ipchat.db'));
}

export function shouldOfferFormerServer(config, entries) {
  if (config?.serverMode || config?.formerServerAnswered) return false;
  return isFormerServerEntries(entries);
}

// Varsayılan ve Esc İstemci: yanlışlıkla ikinci sunucu açmak, sunucu açmayı unutmaktan pahalıdır.
export function formerServerPrompt(serverDataPath) {
  return {
    type: 'question',
    title: 'Ipchat',
    message: 'Bu bilgisayar daha önce sunucuydu.',
    detail:
      `Hesaplar ve mesajlar bu bilgisayarda duruyor (${serverDataPath}). Sunucu olarak açarsan hepsi geri gelir. ` +
      'Ağda başka bir sunucu varsa İstemci olarak devam et: iki sunucu olursa kullanıcılar birbirini göremez.',
    buttons: ['Sunucu olarak aç', 'İstemci olarak devam et'],
    defaultId: 1,
    cancelId: 1,
  };
}

export const answeredConfig = (config) => ({ ...config, formerServerAnswered: true });
