import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../state/store.js';
import { api } from '../lib/api.js';
import { identityOf } from '../lib/upload-guard.js';
import { sameSession } from '../lib/messages.js';
import { renderPresetAvatar, resizeAvatar } from '../lib/avatar-image.js';
import { PRESET_AVATARS, presetAvatarDataUrl } from '../lib/preset-avatars.js';
import { AVATAR_TYPES, checkAvatarFile, displayNameOf, validateProfile } from '../lib/profile.js';
import { useDialogFocus } from './useDialogFocus.js';
import Avatar from './Avatar.jsx';

// Profil penceresi (tasarim 2026-12-03-profil-ve-kullanici-silme §6).
// mode 'self': kendi profilim (resim secme + kaldirma). mode 'admin': yonetici baskasi adina
// (resim YUKLEME yok, "Resmi kaldir" var). Resim islemleri sunucuya hemen gider; ad ve unvan
// Kaydet ile gider. Giris adi her zaman salt okunur gorunur (taklidi azaltir).
// person: { id, username, displayName, title, avatarUrl }; onSaved: yonetici listesini yenilemek icin.
export default function ProfileDialog({ mode, person, returnFocusTo, onSaved, onClose }) {
  const admin = mode === 'admin';
  const dialogRef = useRef(null);
  const nameRef = useRef(null);
  const fileRef = useRef(null);
  const mounted = useRef(true);
  const busyRef = useRef(false); // cift tiklama korumasi: ayni olay dongusunde de gecerli
  const titleId = useId();
  const nameId = useId();
  const titleFieldId = useId();
  const [profile, setProfile] = useState(person);
  const [displayName, setDisplayName] = useState(person.displayName || '');
  const [title, setTitle] = useState(person.title || '');
  const [busy, setBusy] = useState(false); // yalnizca gorunum (dugmeler pasif)
  const [result, setResult] = useState(null); // { type: 'error'|'ok', text }
  const onCloseRef = useDialogFocus({ dialogRef, initialRef: nameRef, returnFocusTo, onClose });

  useEffect(() => () => {
    mounted.current = false;
  }, []);

  // Her islem: tek seferde bir tane; yanit, istegi baslatan oturum hala aciksa uygulanir
  // (cikis yapilip baskasi girdiyse eski hesabin yaniti yeni oturuma karismaz).
  async function run(task, onDone) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setResult(null);
    const start = identityOf(useStore.getState());
    try {
      const res = await task();
      if (!sameSession(start, identityOf(useStore.getState()))) return;
      useStore.getState().applyProfile({ ...res, deleted: false });
      if (!mounted.current) return;
      setProfile((p) => ({ ...p, ...res }));
      onSaved?.();
      onDone(res);
    } catch (err) {
      if (mounted.current && sameSession(start, identityOf(useStore.getState()))) {
        setResult({ type: 'error', text: err?.message || 'İşlem tamamlanamadı. Bağlantını kontrol edip tekrar dene.' });
      }
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function save(e) {
    e.preventDefault();
    if (busyRef.current) return;
    const check = validateProfile({ displayName, title });
    if (!check.ok) {
      setResult({ type: 'error', text: check.error });
      return;
    }
    const body = { displayName: check.displayName, title: check.title };
    run(
      () => (admin ? api.adminUpdateProfile(profile.id, body) : api.updateProfile(body)),
      () => onCloseRef.current(),
    );
  }

  function removeAvatar() {
    run(
      () => (admin ? api.adminRemoveAvatar(profile.id) : api.removeAvatar()),
      () => setResult({ type: 'ok', text: 'Resim kaldırıldı' }),
    );
  }

  function onFile(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = ''; // ayni dosya yeniden secilebilsin
    if (!file || busyRef.current) return;
    const check = checkAvatarFile(file);
    if (!check.ok) {
      setResult({ type: 'error', text: check.error });
      return;
    }
    run(
      async () => api.uploadAvatar(await resizeAvatar(file)),
      () => setResult({ type: 'ok', text: 'Resim güncellendi' }),
    );
  }

  function pickPreset(index) {
    if (busyRef.current) return;
    run(
      async () => api.uploadAvatar(await renderPresetAvatar(presetAvatarDataUrl(index))),
      () => setResult({ type: 'ok', text: 'Avatar güncellendi' }),
    );
  }

  const heading = admin ? `Profil: ${displayNameOf(profile)}` : 'Profilim';

  return createPortal(
    <div
      className="modal-overlay forward-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCloseRef.current();
      }}
    >
      <div ref={dialogRef} className="modal profile-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId} className="forward-title">
          {heading}
        </h2>

        <div className="profile-avatar-row">
          <Avatar person={profile} size="large" alt="Profil resmi" />
          <div className="profile-avatar-actions">
            {!admin && (
              <button type="button" className="btn-secondary" disabled={busy} onClick={() => fileRef.current?.click()}>
                Resim seç
              </button>
            )}
            {profile.avatarUrl && (
              <button type="button" className="btn-secondary" disabled={busy} onClick={removeAvatar}>
                Resmi kaldır
              </button>
            )}
            <p className="group-note">
              {admin
                ? 'Başkası adına resim yüklenemez; uygunsuz resmi kaldırabilirsin.'
                : 'Resim seçince hemen kaydedilir. JPEG, PNG ya da WebP.'}
            </p>
          </div>
        </div>

        {!admin && (
          <div className="preset-avatars" role="group" aria-label="Hazır avatarlar">
            {PRESET_AVATARS.map((a) => (
              <button key={a.index} type="button" className="preset-avatar" disabled={busy} title={a.name} aria-label={`Hazır avatar: ${a.name}`} onClick={() => pickPreset(a.index)}>
                <img src={presetAvatarDataUrl(a.index)} alt="" width="44" height="44" draggable={false} />
              </button>
            ))}
          </div>
        )}

        <form className="profile-form" onSubmit={save} noValidate>
          <div className="field">
            <label htmlFor={nameId} className="group-label">
              Görünen ad
            </label>
            <input
              id={nameId}
              ref={nameRef}
              value={displayName}
              autoComplete="off"
              onChange={(e) => {
                setDisplayName(e.target.value);
                setResult(null);
              }}
            />
            <span className="group-note">Boş bırakırsan giriş adı görünür.</span>
          </div>
          <div className="field">
            <label htmlFor={titleFieldId} className="group-label">
              Ünvan
            </label>
            <input
              id={titleFieldId}
              value={title}
              autoComplete="off"
              onChange={(e) => {
                setTitle(e.target.value);
                setResult(null);
              }}
            />
          </div>
          <p className="profile-login-name">
            {admin ? 'Giriş adı' : 'Giriş adın'}: <strong>{profile.username}</strong>
          </p>
          {result && (
            <p
              className={result.type === 'error' ? 'group-result group-result-error' : 'group-result group-result-ok'}
              role={result.type === 'error' ? 'alert' : 'status'}
            >
              {result.text}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={() => onCloseRef.current()}>
              Vazgeç
            </button>
            <button type="submit" className="btn-primary" disabled={busy}>
              Kaydet
            </button>
          </div>
        </form>
      </div>
      {/* Pencerenin Tab dongusunun disinda: gizli dosya girdisi odak tuzagina girmesin. */}
      {!admin && <input ref={fileRef} type="file" accept={AVATAR_TYPES.join(',')} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onFile} />}
    </div>,
    document.body,
  );
}
