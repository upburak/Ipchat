// Hesaplar (yonetici paneli) satirinda hangi islem dugmeleri cikar. Saf; hic atmaz.
// Sunucu kurallariyla (server/src/admin.js applyAction) celismez, yalnizca sunucunun zaten reddedecegi ya da
// kullaniciyi kendi yetkisinden eden kafa karistirici secenekleri GIZLER:
//  - Kendi hesabini kapatma: sunucu reddeder ("Kendi hesabını kapatamazsın") -> dugme yok.
//  - Kendi yoneticiligini alma: sunucu izin verir ama yonetici kendini panelden atar; baska bir yonetici yapmali
//    -> dugme yok, aciklama notu var.
//  - Son etkin yoneticiyi kapatma / yoneticiligini alma: sunucu reddeder -> dugme yok, not var.
// Onayla/Reddet (bekleyen), Ac (kapali) ve Yonetici yap degismez.

export function activeAdminCount(users) {
  if (!Array.isArray(users)) return 0;
  return users.filter((u) => u && u.isAdmin === true && u.status === 'active').length;
}

export function adminActionsFor(user, { myId = null, adminCount = 0 } = {}) {
  if (!user || typeof user !== 'object') return [];
  if (user.status === 'pending') return [['approve', 'Onayla'], ['reject', 'Reddet']];
  if (user.status === 'disabled') return [['enable', 'Aç']];
  if (user.status !== 'active') return [];
  const self = myId !== null && user.id === myId;
  const lastAdmin = user.isAdmin === true && adminCount <= 1;
  const out = [];
  if (!self && !lastAdmin) out.push(['disable', 'Kapat']);
  if (user.isAdmin === true) {
    if (!self && !lastAdmin) out.push(['demote', 'Yöneticiliği al']);
  } else {
    out.push(['promote', 'Yönetici yap']);
  }
  return out;
}

// Satirin altinda gosterilecek kisa aciklama (neden bazi dugmeler yok); yoksa ''.
export function adminNoteFor(user, { myId = null, adminCount = 0 } = {}) {
  if (!user || typeof user !== 'object' || user.status !== 'active') return '';
  const self = myId !== null && user.id === myId;
  const lastAdmin = user.isAdmin === true && adminCount <= 1;
  if (self && lastAdmin) return 'Bu senin hesabın ve tek yönetici: kapatılamaz, yöneticiliği alınamaz.';
  if (self) return 'Bu senin hesabın: kendini kapatamaz ya da yöneticiliğini buradan bırakamazsın (başka bir yönetici yapabilir).';
  if (lastAdmin) return 'Tek yönetici: önce başka birini yönetici yap.';
  return '';
}
