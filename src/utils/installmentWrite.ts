/**
 * Người ghi thẳng hợp đồng (Kế toán trưởng có pháp nhân cụ thể, Ban TGĐ, quản trị) xác nhận tiền và lưu số hóa đơn:
 * tính trên bản hợp đồng vừa đọc từ máy chủ, chỉ đổi đúng một đợt thanh toán. Hàm thuần.
 */
import type { ERPContract, ERPPayment } from '../types/erp';
import { contractTermsLocked } from './contractApprovalLock';

type Live = Partial<ERPContract> & Record<string, unknown>;
type Fields = Record<string, unknown>;

/**
 * Hợp đồng cũ có thể thiếu các trường này: chỉ điền chỗ thiếu, không ghi lại chỗ đã có.
 * Hợp đồng đã ký thì không điền: rules coi thêm trường nội dung là sửa hợp đồng đã ký và từ chối cả lượt thu tiền.
 */
function missingMirrors(live: Live): Fields {
  if (contractTermsLocked(live)) return {};
  const value = live.value ?? live.totalValue;
  const wanted: Fields = { customerName: live.partnerName, subtotal: live.subtotalValue ?? value, totalValue: value };
  return Object.fromEntries(Object.entries(wanted).filter(([key, item]) => live[key] === undefined && item !== undefined));
}

/** null: hợp đồng không có đợt này, không ghi gì. */
function withInstallment(live: Live, requestId: string | undefined, patch: Fields): unknown[] | null {
  const list = live.paymentRequests || [];
  if (!requestId || !list.some((item) => item.id === requestId)) return null;
  return list.map((item) => (item.id === requestId ? { ...item, ...patch } : item));
}

export function receiptContractFields(
  live: Live,
  payment: Pick<ERPPayment, 'amount' | 'paymentType' | 'paymentRequestId'>,
  invoiceNumber: string,
  now: string
): Fields {
  const value = Number(live.value ?? live.totalValue) || 0;
  const delta = payment.paymentType === 'REFUND' ? -Math.abs(payment.amount) : payment.amount;
  const paidAmount = Math.max(0, (Number(live.paidAmount) || 0) + delta);
  const paymentRequests = withInstallment(live, payment.paymentRequestId, {
    status: 'PAID',
    ...(invoiceNumber ? { invoiceNumber } : {})
  });
  return {
    ...missingMirrors(live),
    paidAmount,
    remainingAmount: Math.max(0, value - paidAmount),
    ...(value > 0 && paidAmount >= value ? { status: 'completed' } : {}),
    ...(paymentRequests ? { paymentRequests } : {}),
    updatedAt: now
  };
}

export function invoiceContractFields(live: Live, requestId: string | undefined, invoiceNumber: string, now: string): Fields | null {
  const paymentRequests = withInstallment(live, requestId, { invoiceNumber });
  return paymentRequests ? { ...missingMirrors(live), paymentRequests, updatedAt: now } : null;
}

const SEEN = ['amount', 'contractId', 'contractCode', 'paymentType', 'paymentRequestId'] as const;

/** Phiếu trên máy chủ khác phiếu đang xem thì không cộng tiền. Phiếu cũ thiếu trường thì bỏ qua trường đó. */
export function receiptChanged(live: Record<string, unknown>, seen: Partial<ERPPayment>): boolean {
  return SEEN.some((key) => live[key] !== undefined && live[key] !== null && String(live[key]) !== String(seen[key] ?? ''));
}

/** Câu báo khi không lưu được nghiệm thu, phụ lục, thanh lý. Lỗi quyền từ Firestore là chuỗi JSON, không đưa cho người dùng. */
export function contractPaperSaveError(error: unknown): string {
  const text = error instanceof Error ? error.message : '';
  if (/permission/i.test(text) || (error as { code?: string } | null)?.code === 'permission-denied') {
    return 'Chưa lưu: hồ sơ của bạn không được lập hoặc sửa giấy tờ của hợp đồng này. Nhờ Kinh doanh phụ trách hợp đồng lập, Kế toán trưởng duyệt.';
  }
  return text && !text.startsWith('{') ? text : 'Chưa lưu được. Kiểm tra mạng rồi thử lại.';
}
