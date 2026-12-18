import { useEffect, useRef, useState } from 'react';
import { PIN_LENGTH, pinKeyAction } from '../lib/pin.js';

// Ekrandaki tuslar ve fiziksel klavye (rakamlar, Backspace, Enter) ayni PIN'i dolduruyor.
// Klavye dinleyicisi yazi alanlarinda calismaz (pinKeyAction) ve Ctrl/Alt/Cmd kisayollarina dokunmaz.
export default function PinPad({ onSubmit, error }) {
  const [pin, setPin] = useState('');
  const pinRef = useRef(pin);
  pinRef.current = pin;
  const submitRef = useRef(onSubmit);
  submitRef.current = onSubmit;

  function press(digit) {
    setPin((prev) => (prev.length < PIN_LENGTH ? prev + digit : prev));
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (pin.length === PIN_LENGTH) onSubmit(pin);
  }

  useEffect(() => {
    const onKey = (e) => {
      // Enter bir dugmenin uzerindeyken o dugmenin kendi tiklamasi calissin (cift islem olmasin)
      if (e.key === 'Enter' && e.target?.tagName === 'BUTTON') return;
      const action = pinKeyAction(e, pinRef.current);
      if (!action) return;
      e.preventDefault();
      if (action.pin !== pinRef.current) setPin(action.pin);
      if (action.submit) submitRef.current?.(action.pin);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <form onSubmit={handleSubmit} className="pinpad">
      <div className="pin-dots" role="img" aria-label={`PIN: ${pin.length} / ${PIN_LENGTH} rakam girildi`}>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`dot ${i < pin.length ? 'filled' : ''}`} />
        ))}
      </div>
      <p className="pin-kbd-hint">Klavyeden de yazabilirsin: rakamlar, ⌫ için Backspace, onay için Enter.</p>
      {error && <p className="error">{error}</p>}
      <div className="pin-grid">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'].map((key) => (
          <button
            type="button"
            key={key}
            className="pin-key"
            aria-label={key === '⌫' ? 'Son rakamı sil' : key === '✓' ? 'Onayla' : undefined}
            disabled={key === '✓' && pin.length !== PIN_LENGTH}
            onClick={() => {
              if (key === '⌫') setPin((prev) => prev.slice(0, -1));
              else if (key === '✓') handleSubmit({ preventDefault: () => {} });
              else press(key);
            }}
          >
            {key}
          </button>
        ))}
      </div>
    </form>
  );
}
