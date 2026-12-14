import { test } from 'node:test';
import assert from 'node:assert/strict';
import { uploadFile } from '../src/lib/upload.js';

// Sahte XHR: gercek ag yok; testler olaylari elle tetikler.
class FakeXHR {
  static last = null;
  constructor() {
    FakeXHR.last = this;
    this.headers = {};
    this.upload = { onprogress: null };
    this.aborted = false;
    this.status = 0;
    this.responseText = '';
    this.onload = null;
    this.onerror = null;
    this.onabort = null;
  }
  open(method, url) { this.method = method; this.url = url; }
  setRequestHeader(k, v) { this.headers[k] = v; }
  send(body) { this.body = body; }
  abort() { this.aborted = true; if (this.onabort) this.onabort(); }
  respond(status, text) { this.status = status; this.responseText = text; this.onload(); }
}

const file = () => new Blob(['merhaba'], { type: 'text/plain' });
const start = (opts = {}) => uploadFile(file(), { url: 'http://s/api/upload', token: 'T', XHR: FakeXHR, ...opts });

test('reports real progress from upload.onprogress', () => {
  const seen = [];
  start({ onProgress: (p) => seen.push(p) }).promise.catch(() => {});
  FakeXHR.last.upload.onprogress({ lengthComputable: true, loaded: 10, total: 40 });
  FakeXHR.last.upload.onprogress({ lengthComputable: true, loaded: 40, total: 40 });
  assert.deepEqual(seen, [{ loaded: 10, total: 40 }, { loaded: 40, total: 40 }]);
});

test('onProgress with lengthComputable false is ignored', () => {
  const seen = [];
  start({ onProgress: (p) => seen.push(p) }).promise.catch(() => {});
  FakeXHR.last.upload.onprogress({ lengthComputable: false, loaded: 10, total: 0 });
  assert.deepEqual(seen, []);
});

test('resolves with the parsed server response', async () => {
  const { promise } = start();
  const body = { url: '/uploads/a.pdf', fileName: 'a.pdf', fileType: 'application/pdf', fileSize: 7 };
  FakeXHR.last.respond(200, JSON.stringify(body));
  assert.deepEqual(await promise, body);
});

test('sends the bearer token and a FormData body', () => {
  start().promise.catch(() => {});
  const x = FakeXHR.last;
  assert.equal(x.method, 'POST');
  assert.equal(x.url, 'http://s/api/upload');
  assert.equal(x.headers.Authorization, 'Bearer T');
  assert.ok(x.body instanceof FormData);
  assert.ok(x.body.get('file'));
});

test('no Authorization header without a token', () => {
  start({ token: undefined }).promise.catch(() => {});
  assert.equal('Authorization' in FakeXHR.last.headers, false);
});

test('maps 413 to the size message', async () => {
  const { promise } = start();
  FakeXHR.last.respond(413, JSON.stringify({ error: 'baska' }));
  await assert.rejects(promise, { message: 'Dosya çok büyük (en çok 25 MB)' });
});

test('413 "Klasör dolu" (kota) metni boyut mesajının yerine geçer', async () => {
  const { promise } = start();
  FakeXHR.last.respond(413, JSON.stringify({ error: 'Klasör dolu (kota: 1 GB)' }));
  await assert.rejects(promise, { message: 'Klasör dolu (kota: 1 GB)', status: 413 });
});

test('uses the server error text for other failures', async () => {
  const { promise } = start();
  FakeXHR.last.respond(400, JSON.stringify({ error: 'Dosya türü desteklenmiyor' }));
  await assert.rejects(promise, { message: 'Dosya türü desteklenmiyor' });
});

test('falls back to a generic message and keeps the status', async () => {
  const { promise } = start();
  FakeXHR.last.respond(500, '{}');
  await assert.rejects(promise, (e) => e.message === 'Yükleme tamamlanamadı, tekrar dene.' && e.status === 500);
});

test('maps a network error', async () => {
  const { promise } = start();
  FakeXHR.last.onerror();
  await assert.rejects(promise, { message: 'Bağlantı koptu, tekrar dene' });
});

test('abort() rejects with code ABORTED and calls xhr.abort', async () => {
  const { promise, abort } = start();
  abort();
  assert.equal(FakeXHR.last.aborted, true);
  await assert.rejects(promise, (e) => e instanceof Error && e.code === 'ABORTED');
});

test('abort() rejects even if the xhr never fires onabort', async () => {
  const { promise, abort } = start();
  FakeXHR.last.abort = () => { FakeXHR.last.aborted = true; };
  abort();
  await assert.rejects(promise, { code: 'ABORTED' });
});

