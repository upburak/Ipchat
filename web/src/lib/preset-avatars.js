// Hazir kurumsal avatarlar: sabit SVG'ler (dis kaynak yok). Secilince tuvalde JPEG'e cevrilip
// normal resim yuklemesiyle gider (avatar-image.js `renderPresetAvatar`), sunucu degismez.
const SKINS = ['#f1c9a5', '#e0ac82', '#c68642', '#8d5a3b'];

// hair: kisa | uzun | topuz | kel; wear: kravat | yaka | fular; glasses: gozluk
const SPECS = [
  { name: 'Takım elbiseli, kısa saçlı', bg: '#c9d6e3', skin: 0, hairColor: '#2b2118', hair: 'kisa', suit: '#26364a', wear: 'kravat', wearColor: '#9b2c2c' },
  { name: 'Takım elbiseli, uzun saçlı', bg: '#d8cfe3', skin: 1, hairColor: '#4a2c17', hair: 'uzun', suit: '#3a3f58', wear: 'yaka', wearColor: '#f4f4f6' },
  { name: 'Gözlüklü, kravatlı', bg: '#cfe0d6', skin: 2, hairColor: '#15110d', hair: 'kisa', suit: '#2f3b3a', wear: 'kravat', wearColor: '#1f4e79', glasses: true },
  { name: 'Topuzlu, gözlüklü', bg: '#e3d6c9', skin: 0, hairColor: '#7a4a21', hair: 'topuz', suit: '#4a3f3a', wear: 'yaka', wearColor: '#f4f4f6', glasses: true },
  { name: 'Kel, kravatlı', bg: '#d6dde3', skin: 3, hairColor: '#15110d', hair: 'kel', suit: '#1f2a38', wear: 'kravat', wearColor: '#3a6b4c' },
  { name: 'Fularlı, uzun saçlı', bg: '#e3c9d2', skin: 1, hairColor: '#1b1410', hair: 'uzun', suit: '#5a2d45', wear: 'fular', wearColor: '#e8d9a8' },
  { name: 'Gri saçlı, takım elbiseli', bg: '#d3d9d1', skin: 0, hairColor: '#9a9a9a', hair: 'kisa', suit: '#38404a', wear: 'kravat', wearColor: '#5b4a7a', glasses: true },
  { name: 'Kısa saçlı, yakalı', bg: '#dcd2c2', skin: 2, hairColor: '#2a1a10', hair: 'kisa', suit: '#4b5563', wear: 'yaka', wearColor: '#f4f4f6' },
];

const HAIR_BACK = {
  uzun: (c) => `<path d="M72 120c0-46 22-70 56-70s56 24 56 70v52H72z" fill="${c}"/>`,
  topuz: (c) => `<circle cx="128" cy="44" r="20" fill="${c}"/>`,
};
const HAIR_FRONT = {
  kisa: (c) => `<path d="M88 100c-2-34 18-52 40-52s42 18 40 52c-8-18-24-26-40-26s-32 8-40 26z" fill="${c}"/>`,
  uzun: (c) => `<path d="M88 104c0-30 18-48 40-48s40 18 40 48c-10-16-24-22-40-22s-30 6-40 22z" fill="${c}"/>`,
  topuz: (c) => `<path d="M90 100c0-28 16-44 38-44s38 16 38 44c-8-14-22-20-38-20s-30 6-38 20z" fill="${c}"/>`,
  kel: () => '',
};

function wearSvg(spec) {
  const c = spec.wearColor;
  if (spec.wear === 'kravat') return `<path d="M120 178h16l6 14-14 50-14-50z" fill="${c}"/><path d="M110 172l18 14 18-14-6-8h-24z" fill="#f4f4f6"/>`;
  if (spec.wear === 'fular') return `<path d="M100 172c10 14 46 14 56 0l4 14c-12 16-52 16-64 0z" fill="${c}"/>`;
  return `<path d="M104 168l24 24 24-24 8 10-32 30-32-30z" fill="${c}"/>`;
}

export function presetAvatarSvg(index) {
  const s = SPECS[index];
  if (!s) return null;
  const skin = SKINS[s.skin];
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">',
    `<rect width="256" height="256" fill="${s.bg}"/>`,
    HAIR_BACK[s.hair]?.(s.hairColor) ?? '',
    `<path d="M40 256c0-48 36-78 88-78s88 30 88 78z" fill="${s.suit}"/>`,
    `<rect x="114" y="150" width="28" height="30" rx="8" fill="${skin}"/>`,
    wearSvg(s),
    `<ellipse cx="128" cy="112" rx="40" ry="46" fill="${skin}"/>`,
    HAIR_FRONT[s.hair](s.hairColor),
    s.glasses
      ? '<g fill="none" stroke="#222" stroke-width="4"><rect x="92" y="104" width="30" height="22" rx="8"/><rect x="134" y="104" width="30" height="22" rx="8"/><path d="M122 114h12"/></g>'
      : '<circle cx="112" cy="115" r="4" fill="#2a2a2a"/><circle cx="144" cy="115" r="4" fill="#2a2a2a"/>',
    '<path d="M114 140c8 8 20 8 28 0" fill="none" stroke="#7a3b2e" stroke-width="4" stroke-linecap="round"/>',
    '</svg>',
  ].join('');
}

export const PRESET_AVATARS = SPECS.map((s, i) => ({ index: i, name: s.name }));

export const presetAvatarDataUrl = (index) => {
  const svg = presetAvatarSvg(index);
  return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null;
};
