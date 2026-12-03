// "Ozel" tema icin taban (Koyu / Acik) sabit renkleri. Sabit renk degerinin izinli yerleri:
// avatar.js PALETTE'i ve BU dosya (web/test/theme-contrast.test.js ikisini de istisna tutar).
// Degerler web/src/style.css'teki Koyu/Acik bloklariyla BIREBIR ayni kalmali (test esitligi denetler).

export const WHITE = '#ffffff';
export const BLACK = '#000000';

// Kullanicinin sectigi alti rengin varsayilani = tabanin kendi renkleri. Anahtar: ozel renk adi,
// css: style.css'teki belirtec adi.
export const COLOR_CSS = {
  bg: 'bg',
  surface: 'surface',
  text: 'text',
  accent: 'accent',
  ownBubble: 'own-bubble',
  muted: 'muted',
};

export const BASES = {
  koyu: {
    colors: { bg: '#0a1018', surface: '#101a25', text: '#e6eef5', accent: '#33c9dc', ownBubble: '#0f3a47', muted: '#93a4b5' },
    // Turetmede tabandan alinan durum/sabit belirtecler (css adlariyla)
    fixed: {
      danger: '#f87171',
      online: '#34d399',
      unread: '#f87171',
      'badge-bg': '#f87171',
      'badge-fg': '#2a0b0b',
      'chip-ok-fg': '#6ee7b7',
      'chip-wait-fg': '#fbbf24',
      'chip-off-fg': '#9db0c3',
      'avatar-fg': '#e6eef5',
      'on-accent': '#06222a',
    },
  },
  acik: {
    colors: { bg: '#e8edf2', surface: '#f3f6f9', text: '#15212d', accent: '#0a6c78', ownBubble: '#d9eef2', muted: '#4c5d6d' },
    fixed: {
      danger: '#b3261e',
      online: '#127555',
      unread: '#d0342c',
      'badge-bg': '#c0322a',
      'badge-fg': '#fff8f7',
      'chip-ok-fg': '#0c5e43',
      'chip-wait-fg': '#7a4d00',
      'chip-off-fg': '#475766',
      'avatar-fg': '#e6eef5',
      'on-accent': '#f5fbfc',
    },
  },
};
