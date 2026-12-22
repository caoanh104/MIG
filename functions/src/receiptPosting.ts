/**
 * Cộng tiền của phiếu thu vào hợp đồng (erp_payments → erp_contracts) qua hàm máy chủ postContractReceipt.
 *
 * Vì sao có hàm này: rules không cho kế toán có hồ sơ pháp nhân "ALL" ghi hợp đồng (chủ ý, vì họ không lập / sửa hợp đồng),
 * nên họ không thu tiền được. Hàm chỉ làm đúng việc thu tiền: máy chủ tự đọc phiếu thu và hợp đồng, tự tính số đã thu,
 * không nhận số tiền từ trình duyệt.
 *
 * Mỗi phiếu chỉ cộng một lần: phiếu đã xác nhận thì không cộng nữa, và mỗi lần cộng ghi một dấu ở RECEIPT_POSTING_COLLECTION
 * (không có khối match trong rules nên trình duyệt không đọc / xóa được dấu này).
 *
 * Lõi thuần, không phụ thuộc firebase-admin.
 */
import { entityOk, isActive, isBoard, whoName, type Doc, type Who } from './orderFlow';

export const PAYMENT_COLLECTION = 'erp_payments';
export const RECEIPT_POSTING_COLLECTION = 'erp_receipt_postings';
export const RECEIPT_ACTIONS = ['CONFIRM', 'INVOICE'] as const;
export type ReceiptAction = (typeof RECEIPT_ACTIONS)[number];

const FINANCE_DEPT = 'PHONG_TAI_CHINH_KE_TOAN';
const INVOICE_NUMBER_MAX = 64;
const INVOICE_DATE_MAX = 20;
const ENTITIES = ['MIG', 'MVN', 'MSG'];

type ErrorCode = 'invalid-argument' | 'permission-denied' | 'failed-precondition' | 'not-found';
export type ReceiptPlan =
  | {
      ok: true;
      /** true: phiếu đã cộng từ trước, không ghi gì thêm. */
      already: boolean;
      payment: Doc | null;
      contract: Doc | null;
      posting: Doc | null;
    }
  | { ok: false; code: ErrorCode; message: string };

const fail = (code: ErrorCode, message: string): ReceiptPlan => ({ ok: false, code, message });
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : 0;
  return Number.isFinite(n) ? n : 0;
};
const isMap = (v: unknown): v is Doc => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Bản ghi cũ thiếu pháp nhân là của MIG, như rules và giao diện. */
export function entityOf(doc: Doc | null | undefined): string {
  return str(doc?.entity) || 'MIG';
}

/**
 * Auth dùng chung nhiều ứng dụng: claim quản trị không đủ. Chỉ tin hồ sơ MIG đang lưu, có email trùng tài khoản đăng nhập.
 */
export function persistedWho(w: Who, email: string): Who {
  const own = str(w.actor?.email).toLowerCase();
  return { uid: w.uid, admin: false, actor: own !== '' && own === email.trim().toLowerCase() ? w.actor : null };
}

/** Đúng quyền xác nhận tiền đang có (rules cashProfile / canConfirmAccountingCash), chỉ tin hồ sơ đang lưu. */
export function canPostReceipt(w: Who): boolean {
  const p = w.actor || {};
  if (!isActive(w) || !['', 'STAFF'].includes(str(p.accountKind))) return false;
  if (isBoard(w)) return true;
  if (p.departmentCode !== FINANCE_DEPT) return false;
  return p.financeDuty === 'KE_TOAN_TRUONG' || p.canConfirmAccountingCash === true;
}

export function isPosted(payment: Doc): boolean {
  return payment.accountingStatus === 'CONFIRMED_BY_ACCOUNTING' || payment.status === 'CONFIRMED';
}

function withInvoice(contract: Doc, requestId: string, patch: Doc): Doc[] | null {
  const list = contract.paymentRequests;
  if (!requestId || !Array.isArray(list) || !list.some((item) => isMap(item) && item.id === requestId)) return null;
  return list.map((item) => (isMap(item) && item.id === requestId ? { ...item, ...patch } : item));
}

export interface ReceiptInput {
  action: unknown;
  invoiceNumber?: unknown;
  invoiceDate?: unknown;
}

/**
 * `payment` có `id`. `contract` null khi không tìm thấy. `posted`: đã có dấu cộng tiền của phiếu này.
 * Kết quả chỉ gồm các trường cần cập nhật; hợp đồng cũ thiếu trường khác không ảnh hưởng.
 */
