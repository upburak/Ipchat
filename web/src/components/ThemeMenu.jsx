import { useEffect, useId, useRef, useState } from 'react';
import { CUSTOM_ACTION_LABEL, THEME_GROUPS, THEME_LABELS, chooseTheme, getCustom, getThemeChoice, subscribeTheme } from '../lib/theme.js';
import ThemeCustomizeDialog from './ThemeCustomizeDialog.jsx';

// Duz sirali menu ogeleri: her secenek, Ozel'in altinda "Ozellestir..." eylemi
const FLAT_ITEMS = THEME_GROUPS.flatMap((group) => [
  ...group.choices.map((value) => ({ kind: 'choice', value })),
  ...(group.action === 'customize' ? [{ kind: 'customize' }] : []),
]);

// Kenar cubugu basligindaki "Tema" menusu (tasarim 2026-12-02 §5, 2026-12-03 §3): Duz (Koyu, Acik),
// Cam (dort cam tema), sonra Otomatik. Oklar tum secenekler arasinda gezer.
// Secim hemen uygulanir ve saklanir; Esc ya da disari tiklama kapatir, odak dugmeye doner.
export default function ThemeMenu() {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(getThemeChoice);
  const [customizing, setCustomizing] = useState(false);
  const menuId = useId();
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const itemRefs = useRef([]);

  useEffect(() => subscribeTheme(setChoice), []);

  // Acilinca odak secili secenege
  useEffect(() => {
    if (!open) return;
    const index = Math.max(0, FLAT_ITEMS.findIndex((it) => it.kind === 'choice' && it.value === getThemeChoice()));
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
    // Kayitli ozel tema yokken Ozel'i secmek once renkleri sectirir (yoksa Koyu'dan ayirt edilemezdi)
    if (value === 'ozel' && !getCustom()) {
      setOpen(false);
      setCustomizing(true);
      return;
    }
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
          {/* Gorunur baslik (tasarim 2026-12-03 §3); menu zaten aria-label="Tema" tasidigi icin okuyucudan gizli,
              odak sirasina girmez (oklar yalnizca secenekler arasinda gezer) */}
          <div className="theme-menu-title" aria-hidden="true">
            Tema
          </div>
          {THEME_GROUPS.map((group, g) => {
            const first = THEME_GROUPS.slice(0, g).reduce((n, x) => n + x.choices.length + (x.action === 'customize' ? 1 : 0), 0);
            const headingId = `${menuId}-g${g}`;
            return (
              <div key={group.label ?? 'otomatik'}>
                {g > 0 && <div className="theme-menu-sep" role="separator" />}
                <div
                  className="theme-menu-group"
                  role="group"
                  aria-label={group.label ?? undefined}
                  aria-labelledby={group.label ? headingId : undefined}
                >
                  {group.label && (
                    <div className="theme-menu-heading" id={headingId} aria-hidden="true">
                      {group.label}
                    </div>
                  )}
                  {group.choices.map((value, k) => value === 'ozel' && !getCustom() ? null : (
                    <button
                      key={value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={choice === value}
                      tabIndex={-1}
                      ref={(el) => {
                        itemRefs.current[first + k] = el;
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
                  {group.action === 'customize' && (
                    <button
                      type="button"
                      role="menuitem"
                      tabIndex={-1}
                      ref={(el) => {
                        itemRefs.current[first + group.choices.length] = el;
                      }}
                      className="theme-menu-item"
                      onClick={() => {
                        setOpen(false);
                        setCustomizing(true);
                      }}
                    >
                      <span className="theme-menu-check" aria-hidden="true" />
                      {CUSTOM_ACTION_LABEL}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {customizing && <ThemeCustomizeDialog returnFocusTo={buttonRef.current} onClose={() => setCustomizing(false)} />}
    </span>
  );
}
