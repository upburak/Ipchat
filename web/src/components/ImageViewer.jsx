import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocus } from './useDialogFocus.js';
import { CLEANED_NOTE } from '../lib/cleanup.js';
import { downloadLinkProps } from '../lib/viewer.js';

// Uygulama ici resim goruntuleyici (tasarim §7.8). Esc, Kapat ya da resmin disina tiklamak
// kapatir; acilinca odak Kapat'a gelir, Tab katmanin icinde kalir, kapaninca odak acan dugmeye doner.
// Sistem tarayicisi acilmaz: Indir baglantisi ayni sayfada indirir (download + Content-Disposition).
export default function ImageViewer({ src, name, href, onClose, returnFocusTo, cleaned = false }) {
  const closeRef = useRef(null);
  const dialogRef = useRef(null);
  const onCloseRef = useDialogFocus({ dialogRef, initialRef: closeRef, returnFocusTo, onClose });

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
        {cleaned ? (
          <div className="viewer-cleaned" role="status">
            {CLEANED_NOTE}
          </div>
        ) : (
          <img className="viewer-image" src={src} alt={name || ''} />
        )}
      </div>
      <div className="viewer-bar">
        <span className="viewer-name" title={name || ''}>
          {name}
        </span>
        {!cleaned && (
          <a className="viewer-btn viewer-download" {...downloadLinkProps(href, name)}>
            İndir
          </a>
        )}
        <button type="button" ref={closeRef} className="viewer-btn viewer-close" onClick={() => onCloseRef.current()}>
          Kapat
        </button>
      </div>
    </div>,
    document.body,
  );
}
