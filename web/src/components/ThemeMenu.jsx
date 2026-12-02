import { useEffect, useId, useRef, useState } from 'react';
import { THEME_CHOICES, THEME_LABELS, chooseTheme, getThemeChoice, subscribeTheme } from '../lib/theme.js';

// Kenar cubugu basligindaki "Tema" menusu (tasarim 2026-12-02 §5): Koyu, Acik, Otomatik.
// Secim hemen uygulanir ve saklanir; Esc ya da disari tiklama kapatir, odak dugmeye doner.
export default function ThemeMenu() {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(getThemeChoice);
  const menuId = useId();
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const itemRefs = useRef([]);

  useEffect(() => subscribeTheme(setChoice), []);

  // Acilinca odak secili secenege
  useEffect(() => {
    if (!open) return;
    const index = Math.max(0, THEME_CHOICES.indexOf(getThemeChoice()));
    itemRefs.current[index]?.focus();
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

  const pick = (value) => {
    chooseTheme(value);
    close(true);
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
    <span className="theme-menu" ref={wrapRef}>
      <button
        type="button"
        ref={buttonRef}
        className="theme-menu-btn"
        aria-label="Tema"
        title="Tema"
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
        {/* Yarisi dolu daire: acik/koyu gorunum simgesi. Kenar cubugu basligi dar (280 px); yazi
            yerine simge, kullanici adina yer kalsin. Ad (Tema) aria-label ve title ile verilir. */}
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
          <circle cx="10" cy="10" r="7.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M10 2.75a7.25 7.25 0 0 1 0 14.5z" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div className="theme-menu-list" role="menu" id={menuId} aria-label="Tema" onKeyDown={onMenuKey}>
          {THEME_CHOICES.map((value, i) => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={choice === value}
              tabIndex={-1}
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              className="theme-menu-item"
              onClick={() => pick(value)}
            >
              <span className="theme-menu-check" aria-hidden="true">
                {choice === value ? '✓' : ''}
              </span>
              {THEME_LABELS[value]}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
