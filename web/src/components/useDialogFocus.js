import { useEffect, useRef } from 'react';
import { cycleFocus } from '../lib/viewer.js';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled])';

// Kalici (modal) pencerelerin ortak klavye davranisi: acilinca odak initialRef'e gelir,
// Esc kapatir, Tab pencerenin icinde doner, kapaninca odak acan ogeye doner.
// (Resim goruntuleyici ve iletme penceresi kullanir.)
// returnFocusTo: acan dugme; Mac'te dugmeye tiklamak odak vermedigi icin acikca verilir.
export function useDialogFocus({ dialogRef, initialRef, returnFocusTo, onClose }) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const opener = returnFocusTo || document.activeElement;
    initialRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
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

  return onCloseRef;
}
