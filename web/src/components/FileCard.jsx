import FileIcon from './FileIcon.jsx';

// Gonderilmis dosya mesaji: kartin tamami indirme baglantisidir. Ad baskasindan
// gelir; yalnizca metin olarak (React kacisiyla) yazilir, uzunsa uc noktayla kesilir.
export default function FileCard({ href, name, size, kind, label, note }) {
  const shownName = name || 'Dosya';
  return (
    <a
      className={`file-card${kind === 'program' ? ' file-card-program' : ''}`}
      href={href}
      target="_blank"
      rel="noreferrer"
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
