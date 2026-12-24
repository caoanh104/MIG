/** Giữ mã phiếu thu khi lập mới: đọc và ghi trong một giao dịch, không đè lên phiếu của hợp đồng khác. */
import { deleteField, doc, getDocFromServer, runTransaction } from 'firebase/firestore';
import { db, sanitizeDocId, sanitizeErpPayload } from './firebase';
import type { ContractPaymentRequest, ERPContract } from '../types/erp';
import {
  alternateReceiptCode,
  mayRenameReceipt,
  receiptCodeCandidates,
  receiptDocId,
  ReceiptError,
  receiptSlot,
  type ReceiptLike,
} from '../utils/receiptCode';

/**
 * Trả về mã dùng được. `saved` = phiếu đã được ghi luôn trong giao dịch (chỉ khi có `payloadFor`).
 * `warning` = đề nghị này đã có phiếu được Kế toán xác nhận, không ghi gì thêm.
 * Người không có quyền đọc phiếu thu nào thì dùng mã có hậu tố riêng của đề nghị.
 */
export async function claimReceiptCode(
  next: ReceiptLike,
  visible: readonly ReceiptLike[],
  payloadFor: ((code: string) => Record<string, unknown>) | null
): Promise<{ code: string; saved: boolean; warning?: string }> {
  let anyRead = false;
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
      anyRead = true;
      if (slot === 'CONFIRMED') {
        return { code, saved: true, warning: `Đề nghị này đã có phiếu thu ${code} được Kế toán xác nhận, không lập lại.` };
      }
      if (slot !== 'TAKEN') return { code, saved: Boolean(payloadFor) };
    } catch (error) {
      // Không được đọc mã này (phiếu của pháp nhân khác): thử mã tiếp theo.
      if (read || !isDenied(error)) throw error;
    }
  }
  // Không đọc được mã nào: tài khoản không có quyền xem phiếu thu nhưng vẫn được lập.
  if (!anyRead) return { code: mayRenameReceipt(next) ? alternateReceiptCode(next) : receiptDocId(next.code || ''), saved: false };
  throw new ReceiptError(`Mã phiếu thu ${next.code || ''} đã dùng cho hợp đồng khác. Phiếu chưa được lưu, hãy bấm lập lại.`);
}

function isDenied(error: unknown): boolean {
  return (error as { code?: string })?.code === 'permission-denied';
}

/** Đọc thẳng máy chủ xem phiếu của lần lập này đã được ghi chưa. Không đọc được mã nào thì báo lỗi, không đoán. */
export async function findSavedReceipt(payment: ReceiptLike, visible: readonly ReceiptLike[]): Promise<string | null> {
  const next = { ...payment, createKey: payment.createKey || payment.id };
  let anyRead = false;
  for (const code of receiptCodeCandidates(next, visible)) {
    try {
      const snap = await getDocFromServer(doc(db, 'erp_payments', code));
      anyRead = true;
      if (snap.exists() && receiptSlot(code, snap.data() as ReceiptLike, next) !== 'TAKEN') return code;
    } catch (error) {
      if (!isDenied(error)) throw error;
    }
  }
  if (!anyRead) throw new ReceiptError('Tài khoản không có quyền xem phiếu thu.');
  return null;
}

/**
 * Thêm một đề nghị vào hợp đồng trong giao dịch, chỉ đụng tới danh sách đề nghị.
 * Đã có đề nghị cùng id thì không ghi gì và trả về bản trên máy chủ.
 * Trả kèm hợp đồng vừa đọc để làm mới bản ký gửi khách.
 */
export async function appendPaymentRequest(contractId: string, request: ContractPaymentRequest): Promise<{ request: ContractPaymentRequest; contract: ERPContract }> {
  const ref = doc(db, 'erp_contracts', sanitizeDocId(contractId));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new ReceiptError('Không tìm thấy hợp đồng trên máy chủ.');
    const contract = { ...snap.data(), id: snap.id } as ERPContract;
    const stored = contract.paymentRequests || [];
    const existing = stored.find((item) => item.id === request.id);
    if (existing) return { request: existing, contract };
    const clean = JSON.parse(JSON.stringify(sanitizeErpPayload(request))) as ContractPaymentRequest;
    const changed = { paymentRequests: [...stored, clean], updatedAt: new Date().toISOString() };
    tx.update(ref, { ...changed, signToken: deleteField() });
    return { request: clean, contract: { ...contract, ...changed } };
  });
}

/** Đọc thẳng máy chủ xem đề nghị thanh toán đã nằm trên hợp đồng chưa. */
export async function paymentRequestIsSaved(contractId: string, requestId: string): Promise<boolean> {
  const snap = await getDocFromServer(doc(db, 'erp_contracts', sanitizeDocId(contractId)));
  const requests = (snap.data()?.paymentRequests || []) as { id?: string }[];
  return requests.some((item) => item.id === requestId);
}
