import { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocus } from './useDialogFocus.js';
import { HELP_SECTIONS } from '../lib/help.js';

// Yardım penceresi: Esc, Kapat ve dışarı tıklama kapatır; odak açan düğmeye döner.
export default function HelpDialog({ returnFocusTo, onClose }) {
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const titleId = useId();
  useDialogFocus({ dialogRef, initialRef: closeRef, returnFocusTo, onClose });
  return createPortal(
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal help-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={dialogRef}>
        <h2 id={titleId}>Yardım</h2>
        <div className="help-body">
          {HELP_SECTIONS.map((s) => (
            <section key={s.title}>
              <h3>{s.title}</h3>
              <ul>
                {s.items.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <button type="button" ref={closeRef} onClick={onClose}>
          Kapat
        </button>
      </div>
    </div>,
    document.body
  );
}
