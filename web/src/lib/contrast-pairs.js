// Tema belirteclerinin yazi/zemin cifti kurallari: [on, zemin, en az oran]. TEK KAYNAK: hem
// web/test/theme-contrast.test.js (CSS temalari) bunu kullanir.
// 'a@b' = a rengi b'nin ustune bindirilmis.
export const CONTRAST_PAIRS = [
  ...['bg', 'surface', 'surface-raised'].flatMap((bg) => [['text', bg, 4.5], ['muted', bg, 4.5]]),
  ['accent', 'bg', 4.5], ['accent', 'surface', 4.5],
  ['on-accent', 'accent', 4.5], ['on-accent', 'accent-hover', 4.5],
  ['own-text', 'own-bubble', 4.5], ['own-time', 'own-bubble', 4.5],
  ['danger', 'surface', 4.5], ['danger', 'bg', 4.5], ['danger', 'danger-bg', 4.5], ['danger', 'danger-bg-hover', 4.5],
  ['online', 'surface', 4.5],
  // Durum noktasi (kisi listesi): dolu cevrimici nokta ve cevrimdisi halka satirin her zemininde (normal, uzerine gelince, secili)
  ['online', 'hover', 3], ['online', 'accent-soft', 3],
  // Okunmamis noktasi (kisi satiri): her zeminde 3:1
  ['unread', 'surface', 3], ['unread', 'hover', 3], ['unread', 'accent-soft', 3],
  ['offline-ring', 'surface', 3], ['offline-ring', 'hover', 3], ['offline-ring', 'accent-soft', 3],
  ['badge-fg', 'badge-bg', 4.5],
  ['chip-ok-fg', 'chip-ok-bg', 4.5], ['chip-wait-fg', 'chip-wait-bg', 4.5], ['chip-off-fg', 'chip-off-bg', 4.5],
  ['text', 'accent-soft', 4.5], ['muted', 'accent-soft', 4.5],
  ['accent', 'accent-soft', 4.5], ['text', 'input-bg', 4.5], ['placeholder', 'input-bg', 4.5], ['muted', 'input-bg', 4.5],
  ['text', 'hover', 4.5], ['muted', 'hover', 4.5],
  ['danger', 'surface-raised', 4.5], ['accent', 'surface-raised', 4.5],
  // Metin alani kenari: tek ipucu, yazi olmayan bilesen kenari icin 3:1
  ['input-border', 'surface', 3], ['input-border', 'surface-raised', 3], ['input-border', 'bg', 3],
  // Dosya kartlari: ikon (icindeki uzanti yazisi) ve program uyarisi her iki balonda,
  // yukleme cubugu dolgusu kendi izinde (bg) ve balonda
  ['accent', 'own-bubble', 4.5], ['chip-wait-fg', 'surface', 4.5], ['chip-wait-fg', 'own-bubble', 4.5],
  ['accent', 'bg', 3],
  // Sira unlem isareti (cizgi ikonu) kendi balonda, uzerine gelince de; baloncuk yazisi ve kenari
  ['accent-hover', 'own-bubble', 3], ['text', 'surface-raised', 4.5], ['input-border', 'surface-raised', 3],
  // Resim goruntuleyici alt cubugu: ad (surface), Indir/Kapat (surface-raised, uzerine gelince hover),
  // dugme kenari cubuk zemininde
  ['text', 'surface', 4.5], ['accent', 'surface-raised', 4.5], ['accent', 'hover', 4.5], ['text', 'hover', 4.5],
  ['input-border', 'surface', 3],
  // Ilet dugmesi (tasarim §7.10): mesaj listesi zemininde (bg) vurgu yazisi/ikonu ve kenar,
  // uzerine gelince hover; iletme penceresi satirlari liste (surface) ve hover zemininde
  ['accent', 'bg', 4.5], ['accent', 'hover', 4.5], ['input-border', 'bg', 3],
  ['text', 'surface', 4.5], ['muted', 'surface', 4.5], ['text', 'hover', 4.5], ['muted', 'surface-raised', 4.5],
  // Emoji secici: dugme (yazma alaninda, surface) ikonu ve kenari, uzerine gelince ve acikken;
  // panel (surface-raised) yazilari, kenari (panelin altindaki bg/surface ve icindeki arama kutusu),
  // arama yer tutucusu, secili sekme (accent-soft) alt cizgisi, odak halkasi, uzerine gelinen hucre
  ['muted', 'surface', 4.5], ['input-border', 'surface', 3], ['text', 'hover', 4.5], ['accent', 'accent-soft', 4.5],
  ['text', 'surface-raised', 4.5], ['muted', 'surface-raised', 4.5], ['input-border', 'surface-raised', 3],
  ['input-border', 'bg', 3], ['placeholder', 'input-bg', 4.5], ['accent', 'surface-raised', 4.5], ['accent', 'hover', 3],
  // Alinti blogu (tasarim §6): yazi, hem gelen balonda (surface) hem kendi balonumda (own-bubble) 4.5:1;
  // sol cizgi 3:1. 'a@b' = a rengi b'nin ustune bindirilmis
  ['quote-text', 'quote-bg@surface', 4.5], ['quote-text', 'quote-bg@own-bubble', 4.5],
  ['quote-bar', 'quote-bg@surface', 3], ['quote-bar', 'quote-bg@own-bubble', 3],
  // Kullanici durumu simgeleri (tasarim 2026-12-09): kisi satirinin her zemininde ve acilir panelde 3:1
  ...['okulda', 'derste', 'toplantida', 'disarida', 'mesgul'].flatMap((n) =>
    ['surface', 'hover', 'accent-soft', 'surface-raised'].map((bg) => [`status-${n}`, bg, 3])),
  // Cam temalari: sayfa zemini degrade; kenar cubugu/baslik/yazi alani yarisaydam yuzeyde (surface),
  // pencere ve paneller surface-raised'da. Soluk yazi ve vurgu ciftleri yukarida zaten var;
  // buradakiler yalnizca cam yuzeyin kendi balon/zemin ciftleri.
  ['own-text', 'own-bubble', 4.5], ['text', 'bg', 4.5],
];
