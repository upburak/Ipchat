// Arka planda suren dosya yuklemesinin hangi oturuma ait oldugunu denetleyen saf
// yardimcilar. Okul bilgisayarinda biri cikip baskasi girerse eski yukleme yeni
// hesaptan gonderilmemeli, mesgul isareti ve bekleyen hata yeni kisiye gecmemeli.

export function identityOf(state) {
  const token = state && typeof state.token === 'string' ? state.token : '';
  const user = state && typeof state.currentUser === 'object' && state.currentUser ? state.currentUser : null;
  const userId = user && (typeof user.id === 'number' || typeof user.id === 'string') ? user.id : null;
  return { token, userId };
}

function same(a, b) {
  return Boolean(a && b && typeof a.token === 'string' && a.token && a.token === b.token && a.userId === b.userId);
}

// Yukleme bitince mesaj ancak yuklemeyi baslatan oturum hala aciksa gonderilir.
export function shouldSendAfterUpload(start, now) {
  return same(start, now);
}

// inFlight: { id, token, userId } | null
export function isUploadBusy(inFlight, identity) {
  return same(inFlight, identity);
}

// pending: { type, text, token, userId } | null
export function noticeFor(pending, identity) {
  return same(pending, identity) ? pending : null;
}
