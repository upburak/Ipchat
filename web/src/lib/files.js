// Dosya gonderimi icin saf yardimcilar. Hicbiri firlatmaz: bozuk girdi
// bos/guvenli bir sonuca doner (arayuz bir mesaj kartinda cokmesin).

export const MAX_UPLOAD_BYTES = 26214400; // 25 MB (sunucudaki sinirla ayni)
export const PROGRAM_NOTE = 'Program dosyası: tanıdığın biri göndermediyse açma.';
// Birden cok dosya secilince unlem isaretinin baloncugu (tasarim §7.7, kelimesi kelimesine).
export const QUEUE_HINT = 'Birden fazla dosya seçtin; dosyalar sırayla gönderilir. İptal yalnızca gönderilen dosyayı durdurur.';
const TOO_BIG = 'Dosya çok büyük (en çok 25 MB)';

const EXT_KINDS = {
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'avif', 'heic'],
  pdf: ['pdf'],
  word: ['doc', 'docx', 'odt', 'rtf'],
  excel: ['xls', 'xlsx', 'ods', 'csv'],
  powerpoint: ['ppt', 'pptx', 'odp'],
  text: ['txt', 'md', 'log'],
  archive: ['zip', 'rar', '7z', 'tar', 'gz'],
  audio: ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'],
  video: ['mp4', 'mov', 'avi', 'mkv', 'webm', 'wmv'],
  program: ['exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'ps1', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'jar', 'lnk', 'reg'],
};
const KIND_BY_EXT = new Map();
for (const [kind, exts] of Object.entries(EXT_KINDS)) for (const e of exts) KIND_BY_EXT.set(e, kind);

const KIND_BY_MIME = new Map(Object.entries({
  'application/pdf': 'pdf',
  'application/msword': 'word',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'word',
  'application/vnd.ms-excel': 'excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'excel',
  'application/vnd.ms-powerpoint': 'powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'powerpoint',
  'text/plain': 'text',
  'application/zip': 'archive',
  'application/x-rar-compressed': 'archive',
  'application/x-7z-compressed': 'archive',
  'application/gzip': 'archive',
  'application/x-tar': 'archive',
}));

// Son uzanti (kucuk harf). Uzanti yoksa '' ('.gitignore' ve 'dosya.' uzantisiz).
// Adin sonundaki bosluk ve noktalar atilir: Windows 'a.exe ' ve 'a.exe.' dosyasini
// 'a.exe' olarak acar.
function extOf(name) {
  if (typeof name !== 'string') return '';
  const tail = name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
  const base = tail.replace(/[ .]+$/, '');
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

function kindFromMime(mime) {
  if (typeof mime !== 'string') return 'other';
  const m = mime.split(';')[0].trim().toLowerCase();
  if (KIND_BY_MIME.has(m)) return KIND_BY_MIME.get(m);
  if (m.startsWith('image/')) return 'image';
  if (m.startsWith('audio/')) return 'audio';
  if (m.startsWith('video/')) return 'video';
  return 'other';
}

export function fileKind(name, mime) {
  const fromExt = KIND_BY_EXT.get(extOf(name));
  return fromExt || kindFromMime(mime);
}

export function fileExtLabel(name) {
  return extOf(name).slice(0, 4).toUpperCase();
}

export function isProgramKind(kind) {
  return kind === 'program';
}

export function formatSize(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${Math.floor(bytes)} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let i = 0;
  while (Math.round(value * 10) / 10 >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  const rounded = Math.round(value * 10) / 10;
  return `${String(rounded).replace('.', ',')} ${units[i]}`;
}

export function percent(loaded, total) {
  if (!Number.isFinite(loaded) || !Number.isFinite(total)) return 0;
  if (!(total > 0) || !(loaded > 0)) return 0;
  return Math.min(100, Math.round((loaded / total) * 100));
}

export function checkFile(file) {
  const size = file && typeof file.size === 'number' ? file.size : 0;
  if (size > MAX_UPLOAD_BYTES) return { ok: false, error: TOO_BIG };
  return { ok: true };
}

// Sunucunun verdigi yukleme adresi mi? Baska kullanicinin gonderdigi file_url
// dogrudan href/src olur; disari giden (https:, //, javascript:) ya da yol atlatan
// adres asla baglanti yapilmaz. Bugunku sunucu: 32 kucuk hex + istege bagli
// [A-Za-z0-9]{1,10} uzanti (server/src/uploads.js). Eski surumler (1b86a8f oncesi)
// uzantiyi dogrudan path.extname'den aliyordu: Unicode harf/rakam, '_' ve '-'
// iceren tek parca uzanti da kabul edilir (bosluk, nokta, %, /, \, ?, # asla).
const OWN_UPLOAD = /^\/uploads\/[0-9a-f]{32}(?:\.[A-Za-z0-9]{1,10})?$/;
const LEGACY_UPLOAD = /^\/uploads\/[0-9a-f]{32}\.[\p{L}\p{N}_-]{1,16}$/u;

export function isOwnUploadUrl(url) {
  if (typeof url !== 'string') return false;
  return OWN_UPLOAD.test(url) || LEGACY_UPLOAD.test(url);
}

// Yalnizca BUGUNKU sunucu bicimi (server/src/uploads.js UPLOAD_URL ile ayni). Sunucu
// message:send'de baska bicimi reddeder; iletme bu yuzden eski bicimde sunulmaz.
export function isCurrentUploadUrl(url) {
  return typeof url === 'string' && OWN_UPLOAD.test(url);
}
