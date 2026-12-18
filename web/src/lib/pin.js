// PIN ekrani klavye destegi: fiziksel klavyeden rakam, Backspace ve Enter. Saf; hic atmaz.
// Doner: { pin, submit } ya da null (tus PIN ile ilgili degil: hic dokunulmaz, varsayilan davranis kalir).
export const PIN_LENGTH = 4;

export function pinKeyAction(event, pin) {
  if (!event || typeof event !== 'object') return null;
  const current = typeof pin === 'string' ? pin.replace(/\D/g, '').slice(0, PIN_LENGTH) : '';
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const tag = typeof event.target?.tagName === 'string' ? event.target.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable === true) return null;
  const key = event.key;
  if (typeof key === 'string' && /^[0-9]$/.test(key)) {
    return { pin: current.length < PIN_LENGTH ? current + key : current, submit: false };
  }
  if (key === 'Backspace' || key === 'Delete') return { pin: current.slice(0, -1), submit: false };
  if (key === 'Enter') return { pin: current, submit: current.length === PIN_LENGTH };
  return null;
}
