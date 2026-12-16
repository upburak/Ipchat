import { useEffect, useState } from 'react';
import { chooseDesign, designFromShortcut, getDesign, subscribeDesign } from '../lib/design.js';

// Gecerli arayuz tasarimi; secim degisince bilesen yeniden cizilir.
export function useDesign() {
  const [design, setDesign] = useState(getDesign);
  useEffect(() => subscribeDesign(setDesign), []);
  return design;
}

// Alt+Shift+1/2/3 ile tasarim gecisi (yazi alanlarinda calismaz). Uygulama genelinde bir kez kurulur.
export function useDesignShortcut() {
  useEffect(() => {
    const onKey = (e) => {
      const next = designFromShortcut(e);
      if (!next) return;
      e.preventDefault();
      chooseDesign(next);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