test('abort() after completion changes nothing', async () => {
  const { promise, abort } = start();
  FakeXHR.last.respond(200, '{"url":"/u/a"}');
  const sonuc = await promise;
  abort();
  assert.equal(sonuc.url, '/u/a');
});

test('a non-json body is a failure not a crash', async () => {
  const { promise } = start();
  FakeXHR.last.respond(200, '<html>proxy hatasi</html>');
  await assert.rejects(promise, { message: 'Yükleme tamamlanamadı, tekrar dene.' });
  const b = start();
  FakeXHR.last.respond(502, 'Bad Gateway');
  await assert.rejects(b.promise, { message: 'Yükleme tamamlanamadı, tekrar dene.' });
});

test('a successful body that is not an object is a failure', async () => {
  const { promise } = start();
  FakeXHR.last.respond(200, 'null');
  await assert.rejects(promise, { message: 'Yükleme tamamlanamadı, tekrar dene.' });
});

test('a throwing onProgress never breaks the upload', async () => {
  const { promise } = start({ onProgress: () => { throw new Error('arayuz hatasi'); } });
  FakeXHR.last.upload.onprogress({ lengthComputable: true, loaded: 1, total: 2 });
  FakeXHR.last.respond(200, '{"url":"/uploads/a.pdf"}');
  assert.equal((await promise).url, '/uploads/a.pdf');
});

test('a 2xx body without a string url is a failure', async () => {
  for (const govde of ['[]', 'null', '{}', '{"url":5}', '{"url":null}', '{"fileName":"a"}', '"metin"', '7']) {
    const { promise } = start();
    FakeXHR.last.respond(200, govde);
    await assert.rejects(promise, (e) => e.message === 'Yükleme tamamlanamadı, tekrar dene.' && e.code === undefined, govde);
  }
});

test('a synchronous exception in send rejects with the generic message', async () => {
  class ThrowingSend extends FakeXHR { send() { throw new Error('NetworkError: ham tarayici metni'); } }
  const { promise } = uploadFile(file(), { url: 'http://s/api/upload', token: 'T', XHR: ThrowingSend });
  await assert.rejects(promise, (e) => e instanceof Error && e.message === 'Yükleme tamamlanamadı, tekrar dene.' && e.code === undefined);
});

test('a synchronous exception in open rejects with the generic message', async () => {
  class ThrowingOpen extends FakeXHR { open() { throw new Error('SyntaxError: gecersiz url'); } }
  const { promise } = uploadFile(file(), { url: 'http://s/api/upload', XHR: ThrowingOpen });
  await assert.rejects(promise, { message: 'Yükleme tamamlanamadı, tekrar dene.' });
});

test('progress events after settling are ignored', async () => {
  const seen = [];
  const { promise } = start({ onProgress: (p) => seen.push(p) });
  FakeXHR.last.respond(200, '{"url":"/u/a"}');
  await promise;
  FakeXHR.last.upload.onprogress({ lengthComputable: true, loaded: 1, total: 2 });
  assert.deepEqual(seen, []);
});

test('progress events after abort() are ignored', async () => {
  const seen = [];
  const { promise, abort } = start({ onProgress: (p) => seen.push(p) });
  abort();
  await assert.rejects(promise, { code: 'ABORTED' });
  FakeXHR.last.upload.onprogress({ lengthComputable: true, loaded: 1, total: 2 });
  assert.deepEqual(seen, []);
});

test('a response arriving after abort() does not settle a second time', async () => {
  const { promise, abort } = start();
  abort();
  await assert.rejects(promise, { code: 'ABORTED' });
  FakeXHR.last.respond(200, '{"url":"/u/a"}');
  FakeXHR.last.onerror();
  await assert.rejects(promise, { code: 'ABORTED' });
});

test('accept ve tooBigText: ortak klasör yüklemesi { file } yanıtını kabul eder, 413 metni özelleşir', async () => {
  const ok = start({ accept: (d) => Boolean(d.file) });
  FakeXHR.last.respond(200, JSON.stringify({ file: { id: 1 }, overwritten: false }));
  assert.deepEqual(await ok.promise, { file: { id: 1 }, overwritten: false });
  const big = start({ tooBigText: 'Dosya çok büyük (en çok 200 MB)' });
  FakeXHR.last.respond(413, '{}');
  await assert.rejects(big.promise, { message: 'Dosya çok büyük (en çok 200 MB)', status: 413 });
  const bad = start({ accept: (d) => Boolean(d.file) });
  FakeXHR.last.respond(200, JSON.stringify({ url: '/x' }));
  await assert.rejects(bad.promise, { status: 200 });
});
