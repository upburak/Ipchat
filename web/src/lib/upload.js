// Ilerlemeli dosya yukleyici (XMLHttpRequest). fetch yukleme ilerlemesi vermez.
const TOO_BIG = 'Dosya çok büyük (en çok 25 MB)';
const FAILED = 'Yükleme tamamlanamadı, tekrar dene.';

function fail(message, extra) {
  return Object.assign(new Error(message), extra);
}

// accept: yanit gecerli mi (varsayilan: mesaj dosyasi yaniti { url }); tooBigText: 413 metni.
// Ortak klasor yuklemesi { file, overwritten } doner ve sinir 200 MB'tir, ikisini buradan ayarlar.
const hasUrl = (data) => typeof data.url === 'string';

export function uploadFile(file, { url, token, onProgress, XHR = XMLHttpRequest, accept = hasUrl, tooBigText = TOO_BIG } = {}) {
  const xhr = new XHR();
  let settled = false;
  let rejectOuter;

  const promise = new Promise((resolve, reject) => {
    rejectOuter = reject;
    const done = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };

    try {
      xhr.open('POST', url);
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    } catch {
      return done(reject, fail(FAILED));
    }

    xhr.upload.onprogress = (e) => {
      if (settled || !e || !e.lengthComputable || typeof onProgress !== 'function') return;
      try { onProgress({ loaded: e.loaded, total: e.total }); } catch { /* arayuz hatasi yuklemeyi bozmasin */ }
    };

    xhr.onload = () => {
      const status = xhr.status;
      let data = null;
      try { data = JSON.parse(xhr.responseText); } catch { /* govde JSON degil */ }
      const isObject = data && typeof data === 'object';
      if (status >= 200 && status < 300) {
        // Sunucu her basarili yuklemede { url, ... } doner; yoksa bu bizim sunucumuz degildir.
        if (isObject && !Array.isArray(data) && accept(data)) return done(resolve, data);
        return done(reject, fail(FAILED, { status }));
      }
      // Kota dolu da 413 doner; "dosya çok büyük" demek kullanıcıyı yanıltır.
      if (status === 413 && !(isObject && /^Klasör dolu/.test(data.error))) return done(reject, fail(tooBigText, { status }));
      const text = isObject && typeof data.error === 'string' && data.error ? data.error : FAILED;
      return done(reject, fail(text, { status }));
    };
    xhr.onerror = () => done(reject, fail('Bağlantı koptu, tekrar dene'));
    xhr.onabort = () => done(reject, fail('Yükleme iptal edildi', { code: 'ABORTED' }));

    try {
      const form = new FormData();
      form.append('file', file);
      xhr.send(form);
    } catch {
      done(reject, fail(FAILED));
    }
  });

  return {
    promise,
    abort() {
      if (settled) return;
      try { xhr.abort(); } catch { /* yoksay */ }
      // xhr onabort tetiklemese de belirsiz kalmasin.
      if (!settled) {
        settled = true;
        rejectOuter(fail('Yükleme iptal edildi', { code: 'ABORTED' }));
      }
    },
  };
}
