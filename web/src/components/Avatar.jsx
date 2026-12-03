import { useState } from 'react';
import { useStore } from '../state/store.js';
import { avatarOf } from '../lib/profile.js';
import { avatarColor } from '../lib/avatar.js';

// Kisi avatari: yuklenmis resim varsa o, yoksa (ya da yuklenemezse) renkli harf; silinmis kisi
// icin '?' soluk ton. Grup avatari: group + name ('#'). Ad her zaman yaninda yazildigindan harf
// ekran okuyucudan gizlenir; resim icin alt yalnizca alt verilirse okunur.
// size: 'small' | 'large' | undefined. children: durum noktasi gibi uste binen ogeler.
export default function Avatar({ person, group = false, name = '', size, alt = '', children }) {
  const serverUrl = useStore((s) => s.serverUrl);
  const [failedUrl, setFailedUrl] = useState('');
  const av = group ? { url: '', letter: '#', color: avatarColor(name), deleted: false } : avatarOf(person);
  const showImage = av.url !== '' && failedUrl !== av.url;
  const cls = ['avatar', size, av.deleted ? 'deleted' : '', showImage ? 'has-image' : ''].filter(Boolean).join(' ');
  return (
    <span className={cls} style={!showImage && av.color ? { background: av.color } : undefined}>
      {showImage ? (
        <img src={`${serverUrl}${av.url}`} alt={alt} draggable={false} onError={() => setFailedUrl(av.url)} />
      ) : (
        <span aria-hidden="true">{av.letter}</span>
      )}
      {children}
    </span>
  );
}
