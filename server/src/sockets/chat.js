import { db } from '../db.js';
import { isUploadUrl, uploadFileSize } from '../uploads.js';

export function registerChatHandlers(io, socket) {
  socket.on('message:send', (payload, ack) => {
    const { recipientType, recipientId } = payload || {};
    // Metin alanları yalnızca string olabilir; başka türdeki değer (true, dizi, nesne, sayı) yokmuş gibi sayılır.
    // Aksi halde SQLite bağlama hatası soket olayında yakalanmayan istisna olur ve sunucu çıkar.
    const text = (v) => (typeof v === 'string' ? v : null);
    const body = text(payload?.body);
    // Dosya alanları yalnızca fileUrl bu sunucunun yükleme biçimindeyse kullanılır; aksi hâlde
    // (https://…, //host, javascript:…) üçü de yokmuş gibi sayılır: alıcıda dış bağlantı olmaz.
    const ownFile = isUploadUrl(payload?.fileUrl);
    const fileUrl = ownFile ? payload.fileUrl : null;
    const fileName = ownFile ? text(payload?.fileName) : null;
    const fileType = ownFile ? text(payload?.fileType) : null;
    if (recipientType !== 'user' && recipientType !== 'group') {
      return ack?.({ error: 'Geçersiz alıcı türü' });
    }
    if (!body && !fileUrl) {
      return ack?.({ error: 'Boş mesaj gönderilemez' });
    }

    // Number(nesne) toString'i olmayan nesnede fırlatır; yalnızca sayı ve metin sayı sayılır.
    const rid = typeof recipientId === 'number' || typeof recipientId === 'string' ? Number(recipientId) : NaN;
    if (!Number.isInteger(rid)) return ack?.({ error: 'Geçersiz alıcı' });
    if (recipientType === 'user') {
      const target = db.prepare("SELECT 1 FROM users WHERE id = ? AND status = 'active'").get(rid);
      if (!target) return ack?.({ error: 'Alıcı bulunamadı' });
    } else {
      const member = db.prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?').get(rid, socket.userId);
      if (!member) return ack?.({ error: 'Bu grubun üyesi değilsin' });
    }

    // Boyut istemciden alınmaz (payload.fileSize yok sayılır): yalnızca yükleme klasöründeki dosyadan okunur.
    const fileSize = uploadFileSize(fileUrl);

    const info = db
      .prepare(
        `INSERT INTO messages (sender_id, recipient_type, recipient_id, body, file_url, file_name, file_type, file_size)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(socket.userId, recipientType, rid, body ?? null, fileUrl ?? null, fileName ?? null, fileType ?? null, fileSize);

    const message = db.prepare('SELECT * FROM messages WHERE id = ?').get(info.lastInsertRowid);

    if (recipientType === 'user') {
      io.to(`user:${rid}`).emit('message:new', message);
      io.to(`user:${socket.userId}`).emit('message:new', message);
    } else {
      io.to(`group:${rid}`).emit('message:new', message);
    }

    ack?.({ message });
  });
}
