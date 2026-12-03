import { Fragment, useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store.js';
import { api } from '../lib/api.js';
import { messageTime, dayLabel } from '../lib/format.js';
import { identityOf } from '../lib/upload-guard.js';
import {
  AROUND_ERROR_TEXT,
  canSearch,
  conversationParams,
  DEBOUNCE_MS,
  EMPTY_TEXT,
  ERROR_TEXT,
  highlightParts,
  mergeResults,
  MORE_TEXT,
  normalizeResponse,
  PAGE_SIZE,
  shouldApplySearch,
  snippet,
  TRUNCATED_TEXT,
} from '../lib/search.js';

export { AROUND_ERROR_TEXT };

function Marked({ text, query }) {
  return highlightParts(text, query).map((p, i) =>
    p.match ? (
      <mark key={i} className="search-mark">
        {p.text}
      </mark>
    ) : (
      <Fragment key={i}>{p.text}</Fragment>
    )
  );
}

// Konusmada arama cubugu (tasarim 2026-12-03). ChatWindow bunu sohbet anahtariyla
// (key=...) cizer: sohbet degisince bilesen yeniden kurulur, eski yanit zaten atilir;
// ayrica her yanit oturum + sohbet + istek sirasiyla yeniden denetlenir.
export default function SearchBar({ conversation, conversationKey, selfId, senderName, onPick, onClose }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [nextBefore, setNextBefore] = useState(null);
  const [truncated, setTruncated] = useState(false);
  const [state, setState] = useState('idle'); // idle | loading | done | error
  const [loadingMore, setLoadingMore] = useState(false);
  const seq = useRef(0);
  const inputRef = useRef(null);
  const queryRef = useRef('');

  useEffect(() => {
    inputRef.current?.focus();
    return () => {
      seq.current += 1; // kapanirken bekleyen yanitlar atilir
    };
  }, []);

  function snapshot() {
    return { identity: identityOf(useStore.getState()), key: conversationKey, seq: seq.current };
  }
  const stillValid = (start) => shouldApplySearch(start, snapshot());

  useEffect(() => {
    queryRef.current = query;
    seq.current += 1;
    setResults([]);
    setNextBefore(null);
    setTruncated(false);
    setLoadingMore(false);
    if (!canSearch(query)) {
      setState('idle');
      return undefined;
    }
    setState('loading');
    const start = snapshot();
    const timer = setTimeout(() => {
      api
        .searchMessages({ ...conversationParams(conversation), q: query.trim(), limit: PAGE_SIZE })
        .then((res) => {
          if (!stillValid(start)) return;
          const r = normalizeResponse(res);
          setResults(r.results);
          setTruncated(r.truncated);
          setNextBefore(r.nextBefore);
          setState('done');
        })
        .catch(() => {
          if (stillValid(start)) setState('error');
        });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  function loadMore() {
    if (nextBefore === null || loadingMore) return;
    const start = snapshot();
    setLoadingMore(true);
    api
      .searchMessages({ ...conversationParams(conversation), q: query.trim(), limit: PAGE_SIZE, before: nextBefore })
      .then((res) => {
        if (!stillValid(start)) return;
        const r = normalizeResponse(res);
        setResults((prev) => mergeResults(prev, r.results));
        setTruncated(r.truncated);
        setNextBefore(r.nextBefore);
        setLoadingMore(false);
      })
      .catch(() => {
        if (!stillValid(start)) return;
        setLoadingMore(false);
        setState('error');
      });
  }

  return (
    <div className="search-bar" role="search" aria-label="Konuşmada ara">
      <div className="search-row">
        <input
          ref={inputRef}
          type="search"
          className="search-input"
          aria-label="Konuşmada ara"
          placeholder="Konuşmada ara…"
          value={query}
          maxLength={100}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
            }
          }}
        />
        <button type="button" className="search-close" onClick={onClose}>
          Kapat
        </button>
      </div>
      {query.trim() !== '' && !canSearch(query) && <p className="search-hint">En az 2 karakter yaz.</p>}
      {state === 'loading' && <p className="search-hint" role="status">Aranıyor…</p>}
      {state === 'error' && (
        <p className="search-hint search-error" role="alert">
          {ERROR_TEXT}
        </p>
      )}
      {state === 'done' && results.length === 0 && (
        <p className="search-hint" role="status">
          {EMPTY_TEXT}
          {truncated ? ` ${TRUNCATED_TEXT}` : ''}
        </p>
      )}
      {results.length > 0 && (
        <ul className="search-results" aria-label="Arama sonuçları">
          {results.map((m) => {
            const who = m.sender_id === selfId ? 'Sen' : senderName(m.sender_id);
            const text = m.body ? snippet(m.body, query) : '';
            return (
              <li key={m.id}>
                <button type="button" className="search-result" onClick={() => onPick(m)}>
                  <span className="search-meta">
                    <span className="search-who">{who}</span>
                    <span className="search-when">
                      {dayLabel(m.created_at)} {messageTime(m.created_at)}
                    </span>
                  </span>
                  {text && (
                    <span className="search-text">
                      <Marked text={text} query={query} />
                    </span>
                  )}
                  {m.file_name && (
                    <span className="search-text search-file">
                      Dosya: <Marked text={snippet(m.file_name, query, 60)} query={query} />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {results.length > 0 && (nextBefore !== null || truncated) && (
        <div className="search-more">
          {truncated && <p className="search-hint">{TRUNCATED_TEXT}</p>}
          {nextBefore !== null && (
            <button type="button" className="search-more-btn" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? 'Yükleniyor…' : MORE_TEXT}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
