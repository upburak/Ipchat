import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocus } from './useDialogFocus.js';
import { endPreview, getCustom, isLightTheme, previewCustom, saveCustomTheme } from '../lib/theme.js';
import { COLOR_KEYS, COLOR_LABELS, CUSTOM_BASES, autoFix, defaultColors, parseHexInput, summarizeFailures } from '../lib/theme-custom.js';

const BASE_LABELS = { koyu: 'Koyu', acik: 'Açık' };

const ratioText = (n) => n.toFixed(1).replace('.', ',');

// "Ozellestir" penceresi (tasarim 2026-12-03-tema-ozellestirme-design.md): alti renk, canli onizleme,
// okunurluk korumasi (Kaydet pasif, "Otomatik duzelt"), Sifirla. Vazgec/Esc/disari tiklama onizlemeyi geri alir.
// Okunmaz bir renk onizlemeye UYGULANMAZ: pencerenin kendisi okunur kalir.
export default function ThemeCustomizeDialog({ returnFocusTo, onClose }) {
  const dialogRef = useRef(null);
  const firstRef = useRef(null);
  const titleId = useId();
  const idPrefix = useId();
  const initial = useMemo(() => {
    const saved = getCustom();
    if (saved) return { base: saved.base, colors: { ...saved.colors } };
    const base = isLightTheme(document.documentElement.dataset.theme) ? 'acik' : 'koyu';
    return { base, colors: defaultColors(base) };
  }, []);
  const [base, setBase] = useState(initial.base);
  const [colors, setColors] = useState(initial.colors);
  const [texts, setTexts] = useState({}); // yazilmakta olan, henuz gecerli olmayan onaltilik metinler
  const [check, setCheck] = useState({ applied: true, failures: [] });
  const [error, setError] = useState('');
  const onCloseRef = useDialogFocus({ dialogRef, initialRef: firstRef, returnFocusTo, onClose });

  // Canli onizleme: renkler her degistiginde; kapaninca (kaydedilse de vazgecilse de) kayitli duruma donulur
  useEffect(() => {
    setCheck(previewCustom(base, colors));
  }, [base, colors]);
  useEffect(() => () => endPreview(), []);

  const summary = summarizeFailures(check.failures);
  const blocked = check.failures.length > 0;

  function setColor(key, value) {
    setColors((c) => ({ ...c, [key]: value }));
    setTexts((t) => {
      const { [key]: _drop, ...rest } = t;
      return rest;
    });
    setError('');
  }

  function onHexChange(key, text) {
    const parsed = parseHexInput(text);
    if (parsed) setColor(key, parsed);
    else setTexts((t) => ({ ...t, [key]: text }));
  }

  function chooseBase(next) {
    if (next === base) return;
    // Taban degisince renkler o tabanin varsayilanindan baslar (tutarli ve ongorulebilir)
    setBase(next);
    setColors(defaultColors(next));
    setTexts({});
    setError('');
  }

  function reset() {
    setColors(defaultColors(base));
    setTexts({});
    setError('');
  }

  function fix() {
    setColors(autoFix(base, colors));
    setTexts({});
    setError('');
  }

  function save() {
    if (blocked) return;
    const saved = saveCustomTheme(base, colors);
    if (!saved) {
      setError('Bu renkler kaydedilemedi: yazılar okunmuyor.');
      return;
    }
    onCloseRef.current();
  }

  return createPortal(
    <div
      className="modal-overlay custom-theme-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCloseRef.current();
      }}
    >
      <div ref={dialogRef} className="modal custom-theme-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId} className="custom-theme-title">
          Temayı özelleştir
        </h2>
        <p className="custom-theme-help">
          Altı rengi seç, diğer renkler bunlardan türetilir. Değişiklikler hemen görünür; Vazgeç eski haline döndürür.
        </p>
        <fieldset className="custom-theme-base">
          <legend>Taban</legend>
          {CUSTOM_BASES.map((b) => (
            <label key={b} className="custom-theme-radio">
              <input type="radio" name={`${idPrefix}-base`} value={b} checked={base === b} onChange={() => chooseBase(b)} />
              {BASE_LABELS[b]}
            </label>
          ))}
        </fieldset>
        <div className="custom-theme-rows">
          {COLOR_KEYS.map((key, i) => {
            const warn = summary[key];
            const hexId = `${idPrefix}-hex-${key}`;
            const warnId = `${idPrefix}-warn-${key}`;
            const shown = key in texts ? texts[key] : colors[key];
            return (
              <div key={key} className={`custom-theme-row${warn ? ' has-warning' : ''}`}>
                <label className="custom-theme-label" htmlFor={hexId}>
                  {COLOR_LABELS[key]}
                </label>
                <input
                  ref={i === 0 ? firstRef : undefined}
                  type="color"
                  className="custom-theme-swatch"
                  aria-label={`${COLOR_LABELS[key]} rengi seç`}
                  value={colors[key]}
                  onChange={(e) => setColor(key, e.target.value)}
                />
                <input
                  id={hexId}
                  type="text"
                  className="custom-theme-hex"
                  inputMode="text"
                  autoComplete="off"
                  spellCheck="false"
                  maxLength={7}
                  value={shown}
                  aria-invalid={key in texts || Boolean(warn)}
                  aria-describedby={warn ? warnId : undefined}
                  onChange={(e) => onHexChange(key, e.target.value)}
                />
                {warn && (
                  <p className="custom-theme-warn" id={warnId} role="alert">
                    {warn.label}: {ratioText(warn.ratio)}:1 (en az {ratioText(warn.min)}:1)
                  </p>
                )}
              </div>
            );
          })}
        </div>
        {blocked && (
          <p className="custom-theme-block" role="status">
            Bu renklerle yazılar okunmaz, Kaydet kapalı. Önizleme son okunur renklerde kaldı.
          </p>
        )}
        {error && (
          <p className="custom-theme-warn" role="alert">
            {error}
          </p>
        )}
        <div className="custom-theme-tools">
          <button type="button" className="btn-secondary" onClick={reset}>
            Sıfırla
          </button>
          {blocked && (
            <button type="button" className="btn-secondary" onClick={fix}>
              Otomatik düzelt
            </button>
          )}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={() => onCloseRef.current()}>
            Vazgeç
          </button>
          <button type="button" className="btn-primary" disabled={blocked} title={blocked ? 'Önce okunurluk sorunlarını gider' : undefined} onClick={save}>
            Kaydet
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
