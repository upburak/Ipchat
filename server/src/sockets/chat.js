import { db } from '../db.js';
import { isUploadUrl, uploadFileSize } from '../uploads.js';
import { isCleanedFile } from '../cleanup.js';
import { parseReplyToId, findReplyTarget, previewFor, REPLY_NOT_FOUND } from '../reply.js';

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
    // Temizlenmiş (silinmiş ya da silinmek üzere) dosya yeniden iletilemez: bozuk kart üretmesin, silme tutarlı kalsın.
    if (fileUrl && isCleanedFile(fileUrl)) return ack?.({ error: 'Bu dosya temizlendi, gönderilemez' });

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

    // Yanıt: hedef aynı konuşmada, kind='message' ve göndericinin görebildiği olmalı; yoksa mesaj HİÇ gitmez.
    const parsed = parseReplyToId(payload?.replyToId);
    if (parsed.invalid) return ack?.({ error: REPLY_NOT_FOUND });
    if (parsed.id !== null && !findReplyTarget(socket.userId, recipientType, rid, parsed.id)) {
      return ack?.({ error: REPLY_NOT_FOUND });
    }

    // Boyut istemciden alınmaz (payload.fileSize yok sayılır): yalnızca yükleme klasöründeki dosyadan okunur.
    const fileSize = uploadFileSize(fileUrl);

    const info = db
      .prepare(
        `INSERT INTO messages (sender_id, recipient_type, recipient_id, body, file_url, file_name, file_type, file_size, reply_to_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(socket.userId, recipientType, rid, body ?? null, fileUrl ?? null, fileName ?? null, fileType ?? null, fileSize, parsed.id);

    const message = db.prepare('SELECT * FROM messages WHERE id = ?').get(info.lastInsertRowid);

    // Önizleme izleyici başınadır. Yanıtlı grup mesajı her üyeye kendi odasından, kendi sınırıyla hesaplanıp gider
    // (sonradan eklenen üyeye asıl mesaj görünmez). Yanıtsız mesajlar eski yayın yolunu kullanır.
    if (recipientType === 'user') {
      io.to(`user:${rid}`).emit('message:new', previewFor(message, rid));
      io.to(`user:${socket.userId}`).emit('message:new', previewFor(message, socket.userId));
    } else if (message.reply_to_id !== null) {
      const members = db.prepare('SELECT user_id FROM group_members WHERE group_id = ?').all(rid);
      for (const { user_id } of members) io.to(`user:${user_id}`).emit('message:new', previewFor(message, user_id));
    } else {
      io.to(`group:${rid}`).emit('message:new', message);
    }

    ack?.({ message: previewFor(message, socket.userId) });
  });
}
