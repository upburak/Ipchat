import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CATEGORIES, ALL_EMOJI } from '../lib/emoji-data.js';
import { EMOJI_COLUMNS as COLUMNS, EMPTY_SEARCH, nextIndex, readRecent, searchEmoji } from '../lib/emoji.js';

const PANEL_WIDTH = 340;
const GAP = 8; // pencere kenari ve dugmeyle arasindaki bosluk
const MAX_HEIGHT = 380;
const MIN_ABOVE = 220; // dugmenin ustunde bundan az yer varsa panel alta acilir

const BY_CHAR = new Map(ALL_EMOJI.map((e) => [e.char, e]));
const KNOWN = new Set(BY_CHAR.keys());

// Paneli dugmeye gore yerlestirir: ustte (yer yoksa altta), pencere kenarlarinda kirpilmaz.
function placement(anchor) {
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = window.innerHeight;
  const r = anchor?.getBoundingClientRect?.() || { left: GAP, top: vh, bottom: vh };
  const width = Math.min(PANEL_WIDTH, vw - 2 * GAP);
  const left = Math.max(GAP, Math.min(r.left, vw - width - GAP));
  const above = r.top - 2 * GAP;
  if (above >= MIN_ABOVE || above >= vh - r.bottom - 2 * GAP) {
    return { left, width, bottom: vh - r.top + GAP, maxHeight: Math.max(120, Math.min(MAX_HEIGHT, above)) };
  }
  return { left, width, top: r.bottom + GAP, maxHeight: Math.max(120, Math.min(MAX_HEIGHT, vh - r.bottom - 2 * GAP)) };
}

// Bir emoji izgarasi: Tab ile tek bir hucreye girilir (gezen tabindex), ok tuslari/Home/End
// hucreler arasinda gezer, Enter/Bosluk ekler (odak izgarada kalir). Fareyle tiklama odagi
// almaz; secimden sonra odagi ust bilesen yazi kutusuna verir (onPick'in keyboard bayragi).
function EmojiGrid({ items, label, onPick }) {
  const [active, setActive] = useState(0);
  const refs = useRef([]);
  const current = Math.min(active, Math.max(0, items.length - 1));

  function onKeyDown(e, i) {
    const next = nextIndex(i, e.key, COLUMNS, items.length);
    if (next === i || next < 0) {
      if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) e.preventDefault();
      return;
    }
    e.preventDefault();
    setActive(next);
    refs.current[next]?.focus();
  }

  return (
    <div className="emoji-grid" role="group" aria-label={label}>
      {items.map((e, i) => (
        <button
          key={e.char}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          className="emoji-cell"
          tabIndex={i === current ? 0 : -1}
          aria-label={e.name}
          title={e.name}
          onMouseDown={(ev) => ev.preventDefault()}
          onFocus={() => setActive(i)}
          onKeyDown={(ev) => onKeyDown(ev, i)}
          onClick={(ev) => {
            setActive(i);
            onPick(e.char, { keyboard: ev.detail === 0 });
          }}
        >
          {e.char}
        </button>
      ))}
    </div>
  );
}

