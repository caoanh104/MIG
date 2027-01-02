/**
 * Thêm / gỡ tài liệu yêu cầu báo giá trên cơ hội trong một giao dịch: đọc danh sách mới nhất trên máy chủ,
 * chỉ đổi đúng trường productionRfqFiles. Tải tệp lớn mất vài phút; trong lúc đó Ban TGĐ có thể vừa duyệt cơ hội
 * hoặc người khác vừa đính tệp, ghi lại cả bản cũ đang mở thì mất các thay đổi đó.
 */
import { doc, runTransaction } from 'firebase/firestore';
import { changeRfqFiles, type ProductionRfqAttachment, type RfqFileChange } from '../utils/productionRfqFile';
import { db, sanitizeDocId, sanitizeErpPayload } from './firebase';

export async function saveProductionRfqFiles(leadId: string, change: RfqFileChange): Promise<ProductionRfqAttachment[]> {
  const ref = doc(db, 'erp_leads', sanitizeDocId(leadId));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Không tìm thấy cơ hội. Tải lại trang rồi thử lại.');
    const live = snap.data() as Record<string, unknown>;
    const files = changeRfqFiles({ id: leadId, productionRfqFiles: live.productionRfqFiles }, change);
    tx.update(ref, {
      productionRfqFiles: JSON.parse(JSON.stringify(sanitizeErpPayload(files))),
      // Cơ hội cũ thiếu tên đơn vị mà rules bắt buộc khi ghi: điền như upsertLead.
      ...(live.companyName ? {} : { companyName: String(live.customerName || live.title || 'Khách hàng B2B') }),
      updatedAt: new Date().toISOString()
    });
    return files;
  });
}
