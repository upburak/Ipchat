import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../state/store.js';
import { identityOf } from '../lib/upload-guard.js';
import { sameSession } from '../lib/messages.js';
import { formatSize } from '../lib/files.js';
import { orphanText, summaryLines, waitingNames } from '../lib/cleanup.js';
import ConfirmDialog from './ConfirmDialog.jsx';

// Hesaplar ekraninin "Dosya temizligi" bolumu (tasarim 2026-12-03 §3). Yonetici onaysiz dosya silemez:
// yalnizca hicbir mesajin gostermedigi (7 gunden eski) sahipsiz dosyalari DUGMEYLE siler.
export default function CleanupAdmin() {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState('');

  function load() {
    // Yanit, istegi baslatan oturum hala aciksa uygulanir (cikis + baska hesap girisi).
    const start = identityOf(useStore.getState());
    return api
      .adminCleanup()
      .then((s) => {
        if (!sameSession(start, identityOf(useStore.getState()))) return;
        setSummary(s);
        setError('');
      })
      .catch((err) => {
        if (sameSession(start, identityOf(useStore.getState()))) setError(err.message);
      });
  }
  useEffect(() => {
    load();
  }, []);

  async function deleteOrphans() {
    setConfirming(false);
    if (busy) return;
    const start = identityOf(useStore.getState());
    setBusy(true);
    setResult('');
    try {
      const r = await api.adminDeleteOrphans();
      if (!sameSession(start, identityOf(useStore.getState()))) return;
      setResult(
        `${r.deleted} dosya silindi (${formatSize(r.bytes) || '0 B'}).` + (r.failed ? ` ${r.failed} dosya silinemedi.` : '')
      );
      await load();
    } catch (err) {
      if (sameSession(start, identityOf(useStore.getState()))) setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const lines = summaryLines(summary);
  const orphans = summary?.orphans;
  return (
    <section className="cleanup-admin" aria-label="Dosya temizliği">
      <h3>Dosya temizliği</h3>
      <p className="subtitle">
        3 aydan eski dosyalar yalnızca ilgili herkes onaylayınca silinir. Yönetici onaysız silemez; kimlerin beklediğini
        burada görürsün.
      </p>
      {error && <p className="error">{error}</p>}
      {lines.length > 0 && (
        <dl className="cleanup-summary">
          {lines.map(([k, v]) => (
            <div key={k} className="cleanup-summary-row">
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {summary && summary.waiting.length === 0 && <p className="subtitle">Onay bekleyen teklif yok.</p>}
      {summary &&
        summary.waiting.map((w) => (
          <div key={w.id} className="cleanup-waiting-item">
            <strong>{w.label}</strong>
            <span>
              {w.fileCount} dosya ({formatSize(w.totalBytes) || '0 B'}) · onay {w.approvedCount}/{w.requiredCount}
            </span>
            <span className="cleanup-waiting-names">Bekleyen: {waitingNames(w.waitingFor) || '—'}</span>
          </div>
        ))}
      {summary && (
        <div className="cleanup-orphans">
          <p>{orphanText(orphans)}</p>
          <button
            type="button"
            className="btn-danger"
            disabled={busy || !orphans || orphans.count === 0}
            onClick={() => setConfirming(true)}
          >
            Sahipsiz dosyaları sil
          </button>
          {result && <p className="subtitle" role="status">{result}</p>}
        </div>
      )}
      {confirming && (
        <ConfirmDialog
          message={`${orphanText(orphans)} Silinen dosya geri getirilemez. Silinsin mi?`}
          confirmLabel="Sil"
          onConfirm={deleteOrphans}
          onCancel={() => setConfirming(false)}
        />
      )}
    </section>
  );
}
