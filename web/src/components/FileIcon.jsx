// Sade, tek renkli dosya ikonu: renk currentColor'dan gelir (tema belirteci ust
// kuraldan). Ustte ture gore kucuk bir isaret, altta uzanti etiketi (en cok 4 harf).
// Ekran okuyucudan gizlidir: ad ve tur zaten yaninda metin olarak yazar.

const GLYPHS = {
  image: (
    <>
      <circle cx="21" cy="12.5" r="1.6" />
      <path d="M8.5 22.5l4.5-5.5 3.5 3.5 2.5-2.5 4.5 4.5z" fill="currentColor" stroke="none" />
    </>
  ),
  pdf: (
    <>
      <rect x="8.5" y="10.5" width="6" height="6" fill="currentColor" stroke="none" />
      <path d="M17 11.5h6M17 15.5h6M9 20h14" />
    </>
  ),
  word: <path d="M8.5 11l3 10 4.5-7.5 4.5 7.5 3-10" />,
  excel: (
    <>
      <rect x="8.5" y="10.5" width="15" height="11" />
      <path d="M8.5 14.2h15M8.5 17.8h15M13.5 10.5v11M18.5 10.5v11" />
    </>
  ),
  powerpoint: (
    <>
      <rect x="8.5" y="10.5" width="15" height="9.5" />
      <path d="M16 20v3M12.5 23h7M11.5 17.5v-2M15 17.5v-4M18.5 17.5v-3" />
    </>
  ),
  text: <path d="M9 11.5h14M9 15h14M9 18.5h14M9 22h9" />,
  archive: (
    <>
      <path d="M14.5 10h3M14.5 13h3M14.5 16h3" />
      <rect x="13" y="17.5" width="6" height="5" rx="1" />
    </>
  ),
  audio: (
    <>
      <path d="M14.5 20.5V11l7-1.5v9" />
      <circle cx="12.5" cy="20.5" r="2" fill="currentColor" stroke="none" />
      <circle cx="19.5" cy="18.5" r="2" fill="currentColor" stroke="none" />
    </>
  ),
  video: (
    <>
      <rect x="8.5" y="10.5" width="15" height="11" rx="1.5" />
      <path d="M14 13v5.5l4.5-2.75z" fill="currentColor" stroke="none" />
    </>
  ),
  other: (
    <>
      <circle cx="11.5" cy="16" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="16" cy="16" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="20.5" cy="16" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
};

const PAGE = 'M6 1.5h14l8.5 8.5v26.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-33a2 2 0 0 1 2-2z';
const FOLD = 'M20 1.5V10h8.5';

export default function FileIcon({ kind, label }) {
  const program = kind === 'program';
  const text = typeof label === 'string' ? label.slice(0, 4) : '';
  return (
    <svg
      className={`file-icon${program ? ' file-icon-program' : ''}`}
      viewBox="0 0 32 40"
      width="32"
      height="40"
      data-kind={GLYPHS[kind] || program ? kind : 'other'}
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {program ? (
        <>
          {/* Program: kivrik koseli sayfa yerine pencere cercevesi + uyari ucgeni */}
          <rect x="3" y="2.5" width="26" height="35" rx="3" strokeWidth="2" />
          <path d="M3 8.5h26" strokeWidth="2" />
          <path d="M16 11.5l6.5 11h-13z" />
          <path d="M16 15v3.5" />
          <circle cx="16" cy="20.5" r="0.4" fill="currentColor" />
        </>
      ) : (
        <>
          <path d={PAGE} />
          <path d={FOLD} />
          {GLYPHS[kind] || GLYPHS.other}
        </>
      )}
      {text && (
        <text
          x="16"
          y="34"
          textAnchor="middle"
          fontSize={text.length > 3 ? 7 : 8}
          fontWeight="700"
          fill="currentColor"
          stroke="none"
          fontFamily="system-ui, sans-serif"
        >
          {text}
        </text>
      )}
    </svg>
  );
}
