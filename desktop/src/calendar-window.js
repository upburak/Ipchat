// Takvim penceresi: ayar normalizasyonu ve konum/boyut mantığı. Saf (electron'a bağlı değil).
// Tasarım: docs/superpowers/specs/2026-12-05-hatirlatici-takvim-design.md §4

export const MIN_SIZE = { width: 280, height: 320 };
const MAX_SIZE = 2000;
export const SIZE_PRESETS = {
  Küçük: { width: 280, height: 340 },
  Orta: { width: 340, height: 420 },
  Büyük: { width: 440, height: 540 },
};
export const DEFAULT_CALENDAR = { enabled: false, x: null, y: null, width: 340, height: 420, pinned: false, alwaysOnTop: false };

const num = (v) => (Number.isFinite(v) ? Math.round(v) : null);
const clampInt = (v, min, max, fallback) => {
  const n = num(v);
  return n === null ? fallback : Math.min(max, Math.max(min, n));
};

export function calendarFromConfig(config) {
  const raw = config && typeof config === 'object' && config.calendar && typeof config.calendar === 'object' ? config.calendar : {};
  return {
    enabled: raw.enabled === true,
    x: num(raw.x),
    y: num(raw.y),
    width: clampInt(raw.width, MIN_SIZE.width, MAX_SIZE, DEFAULT_CALENDAR.width),
    height: clampInt(raw.height, MIN_SIZE.height, MAX_SIZE, DEFAULT_CALENDAR.height),
    pinned: raw.pinned === true,
    alwaysOnTop: raw.alwaysOnTop === true,
  };
}

export function withCalendar(config, patch) {
  const base = config && typeof config === 'object' ? config : {};
  return { ...base, calendar: calendarFromConfig({ calendar: { ...calendarFromConfig(base), ...patch } }) };
}

function overlap(b, a) {
  const w = Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x);
  const h = Math.min(b.y + b.height, a.y + a.height) - Math.max(b.y, a.y);
  return w > 0 && h > 0 ? w * h : 0;
}

// Kayıtlı konumu şu anki ekranlara göre görünür alana çeker (ekran kaldırıldıysa, çözünürlük küçüldüyse).
export function visibleBounds(bounds, workAreas) {
  const { width, height } = bounds;
  if (bounds.x === null || bounds.y === null || bounds.x === undefined || bounds.y === undefined) return { width, height };
  if (!Array.isArray(workAreas) || workAreas.length === 0) return { x: bounds.x, y: bounds.y, width, height };
  let best = workAreas[0];
  let bestOverlap = -1;
  for (const area of workAreas) {
    const o = overlap(bounds, area);
    if (o > bestOverlap) {
      best = area;
      bestOverlap = o;
    }
  }
  const w = Math.min(width, best.width);
  const h = Math.min(height, best.height);
  const x = Math.min(Math.max(bounds.x, best.x), best.x + best.width - w);
  const y = Math.min(Math.max(bounds.y, best.y), best.y + best.height - h);
  return { x, y, width: w, height: h };
}

export function calendarWindowOptions(calendar, { areas, backgroundColor }) {
  return {
    ...visibleBounds(calendar, areas),
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    frame: false,
    show: false,
    resizable: !calendar.pinned,
    movable: !calendar.pinned,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: calendar.alwaysOnTop,
    skipTaskbar: false,
    title: 'Ipchat Takvim',
    backgroundColor,
  };
}
