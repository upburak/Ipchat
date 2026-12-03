import FileIcon from './FileIcon.jsx';
import { CLEANED_NOTE } from '../lib/cleanup.js';
import { downloadLinkProps } from '../lib/viewer.js';

// Gonderilmis dosya mesaji: kartin tamami indirme baglantisidir. Ad baskasindan
// gelir; yalnizca metin olarak (React kacisiyla) yazilir, uzunsa uc noktayla kesilir.
export default function FileCard({ href, name, size, kind, label, note, cleaned = false }) {
  const shownName = name || 'Dosya';
  // Temizlenmis dosya (tasarim 2026-12-03): ad ve boyut kalir, "Dosya temizlendi" der; indirme/buyutme/Ilet kapali.
  if (cleaned) {
    return (
      <div className="file-card-cleaned" title={shownName} role="group" aria-label={`${shownName}: ${CLEANED_NOTE}`}>
        <span className="file-card-row">
          <FileIcon kind={kind} label={label} />
          <span className="file-card-text">
            <span className="file-name">{shownName}</span>
            <span className="file-size">{size ? `${size} · ${CLEANED_NOTE}` : CLEANED_NOTE}</span>
          </span>
        </span>
      </div>
    );
  }
  return (
    <a
      className={`file-card${kind === 'program' ? ' file-card-program' : ''}`}
      {...downloadLinkProps(href, name)}
      title={shownName}
    >
      <span className="file-card-row">
        <FileIcon kind={kind} label={label} />
        <span className="file-card-text">
          <span className="file-name">{shownName}</span>
          {size && <span className="file-size">{size}</span>}
        </span>
      </span>
      {note && <span className="file-note">{note}</span>}
    </a>
  );
}
