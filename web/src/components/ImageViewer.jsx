import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cycleFocus } from '../lib/viewer.js';

// Uygulama ici resim goruntuleyici (tasarim §7.8). Esc, Kapat ya da resmin disina tiklamak
// kapatir; acilinca odak Kapat'a gelir, Tab katmanin icinde kalir, kapaninca odak acan dugmeye doner.
// Sistem tarayicisi acilmaz: Indir baglantisi ayni sayfada indirir (download + Content-Disposition).
export default function ImageViewer({ src, name, href, onClose, returnFocusTo }) {
  const closeRef = useRef(null);
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    // Mac'te dugmeye tiklamak odak vermez: acan dugme acikca verilir.
    const opener = returnFocusTo || document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const items = [...dialogRef.current.querySelectorAll('a[href], button:not([disabled])')];
      const next = cycleFocus(items.indexOf(document.activeElement), items.length, e.shiftKey);
      if (next < 0) return;
      e.preventDefault();
      items[next].focus();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus();
    };
  }, []);

  // Resmin ya da alt cubugun disina (katman/sahne zemini) tiklamak kapatir.
  function onBackdrop(e) {
    if (e.target === e.currentTarget || e.target.classList?.contains('viewer-stage')) onCloseRef.current();
  }

  return createPortal(
    <div
      ref={dialogRef}
      className="viewer-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={name || 'Resim'}
      onClick={onBackdrop}
    >
      <div className="viewer-stage">
        <img className="viewer-image" src={src} alt={name || ''} />
      </div>
      <div className="viewer-bar">
        <span className="viewer-name" title={name || ''}>
          {name}
        </span>
        <a className="viewer-btn viewer-download" href={href} download={name || true}>
          İndir
        </a>
        <button type="button" ref={closeRef} className="viewer-btn viewer-close" onClick={() => onCloseRef.current()}>
          Kapat
        </button>
      </div>
    </div>,
    document.body,
  );
}
