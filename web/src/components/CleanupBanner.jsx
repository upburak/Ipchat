import { useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store.js';
import { getSocket } from '../lib/socket.js';
import { identityOf } from '../lib/upload-guard.js';
import { sameSession } from '../lib/messages.js';
import {
  bannerText,
  dismissProposal,
  proposalFor,
  readDismissals,
  shouldShowBanner,
  waitingText,
  writeDismissals,
} from '../lib/cleanup.js';

const ACK_TIMEOUT_MS = 10000;

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// Konusma ustu banner (tasarim 2026-12-03 §3): "Onayla" / "Simdi degil"; onayladiysam "bekleniyor (k/n)".
// Yalnizca sunucunun bu kullaniciya gosterdigi (onaylayacagi) teklifler gelir. Onay yaniti, istegi baslatan
// oturum hala aciksa uygulanir (sameSession). Isletim sistemi bildirimi/okunmamis/rozet uretmez.
export default function CleanupBanner({ conversation }) {
  const proposals = useStore((s) => s.cleanupProposals);
  const proposal = proposalFor(proposals, conversation);
  const notice = useStore((s) => s.cleanupNotice);
  const showNotice = Boolean(notice && conversation && notice.peerType === conversation.type && notice.peerId === conversation.id);
  const [dismissals, setDismissals] = useState(() => readDismissals(storage()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // Baska teklife/sohbete gecince eski hata ve mesgul isareti tasinmasin.
  useEffect(() => {
    setError('');
    setBusy(false);
  }, [proposal?.id]);

  // 'skipped' bilgisi: teklif sonrasi dosya yeniden iletildi, silinmedi. Bildirim/rozet uretmez; 15 sn sonra kalkar.
  useEffect(() => {
    if (!showNotice) return undefined;
    const t = setTimeout(() => useStore.getState().clearCleanupNotice(), 15000);
    return () => clearTimeout(t);
  }, [showNotice, notice]);
  if (showNotice && !proposal) {
    return (
      <div className="cleanup-banner" role="status" aria-label="Dosya temizliği">
        <span className="cleanup-text">{notice.text}</span>
        <span className="cleanup-actions">
          <button type="button" className="btn-secondary" onClick={() => useStore.getState().clearCleanupNotice()}>
            Tamam
          </button>
        </span>
      </div>
    );
  }

  if (!proposal || !shouldShowBanner(proposal, dismissals, Date.now())) return null;

  function dismiss() {
    const next = dismissProposal(dismissals, proposal.id, Date.now());
    setDismissals(next);
    writeDismissals(storage(), next);
  }

  function approve() {
    if (busy) return;
    const socket = getSocket();
    if (!socket || !socket.connected) {
      setError('Bağlantı yok, tekrar dene.');
      return;
    }
    const start = identityOf(useStore.getState());
    const id = proposal.id;
    let settled = false;
    setBusy(true);
    setError('');
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      if (mounted.current) {
        setBusy(false);
        setError('Sunucu yanıt vermedi. Sunucu bilgisayarını güncelleyip tekrar dene.');
      }
    }, ACK_TIMEOUT_MS);
    socket.emit('cleanup:approve', { proposalId: id }, (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!sameSession(start, identityOf(useStore.getState()))) return; // baska hesap girdi: yanit atilir
      if (mounted.current) setBusy(false);
      if (res && res.ok) {
        // Teklif zaten kapandiysa (res.closed) listeden cikar; degilse sunucunun guncel gorunumu yazilir.
        useStore.getState().applyCleanupUpdate(res.proposal || { id, status: 'done' });
      } else if (mounted.current) {
        setError((res && res.error) || 'Onay kaydedilemedi.');
      }
    });
  }

  return (
    <div className="cleanup-banner" role="region" aria-label="Dosya temizliği">
      <span className="cleanup-text">{bannerText(proposal)}</span>
      {proposal.approvedByMe ? (
        <span className="cleanup-waiting" role="status">
          {waitingText(proposal)}
        </span>
      ) : (
        <span className="cleanup-actions">
          <button type="button" className="btn-primary" disabled={busy} onClick={approve}>
            Onayla
          </button>
          <button type="button" className="btn-secondary" disabled={busy} onClick={dismiss}>
            Şimdi değil
          </button>
        </span>
      )}
      {error && (
        <span className="cleanup-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
