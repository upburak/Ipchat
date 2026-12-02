import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

// Yukleme kartinda dosya adinin yanindaki unlem isareti (tasarim §7.7).
// Uzerine gelince (fare), odaklaninca ya da dokununca baloncuk acilir; Escape kapatir.
// Baloncuk kartin ustunde acilir; mesaj listesinin ustunde yer yoksa altinda.
export default function QueueHint({ text }) {
  const [open, setOpen] = useState(false);
  const [below, setBelow] = useState(false);
  const id = useId();
  const btnRef = useRef(null);
  const tipRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !btnRef.current || !tipRef.current) return;
    const card = btnRef.current.closest('.upload-card');
    const list = btnRef.current.closest('.message-list');
    if (!card || !list) return;
    const room = card.getBoundingClientRect().top - list.getBoundingClientRect().top;
    setBelow(room < tipRef.current.offsetHeight + 8);
  }, [open]);

  return (
    <>
      <button
        type="button"
        ref={btnRef}
        className="queue-hint-btn"
        aria-label="Sırayla gönderim bilgisi"
        aria-describedby={id}
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') setOpen(true);
        }}
        onPointerLeave={(e) => {
          // Yalnizca fare: dokunmada parmak kalkinca da "leave" gelir. Odaktayken (tiklandi/dokunuldu)
          // baloncuk acik kalir; baska yere dokununca (blur) ya da Escape ile kapanir.
          if (e.pointerType === 'mouse' && document.activeElement !== btnRef.current) setOpen(false);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
      >
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
          <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M8 4v5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          <circle cx="8" cy="11.75" r="1" fill="currentColor" />
        </svg>
      </button>
      <span
        role="tooltip"
        id={id}
        ref={tipRef}
        className={`queue-hint-tip${below ? ' below' : ''}`}
        hidden={!open}
      >
        {text}
      </span>
    </>
  );
}
