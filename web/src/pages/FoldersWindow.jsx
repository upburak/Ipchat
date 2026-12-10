import { useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store.js';
import FoldersPanel from '../components/FoldersPanel.jsx';
import { dragDepth, hasFiles } from '../lib/drop.js';

// Masaüstü "Klasörler penceresi" (?view=folders): yalnızca FoldersPanel. Oturumu ana pencere ana süreç
// üzerinden verir (window.ipchat.getFoldersSession); çıkış yapılınca ana süreç pencereyi kapatır.
export default function FoldersWindow() {
  const currentUser = useStore((s) => s.currentUser);
  const [ready, setReady] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const dropHandlerRef = useRef(null);

  useEffect(() => {
    let alive = true;
    const apply = (s) => {
      if (!alive) return;
      if (s && s.token && s.user) {
        useStore.getState().setSession({
          userId: s.user.id,
          username: s.user.username,
          isAdmin: s.user.isAdmin,
          token: s.token,
          displayName: s.user.displayName,
          title: s.user.title,
          avatarUrl: s.user.avatarUrl,
        });
      } else {
        useStore.getState().logout();
      }
    };
    Promise.resolve(window.ipchat?.getFoldersSession?.())
      .then(apply)
      .catch(() => {})
      .finally(() => alive && setReady(true));
    const off = window.ipchat?.onFoldersSession?.(apply);
    return () => {
      alive = false;
      if (typeof off === 'function') off();
    };
  }, []);

  // Pencerenin her yerine bırakılan dosya açık klasöre gider (FoldersPanel yerleştirir).
  useEffect(() => {
    let depth = 0;
    const hide = () => {
      depth = 0;
      setDragActive(false);
    };
    const onEnter = (e) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      depth = dragDepth(depth, 'dragenter');
      setDragActive(true);
    };
    const onOver = (e) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    };
    const onLeave = (e) => {
      if (!hasFiles(e.dataTransfer)) return;
      depth = dragDepth(depth, 'dragleave');
      if (depth === 0) hide();
    };
    const onDrop = (e) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      hide();
      if (dropHandlerRef.current) dropHandlerRef.current(e.dataTransfer.files);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  if (!ready) return null;
  if (!currentUser) {
    return (
      <div className="folders-window">
        <p className="subtitle">Oturum yok. Ana pencerede giriş yap, sonra klasörleri yeniden aç.</p>
      </div>
    );
  }
  return (
    <div className="folders-window">
      <FoldersPanel dragActive={dragActive} dropHandlerRef={dropHandlerRef} />
    </div>
  );
}
