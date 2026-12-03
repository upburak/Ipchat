// Konusmada arama icin saf yardimcilar (tasarim 2026-12-03-konusmada-arama-design.md). Hicbiri firlatmaz.
import { foldText } from './emoji.js';
import { sameSession } from './messages.js';

export { foldText };
export const MIN_QUERY = 2;
export const MAX_QUERY = 100;
export const DEBOUNCE_MS = 300;
export const PAGE_SIZE = 20;
export const EMPTY_TEXT = 'Eşleşen mesaj yok.';
export const TRUNCATED_TEXT = 'Daha eskilere bakılmadı; “Daha eski sonuçları göster” ile devam edebilirsin.';
export const MORE_TEXT = 'Daha eski sonuçları göster';
export const ERROR_TEXT = 'Arama yapılamadı. Sunucu eski sürümdeyse güncellenmesi gerekir.';
export const AROUND_ERROR_TEXT = 'Mesaj yüklenemedi; artık görünür olmayabilir.';

// Sunucuyla ayni kural: kirpilmis 2..100 karakter.
export function cleanQuery(q) {
  return typeof q === 'string' ? q.trim() : '';
}
export function canSearch(q) {
  const n = [...cleanQuery(q)].length;
  return n >= MIN_QUERY && n <= MAX_QUERY;
}
export function queryTokens(q) {
  return foldText(cleanQuery(q)).split(/\s+/).filter(Boolean);
}

// Metni, katlanmis sorgu sozcuklerinin eslestigi yerlerde bolur: [{ text, match }].
// Katlama harf basina yapilir; boylece eslesme araligi ozgun metne birebir geri tasinir.
export function highlightParts(text, query) {
  const source = typeof text === 'string' ? text : '';
  if (!source) return [];
  const tokens = queryTokens(query);
  if (tokens.length === 0) return [{ text: source, match: false }];
  const chars = Array.from(source);
  let folded = '';
  const owner = []; // folded dizisindeki her UTF-16 birimi -> chars indeksi
  chars.forEach((ch, i) => {
    const f = foldText(ch);
    for (let k = 0; k < f.length; k++) owner.push(i);
    folded += f;
  });
  const marked = new Array(chars.length).fill(false);
  for (const t of tokens) {
    let from = 0;
    for (;;) {
      const at = folded.indexOf(t, from);
      if (at < 0) break;
      for (let k = at; k < at + t.length; k++) marked[owner[k]] = true;
      from = at + 1;
    }
  }
  // Birlestirici isaret (NFD ayrik aksan) taban harfin isaretine uyar: sinir isaretin ortasina dusmez.
  for (let i = 1; i < chars.length; i++) {
    if (/^\p{M}$/u.test(chars[i])) marked[i] = marked[i - 1];
  }
  const parts = [];
  chars.forEach((ch, i) => {
    const last = parts[parts.length - 1];
    if (last && last.match === marked[i]) last.text += ch;
    else parts.push({ text: ch, match: marked[i] });
  });
  return parts;
}

// Uzun govdede ilk eslesmenin cevresini gosterir (basta/sonda "…").
export function snippet(text, query, max = 90) {
  const source = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
  const chars = Array.from(source);
  if (chars.length <= max) return source;
  const parts = highlightParts(source, query);
  let first = 0;
  let seen = 0;
  for (const p of parts) {
    if (p.match) {
      first = seen;
      break;
    }
    seen += Array.from(p.text).length;
  }
  let start = Math.max(0, first - Math.floor(max / 3));
  const end = Math.min(chars.length, start + max);
  start = Math.max(0, end - max);
  return `${start > 0 ? '…' : ''}${chars.slice(start, end).join('')}${end < chars.length ? '…' : ''}`;
}

// Sonuc listesine yeni sayfa eklenir; ayni id ikinci kez girmez, sira korunur (yeniden eskiye).
export function mergeResults(prev, next) {
  const base = Array.isArray(prev) ? prev.filter(Boolean) : [];
  const seen = new Set(base.map((m) => m.id));
  const out = [...base];
  for (const m of Array.isArray(next) ? next : []) {
    if (m && !seen.has(m.id)) {
      seen.add(m.id);
      out.push(m);
    }
  }
  return out;
}

// Sunucu yaniti { results, truncated, nextBefore } ya da bozuksa guvenli bos deger.
export function normalizeResponse(res) {
  const results = res && Array.isArray(res.results) ? res.results.filter((m) => m && typeof m === 'object') : [];
  return {
    results,
    truncated: Boolean(res && res.truncated === true),
    nextBefore: res && Number.isInteger(res.nextBefore) ? res.nextBefore : null,
  };
}

// Arama/around istegi parametreleri (api.js bunlari sorguya cevirir).
export function conversationParams(conversation) {
  if (!conversation) return null;
  return conversation.type === 'group' ? { withGroup: conversation.id } : { withUser: conversation.id };
}

// Gec gelen yanit: oturum, sohbet ve istek sirasi hala ayniysa uygulanir.
export function shouldApplySearch(start, now) {
  return Boolean(start && now) && sameSession(start.identity, now.identity) && start.key === now.key && start.seq === now.seq;
}

// Sonuca tiklaninca: mesaj yuklu listede varsa dogrudan kaydir, yoksa around cek.
export function isLoaded(list, id) {
  return Array.isArray(list) && list.some((m) => m && m.id === id);
}

// around yaniti: bilesen takili, istek sirasi ayni (sohbet degisince ya da yeni tiklamada sira artar)
// ve oturum ayni ise uygulanir. Sohbet degisimi de sirayi artirdigi icin ayrica anahtar karsilastirilmaz.
export function shouldApplyAround({ mounted, startSeq, currentSeq, startIdentity, currentIdentity }) {
  return Boolean(mounted) && startSeq === currentSeq && sameSession(startIdentity, currentIdentity);
}

// Kalici durum bolgesinin metni (ekran okuyucu icin ayni oge, icerigi degisir).
export function statusText({ state, count, truncated, hasMore }) {
  if (state === 'loading') return 'Aranıyor…';
  if (state !== 'done') return '';
  if (count === 0) return truncated ? `${EMPTY_TEXT} ${TRUNCATED_TEXT}` : EMPTY_TEXT;
  return `${count}${hasMore ? '+' : ''} sonuç`;
}
