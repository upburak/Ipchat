// Hesaplanan "bildirilecekler"i en az sayıda bildirime toplar (saf; testli).
const MAX_BODY = 100;
const short = (text) => {
  const chars = [...String(text)];
  return chars.length > MAX_BODY ? `${chars.slice(0, MAX_BODY - 1).join('')}…` : chars.join('');
};
const ids = (list) => list.map((it) => it.id);

export function planNotifications(due) {
  const { timed = [], untimed = [], missed = [] } = due || {};
  const out = [];
  if (missed.length) {
    out.push({
      title: 'Kaçırılan hatırlatıcılar',
      body: missed.length === 1 ? short(missed[0].title) : `${missed.length} hatırlatıcı kaçırıldı`,
      ids: ids(missed),
    });
  }
  if (timed.length) {
    out.push({ title: 'Hatırlatıcı', body: timed.length === 1 ? short(timed[0].title) : `${timed.length} hatırlatıcı`, ids: ids(timed) });
  }
  if (untimed.length) {
    out.push({
      title: untimed.length === 1 ? 'Açık iş' : 'Açık işler',
      body: untimed.length === 1 ? short(untimed[0].title) : `${untimed.length} açık iş`,
      ids: ids(untimed),
    });
  }
  return out;
}
