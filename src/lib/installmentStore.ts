/** Ghi tiền và số hóa đơn vào hợp đồng trong giao dịch: đọc lại rồi chỉ đổi đúng phần của phiếu, không ghi lại từ màn hình. */
import { doc, runTransaction } from 'firebase/firestore';
import { db, sanitizeDocId, sanitizeErpPayload } from './firebase';
import type { ERPContract, ERPPayment } from '../types/erp';
import { invoiceContractFields, receiptChanged, receiptContractFields } from '../utils/installmentWrite';

export interface ReceiptWrite {
  /** Phiếu đã được người khác xác nhận trước đó: không cộng thêm. */
  already: boolean;
  payment: Partial<ERPPayment>;
  contract: Partial<ERPContract> | null;
}

/** `confirmed` dựng nội dung xác nhận từ phiếu vừa đọc, để không đè số hóa đơn người khác vừa nhập. */
export async function confirmReceiptDirect(
  seen: ERPPayment,
  contractId: string | undefined,
  confirmed: (live: ERPPayment) => Partial<ERPPayment>
): Promise<ReceiptWrite> {
  const payId = sanitizeDocId(seen.id);
  const payRef = doc(db, 'erp_payments', payId);
  const contractRef = contractId ? doc(db, 'erp_contracts', sanitizeDocId(contractId)) : null;
  return runTransaction(db, async (tx) => {
    const paySnap = await tx.get(payRef);
    const contractSnap = contractRef ? await tx.get(contractRef) : null;
    const stored = paySnap.exists() ? (paySnap.data() as Partial<ERPPayment>) : null;
    const contract = contractSnap?.exists() ? (contractSnap.data() as Partial<ERPContract>) : null;
    if (stored && (stored.accountingStatus === 'CONFIRMED_BY_ACCOUNTING' || stored.status === 'CONFIRMED')) {
      return { already: true, payment: stored, contract };
    }
    if (stored && [stored.accountingStatus, stored.status].some((item) => String(item) === 'REJECTED')) throw new Error('Phiếu thu đã bị từ chối, không xác nhận được. Tải lại trang.');
    if (stored && receiptChanged(stored as Record<string, unknown>, seen)) {
      throw new Error('Phiếu thu vừa được sửa hợp đồng, số tiền hoặc loại phiếu. Tải lại trang, kiểm tra rồi xác nhận lại.');
    }
    if (contractRef && !contract) throw new Error('Không tìm thấy hợp đồng của phiếu thu trên máy chủ. Tải lại trang rồi thử lại.');
    const live = { ...seen, ...(stored || {}) } as ERPPayment;
    const patch = confirmed(live);
    const extra = { id: payId, receiptCode: (stored as { receiptCode?: string } | null)?.receiptCode || seen.code };
    tx.set(payRef, sanitizeErpPayload({ ...(stored ? {} : seen), ...patch, ...extra }) as Record<string, unknown>, { merge: true });
    const fields = contract
      ? receiptContractFields(contract as Partial<ERPContract> & Record<string, unknown>, live, sanitizeErpPayload(patch.invoiceNumber || ''), new Date().toISOString())
      : null;
    if (contractRef && fields) tx.update(contractRef, fields as Record<string, never>);
    return { already: false, payment: { ...live, ...patch }, contract: fields as Partial<ERPContract> | null };
  });
}

/** Chép số hóa đơn sang đúng đợt thanh toán. null: hợp đồng không có đợt này. */
export async function saveInstallmentInvoice(contractId: string, requestId: string, invoiceNumber: string): Promise<Partial<ERPContract> | null> {
  const ref = doc(db, 'erp_contracts', sanitizeDocId(contractId));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const fields = invoiceContractFields(snap.data(), requestId, sanitizeErpPayload(invoiceNumber), new Date().toISOString());
    if (fields) tx.update(ref, fields as Record<string, never>);
    return fields as Partial<ERPContract> | null;
  });
}
