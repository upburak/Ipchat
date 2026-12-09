import { useEffect, useId, useRef, useState } from 'react';
import { useStore } from '../state/store.js';
import { api } from '../lib/api.js';
import { sameSession } from '../lib/messages.js';
import { identityOf } from '../lib/upload-guard.js';
import { STATUS_KEYS, STATUS_LABELS, STATUS_TEXT_MAX, cleanStatusText, normalizeStatus } from '../lib/status.js';
import StatusIcon from './StatusIcon.jsx';

// Kenar cubugu basligindaki "Durum" acilir paneli (tasarim 2026-12-09): 6 hazir durum + kisa ozel yazi + Kaydet.
// Okla gezilir, Esc ya da disari tiklama kapatir, odak dugmeye doner. Masaustu koprusu varsa bildirim anahtari da vardir.
const bridge = () => (typeof window !== 'undefined' ? window.ipchat : undefined);

export default function StatusMenu() {
  const myStatus = useStore((s) => s.myStatus);
  const current = myStatus ?? { key: 'cevrimici', text: '' };
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(current.key);
  const [text, setText] = useState(current.text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [muted, setMuted] = useState(null); // null: kopru yok / bilinmiyor
  const panelId = useId();
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const radioRefs = useRef([]);

  const hasMuteBridge = Boolean(bridge()?.getNotificationsMuted && bridge()?.setNotificationsMuted);

  // Acilinca taslak mevcut duruma doner, odak secili duruma gider; bildirim durumu okunur (hata sessiz)
  useEffect(() => {
    if (!open) return undefined;
    setKey(current.key);
    setText(current.text);
    setError('');
    radioRefs.current[Math.max(0, STATUS_KEYS.indexOf(current.key))]?.focus();
    let alive = true;
    if (hasMuteBridge) {
      Promise.resolve()
        .then(() => bridge().getNotificationsMuted())
        .then((v) => {
          if (alive && typeof v === 'boolean') setMuted(v);
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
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

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    }
  };

  const onRadioKey = (e, index) => {
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (index + step + STATUS_KEYS.length) % STATUS_KEYS.length;
    setKey(STATUS_KEYS[next]);
    radioRefs.current[next]?.focus();
  };

  const save = async () => {
    if (busy) return;
    const start = identityOf(useStore.getState());
    setBusy(true);
    setError('');
    try {
      const res = await api.setStatus({ key, text: key === 'cevrimici' ? '' : cleanStatusText(text) });
      // Yanit gelene kadar cikis/baska hesap girildiyse sonuc yeni oturuma yazilmaz
      if (sameSession(start, identityOf(useStore.getState()))) {
        useStore.getState().setMyStatus(res);
        close(true);
      }
    } catch (err) {
      if (sameSession(start, identityOf(useStore.getState()))) setError(err?.message || 'Durum kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const toggleMuted = async () => {
    const next = !muted;
    try {
      const res = await bridge().setNotificationsMuted(next);
      if (!res || res.ok !== false) setMuted(next);
    } catch {
      /* kopru hatasi: anahtar degismez */
    }
  };

  const label = STATUS_LABELS[normalizeStatus({ statusKey: current.key }).key];
  const title = current.text ? `Durum: ${label} (${current.text})` : `Durum: ${label}`;

  return (
    <span className="status-menu" ref={wrapRef}>
      <button
        type="button"
        ref={buttonRef}
        className="status-menu-btn"
        aria-label={title}
        title={title}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <StatusIcon statusKey={current.key} size={18} />
        <span className="status-menu-label">{label}</span>
      </button>
      {open && (
        <div className="theme-menu-list status-menu-panel" role="dialog" id={panelId} aria-label="Durum" onKeyDown={onKeyDown}>
          <div className="theme-menu-title" aria-hidden="true">
            Durum
          </div>
          <div role="radiogroup" aria-label="Durum seç" className="status-options">
            {STATUS_KEYS.map((k, i) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={key === k}
                tabIndex={key === k ? 0 : -1}
                ref={(el) => {
                  radioRefs.current[i] = el;
                }}
                className="status-option"
                onClick={() => setKey(k)}
                onKeyDown={(e) => onRadioKey(e, i)}
              >
                <span className="theme-menu-check" aria-hidden="true">
                  {key === k ? '✓' : ''}
                </span>
                <StatusIcon statusKey={k} />
                {STATUS_LABELS[k]}
              </button>
            ))}
          </div>
          <label className="status-text-label">
            Özel yazı
            <input
              type="text"
              className="status-text"
              value={key === 'cevrimici' ? '' : text}
              disabled={key === 'cevrimici'}
              maxLength={STATUS_TEXT_MAX * 2}
              placeholder="Örn. 14:00'te dönerim"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  save();
                }
              }}
            />
          </label>
          <div className="status-hint">Gün değişince Çevrimiçi'ye döner.</div>
          {error && (
            <div className="status-error" role="alert">
              {error}
            </div>
          )}
          <button type="button" className="btn-primary status-save" disabled={busy} onClick={save}>
            Kaydet
          </button>
          {hasMuteBridge && muted !== null && (
            <button type="button" className="status-mute" onClick={toggleMuted}>
              {muted ? 'Bildirimleri aç' : 'Bildirimleri kapat'}
              {muted && <span className="status-hint"> Şu an kapalı</span>}
            </button>
          )}
        </div>
      )}
    </span>
  );
}
