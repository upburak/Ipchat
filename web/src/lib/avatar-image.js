// Secilen resmi tuvalde 256x256'ya merkezden kirpip JPEG'e cevirir (tasarim §3). Tarayici API'si
// kullanir (createImageBitmap, canvas); hesap kismi saf `avatarCrop`'tadir (profile.js, testli).
import { avatarCrop, flattenAlpha } from './profile.js';

const JPEG_QUALITY = 0.85;

export async function resizeAvatar(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file); // EXIF yonu varsayilan olarak uygulanir
  } catch {
    throw new Error('Resim okunamadı; başka bir resim dene');
  }
  try {
    const crop = avatarCrop(bitmap.width, bitmap.height);
    if (!crop) throw new Error('Resim okunamadı; başka bir resim dene');
    const canvas = document.createElement('canvas');
    canvas.width = crop.size;
    canvas.height = crop.size;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, crop.sx, crop.sy, crop.side, crop.side, 0, 0, crop.size, crop.size);
    // JPEG saydamlik tasimaz: seffaf PNG'ler siyah degil beyaz zeminde kalir.
    const image = ctx.getImageData(0, 0, crop.size, crop.size);
    flattenAlpha(image.data);
    ctx.putImageData(image, 0, 0);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
    if (!blob) throw new Error('Resim işlenemedi');
    return blob;
  } finally {
    if (typeof bitmap.close === 'function') bitmap.close();
  }
}
