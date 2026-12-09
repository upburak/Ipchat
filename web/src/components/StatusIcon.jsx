import { STATUS_ICONS } from '../lib/status.js';

// Durum simgesi: renk (--status-*) + sekil birlikte; sure disi dekoratif (adi yanindaki metin/aria-label verir).
export default function StatusIcon({ statusKey, size = 14 }) {
  return (
    <svg
      className={`status-icon status-${statusKey}`}
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={STATUS_ICONS[statusKey] || STATUS_ICONS.cevrimici} />
    </svg>
  );
}
