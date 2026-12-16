// Arayuz tasarimi (yerlesim) secimi masaustu tarafi. Saf islevler.
// Secim config.json'da `design` alaninda durur; gecersiz ya da eksikse 'turkuaz' (varsayilan).
// Web ile ayni liste (web/src/lib/design.js; desktop/test/design.test.js esitligi denetler).

export const DESIGN_CHOICES = ['turkuaz', 'ferah', 'kompakt'];
export const DEFAULT_DESIGN = 'turkuaz';

export function normalizeDesign(value) {
  return typeof value === 'string' && DESIGN_CHOICES.includes(value) ? value : DEFAULT_DESIGN;
}

export function designFromConfig(config) {
  return normalizeDesign(config?.design);
}

// Gecersiz secim yazilmaz (null doner); gecerliyse diger ayarlar korunarak yeni nesne.
export function withDesign(config, choice) {
  if (typeof choice !== 'string' || !DESIGN_CHOICES.includes(choice)) return null;
  return { ...(config ?? {}), design: choice };
}
