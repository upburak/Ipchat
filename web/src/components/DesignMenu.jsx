import { useEffect, useId, useRef, useState } from 'react';
import { DESIGN_CHOICES, DESIGN_HINTS, DESIGN_LABELS, chooseDesign } from '../lib/design.js';
import { useDesign } from './useDesign.js';

const SHORTCUT = { turkuaz: 'Alt+Shift+1', ferah: 'Alt+Shift+2', kompakt: 'Alt+Shift+3' };

// "Arayuz" menusu: uc yerlesim (Derin Turkuaz, Ferah Kampus, Kompakt Masa) arasinda gecis.
// Tema menusuyle ayni davranis: oklar gezer, Esc/disari tiklama kapatir, odak dugmeye doner.
// Kisayol (yazi alani disinda): Alt+Shift+1/2/3.
export default function DesignMenu({ className = '' }) {
  const [open, setOpen] = useState(false);
  const design = useDesign();
  const menuId = useId();
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const itemRefs = useRef([]);

  useEffect(() => {
    if (!open) return;
    const index = Math.max(0, DESIGN_CHOICES.indexOf(design));
    itemRefs.current[index]?.focus();
    // yalnizca acilista
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  const close = (returnFocus) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  };

  const onMenuKey = (e) => {
    const items = itemRefs.current.filter(Boolean);
    const at = items.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(at + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(at - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  return (
    <span className={`theme-menu design-menu ${className}`.trim()} ref={wrapRef}>
      <button
        type="button"
        ref={buttonRef}
        className="theme-menu-btn design-menu-btn"
        aria-label={`Arayüz tasarımı: ${DESIGN_LABELS[design]}`}
        title={`Arayüz tasarımı: ${DESIGN_LABELS[design]}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        {/* Uc panelli yerlesim simgesi */}
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
          <rect x="2.75" y="3.75" width="14.5" height="12.5" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M7.5 3.75v12.5M13 3.75v12.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      {open && (
        <div className="theme-menu-list design-menu-list" role="menu" id={menuId} aria-label="Arayüz tasarımı" onKeyDown={onMenuKey}>
          <div className="theme-menu-title" aria-hidden="true">
            Arayüz
          </div>
          {DESIGN_CHOICES.map((value, k) => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={design === value}
              tabIndex={-1}
              ref={(el) => {
                itemRefs.current[k] = el;
              }}
              className="theme-menu-item design-menu-item"
              title={`${DESIGN_HINTS[value]} (${SHORTCUT[value]})`}
              onClick={() => {
                chooseDesign(value);
                close(true);
              }}
            >
              <span className="theme-menu-check" aria-hidden="true">
                {design === value ? '✓' : ''}
              </span>
              <span className="design-menu-text">
                <span>{DESIGN_LABELS[value]}</span>
                <span className="design-menu-hint">{DESIGN_HINTS[value]}</span>
              </span>
              <kbd className="design-menu-kbd" aria-hidden="true">
                {SHORTCUT[value].replace('Alt+Shift+', 'Alt⇧')}
              </kbd>
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
