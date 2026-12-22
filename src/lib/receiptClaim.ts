/** Giữ mã phiếu thu khi lập mới: đọc và ghi trong một giao dịch, không đè lên phiếu của hợp đồng khác. */
import { doc, getDocFromServer, runTransaction } from 'firebase/firestore';
import { db, sanitizeDocId } from './firebase';
import {
  alternateReceiptCode,
  mayRenameReceipt,
  receiptCodeCandidates,
  ReceiptError,
  receiptSlot,
  type ReceiptLike,
} from '../utils/receiptCode';

/**
 * Trả về mã dùng được. `saved` = phiếu đã được ghi luôn trong giao dịch (chỉ khi có `payloadFor`).
 * `warning` = đề nghị này đã có phiếu được Kế toán xác nhận, không ghi gì thêm.
 * Người không có quyền đọc phiếu ở mã đó thì dùng mã có hậu tố riêng của đề nghị.
 */
export async function claimReceiptCode(
  next: ReceiptLike,
  visible: readonly ReceiptLike[],
  payloadFor: ((code: string) => Record<string, unknown>) | null
): Promise<{ code: string; saved: boolean; warning?: string }> {
  for (const code of receiptCodeCandidates(next, visible)) {
    const ref = doc(db, 'erp_payments', code);
    let read = false;
    try {
      const slot = await runTransaction(db, async (tx) => {
        read = false;
        const snap = await tx.get(ref);
        read = true;
        const found = receiptSlot(code, snap.exists() ? (snap.data() as ReceiptLike) : null, next);
        if (payloadFor && (found === 'FREE' || found === 'OWN')) tx.set(ref, payloadFor(code), { merge: true });
        return found;
      });
      if (slot === 'CONFIRMED') {
        return { code, saved: true, warning: `Đề nghị này đã có phiếu thu ${code} được Kế toán xác nhận, không lập lại.` };
      }
      if (slot !== 'TAKEN') return { code, saved: Boolean(payloadFor) };
    } catch (error) {
      const hidden = !read && (error as { code?: string })?.code === 'permission-denied';
      if (!hidden) throw error;
      return { code: mayRenameReceipt(next) ? alternateReceiptCode(next) : code, saved: false };
    }
  }
  throw new ReceiptError(`Mã phiếu thu ${next.code || ''} đã dùng cho hợp đồng khác. Phiếu chưa được lưu, hãy bấm lập lại.`);
}

/** Đọc thẳng máy chủ xem phiếu của lần lập này đã được ghi chưa. */
export async function findSavedReceipt(payment: ReceiptLike, visible: readonly ReceiptLike[]): Promise<string | null> {
  const next = { ...payment, createKey: payment.createKey || payment.id };
  for (const code of receiptCodeCandidates(next, visible)) {
    const snap = await getDocFromServer(doc(db, 'erp_payments', code));
    if (!snap.exists()) continue;
    if (receiptSlot(code, snap.data() as ReceiptLike, next) !== 'TAKEN') return code;
  }
  return null;
}

/** Đọc thẳng máy chủ xem đề nghị thanh toán đã nằm trên hợp đồng chưa. */
export async function paymentRequestIsSaved(contractId: string, requestId: string): Promise<boolean> {
  const snap = await getDocFromServer(doc(db, 'erp_contracts', sanitizeDocId(contractId)));
  const requests = (snap.data()?.paymentRequests || []) as { id?: string }[];
  return requests.some((item) => item.id === requestId);
}