export function planReceipt(
  w: Who,
  input: ReceiptInput,
  payment: Doc | null,
  contract: Doc | null,
  posted: boolean,
  now: string
): ReceiptPlan {
  if (!(RECEIPT_ACTIONS as readonly unknown[]).includes(input.action)) return fail('invalid-argument', 'Thao tác không hợp lệ.');
  if (!canPostReceipt(w)) {
    return fail('permission-denied', 'Chỉ Kế toán trưởng, Ban Tổng Giám đốc hoặc quản trị được xác nhận tiền về.');
  }
  if (!payment) return fail('not-found', 'Không tìm thấy phiếu thu. Tải lại trang rồi thử lại.');
  const entity = entityOf(payment);
  if (!ENTITIES.includes(entity)) return fail('failed-precondition', 'Phiếu thu chưa ghi đúng pháp nhân.');
  if (!entityOk(w, entity)) return fail('permission-denied', `Bạn không phụ trách phiếu thu của ${entity}.`);
  const linked = str(payment.contractId) || str(payment.contractCode);
  if (contract && entityOf(contract) !== entity) {
    return fail('failed-precondition', `Phiếu thu của ${entity} nhưng hợp đồng của ${entityOf(contract)}. Kiểm tra lại hợp đồng trên phiếu.`);
  }
  const requestId = str(payment.paymentRequestId);

  if (input.action === 'INVOICE') {
    const paymentRequests = contract ? withInvoice(contract, requestId, { invoiceNumber: str(payment.invoiceNumber) }) : null;
    return {
      ok: true,
      already: false,
      payment: null,
      contract: paymentRequests ? { paymentRequests, updatedAt: now } : null,
      posting: null
    };
  }

  if (posted || isPosted(payment)) return { ok: true, already: true, payment: null, contract: null, posting: null };
  if (payment.accountingStatus === 'REJECTED' || payment.status === 'REJECTED') {
    return fail('failed-precondition', 'Phiếu thu đã bị từ chối, không xác nhận được.');
  }
  if (linked && !contract) return fail('not-found', 'Không tìm thấy hợp đồng của phiếu thu.');
  const amount = num(payment.amount);
  if (!(amount > 0)) return fail('failed-precondition', 'Số tiền trên phiếu thu phải lớn hơn 0.');
  const invoiceNumber = input.invoiceNumber === undefined ? str(payment.invoiceNumber) : str(input.invoiceNumber);
  const invoiceDate = input.invoiceDate === undefined ? str(payment.invoiceDate) : str(input.invoiceDate);
  if (invoiceNumber.length > INVOICE_NUMBER_MAX || invoiceDate.length > INVOICE_DATE_MAX) {
    return fail('invalid-argument', 'Số hoặc ngày hóa đơn quá dài.');
  }

  const by = whoName(w);
  const delta = payment.paymentType === 'REFUND' ? -amount : amount;
  let contractFields: Doc | null = null;
  if (contract) {
    const value = num(contract.value) || num(contract.totalValue);
    const paidAmount = Math.max(0, num(contract.paidAmount) + delta);
    contractFields = { paidAmount, remainingAmount: Math.max(0, value - paidAmount), updatedAt: now };
    if (value > 0 && paidAmount >= value) contractFields.status = 'completed';
    if (isMap(contract.liquidation)) {
      contractFields.liquidation = {
        ...contract.liquidation,
        paidAmount,
        remainingAmount: Math.max(0, num(contract.liquidation.finalContractValue) - paidAmount)
      };
    }
    const paymentRequests = withInvoice(contract, requestId, { status: 'PAID', ...(invoiceNumber ? { invoiceNumber } : {}) });
    if (paymentRequests) contractFields.paymentRequests = paymentRequests;
  }
  return {
    ok: true,
    already: false,
    payment: {
      accountingStatus: 'CONFIRMED_BY_ACCOUNTING',
      status: 'CONFIRMED',
      confirmedByAccountant: by,
      confirmedByAccounting: by,
      confirmedByUid: w.uid,
      confirmedAt: new Date(now).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
      invoiceNumber,
      invoiceDate,
      updatedAt: now
    },
    contract: contractFields,
    posting: {
      paymentId: str(payment.id),
      contractId: contract ? str(contract.id) : '',
      entity,
      amount: delta,
      paidAmount: contractFields ? contractFields.paidAmount : null,
      by,
      byUid: w.uid,
      at: now
    }
  };
}