// Emoji paneli (modal degil): arama, Son kullanilanlar, kategori sekmeleri. Secim yazi kutusuna
// ust bilesen (ChatWindow) tarafindan eklenir; panel secimden sonra acik kalir. Esc, disari
// tiklama ve emoji dugmesine yeniden basmak kapatir (onClose ile, nedenini bildirerek); mesaj
// kutusuna tiklamak kapatmaz (yazma ile secim karisik yapilabilsin).
// focusSearch: panel klavyeyle acildiysa odak arama kutusuna gelir; fareyle acildiysa odak
// yazi kutusunda kalir (arama kutusuna tiklayarak ya da Tab ile ulasilir).
export default function EmojiPicker({ anchorRef, inputRef, focusSearch = false, onPick, onClose }) {
  const panelRef = useRef(null);
  const searchRef = useRef(null);
  const scrollRef = useRef(null);
  const tabRefs = useRef([]);
  const titleId = useId();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0].id);
  // Son kullanilanlar panel acilirken okunur; acikken secilenler bir sonraki acilista gorunur
  // (tiklanan satir elin altinda kaymasin).
  const [recent] = useState(() => readRecent(undefined, KNOWN).map((c) => BY_CHAR.get(c)));
  const [pos, setPos] = useState(() => placement(anchorRef?.current));
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    const update = () => setPos(placement(anchorRef?.current));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  useEffect(() => {
    if (focusSearch) searchRef.current?.focus();
    const inside = (t) => panelRef.current?.contains(t) || anchorRef?.current?.contains(t);
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current('escape');
      }
    };
    const onPointer = (e) => {
      if (!inside(e.target) && e.target !== inputRef?.current) onCloseRef.current('outside');
    };
    // Klavyeyle panelden ve mesaj kutusundan baska bir yere gecilirse panel kapanir (odak calinmaz).
    const onFocusIn = (e) => {
      if (!inside(e.target) && e.target !== inputRef?.current) onCloseRef.current('blur');
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, []);

  const searching = query.trim() !== '';
  const results = searching ? searchEmoji(query, ALL_EMOJI) : [];
  const currentCategory = CATEGORIES.find((c) => c.id === category) || CATEGORIES[0];

  function selectTab(index) {
    const c = CATEGORIES[index];
    if (!c) return;
    setCategory(c.id);
    tabRefs.current[index]?.focus();
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }

  function onTabKey(e, index) {
    const map = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: CATEGORIES.length - 1 };
    if (!(e.key in map)) return;
    e.preventDefault();
    selectTab((map[e.key] + CATEGORIES.length) % CATEGORIES.length);
  }

  const style = {
    left: pos.left,
    width: pos.width,
    maxHeight: pos.maxHeight,
    ...(pos.top !== undefined ? { top: pos.top } : { bottom: pos.bottom }),
  };

  return createPortal(
    <div ref={panelRef} className="emoji-panel" role="dialog" aria-labelledby={titleId} style={style}>
      <h2 id={titleId} className="sr-only">
        Emoji seç
      </h2>
      <input
        ref={searchRef}
        className="emoji-search"
        type="search"
        aria-label="Emoji ara"
        placeholder="Emoji ara (ör. kalp)"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          // Enter: aramada ilk sonucu ekler (form gondermez); odak arama kutusunda kalir.
          // Yazi birlestirme (IME) surerken basilan Enter yok sayilir.
          if (e.key === 'Enter' && !e.nativeEvent?.isComposing) {
            e.preventDefault();
            if (results[0]) onPick(results[0].char, { keyboard: true });
          }
        }}
      />
      {!searching && (
        <div className="emoji-tabs" role="tablist" aria-label="Kategoriler">
          {CATEGORIES.map((c, i) => (
            <button
              key={c.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              className="emoji-tab"
              aria-selected={c.id === currentCategory.id}
              tabIndex={c.id === currentCategory.id ? 0 : -1}
              aria-label={c.name}
              title={c.name}
              onClick={() => selectTab(i)}
              onKeyDown={(e) => onTabKey(e, i)}
            >
              <span className="emoji-glyph" aria-hidden="true">
                {c.icon}
              </span>
            </button>
          ))}
        </div>
      )}
      <div ref={scrollRef} className="emoji-scroll">
        {searching ? (
          results.length > 0 ? (
            <section className="emoji-section">
              <h3 className="emoji-section-title">Arama sonuçları</h3>
              <EmojiGrid key={`ara:${query}`} items={results} label="Arama sonuçları" onPick={onPick} />
            </section>
          ) : (
            <p className="emoji-empty" role="status">
              {EMPTY_SEARCH}
            </p>
          )
        ) : (
          <>
            {recent.length > 0 && (
              <section className="emoji-section">
                <h3 className="emoji-section-title">Son kullanılanlar</h3>
                <EmojiGrid items={recent} label="Son kullanılanlar" onPick={onPick} />
              </section>
            )}
            <section className="emoji-section" role="tabpanel" aria-label={currentCategory.name}>
              <h3 className="emoji-section-title">{currentCategory.name}</h3>
              <EmojiGrid key={currentCategory.id} items={currentCategory.emojis} label={currentCategory.name} onPick={onPick} />
            </section>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
