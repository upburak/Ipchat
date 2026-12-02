// Pencereye dosya surukle-birak (tasarim §7.9) icin saf yardimcilar. Hicbiri firlatmaz.

export const NO_CHAT_NOTE = 'Dosya göndermek için önce bir sohbet aç.';

// Surukleme dosya tasiyor mu? (metin/baglanti suruklemelerine karisilmaz)
export function hasFiles(dataTransfer) {
  const types = dataTransfer && typeof dataTransfer === 'object' ? dataTransfer.types : null;
  if (!types) return false;
  if (typeof types.contains === 'function') return Boolean(types.contains('Files'));
  return Array.isArray(types) ? types.includes('Files') : Array.from(types).includes('Files');
}

// Birakilan dosya nereye gider? Acik sohbet varsa ve Hesaplar acik degilse o sohbete.
export function dropTarget(state) {
  if (!state || typeof state !== 'object') return 'none';
  return state.activeConversation && !state.showAdmin ? 'chat' : 'none';
}

// Pencere duzeyinde dragenter/dragleave sayaci: cocuk ogeler arasinda gezinirken ipucu
// titremesin; 0 iken surukleme pencerede degil.
export function dragDepth(depth, type) {
  const d = Number.isInteger(depth) && depth > 0 ? depth : 0;
  if (type === 'dragenter') return d + 1;
  if (type === 'dragleave') return Math.max(0, d - 1);
  if (type === 'drop' || type === 'reset') return 0;
  return d;
}
