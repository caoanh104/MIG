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
      /** true: phiếu đã cộng từ trước, không cộng thêm. `payment` khác null khi phải đưa phiếu về đúng trạng thái đã xác nhận. */
      already: boolean;
      payment: Doc | null;
      contract: Doc | null;
      posting: Doc | null;
      /** Việc phụ chưa làm được (số hóa đơn chưa chép sang hợp đồng); tiền không bị ảnh hưởng. */
      warning?: string;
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

function confirmedFields(by: string, byUid: string, at: string, now: string): Doc {
  return {
    accountingStatus: 'CONFIRMED_BY_ACCOUNTING',
    status: 'CONFIRMED',
    confirmedByAccountant: by,
    confirmedByAccounting: by,
    confirmedByUid: byUid,
    confirmedAt: new Date(at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
    updatedAt: now
  };
}

function requestOf(contract: Doc | null, requestId: string): Doc | null {
  const list = contract?.paymentRequests;
  if (!requestId || !Array.isArray(list)) return null;
  return (list.find((item) => isMap(item) && item.id === requestId) as Doc | undefined) || null;
}

/**
 * Đợt thanh toán nhận số hóa đơn của phiếu. Phiếu đã cộng tiền thì theo hợp đồng và đợt ghi trong dấu lúc cộng,
 * vì các trường này trên phiếu có thể đã bị đổi. '' là không chép vào đâu.
 */
function invoiceTarget(payment: Doc, contract: Doc | null, mark: Doc | null): string {
  if (!contract) return '';
  if (mark) return str(mark.contractId) === str(contract.id) ? str(mark.paymentRequestId) : '';
  const own = str(payment.contractId) || contractCodeKey(contract.code) === contractCodeKey(payment.contractCode);
  return own ? str(payment.paymentRequestId) : '';
}

function withInvoice(contract: Doc, requestId: string, patch: Doc): Doc[] | null {
  if (!requestOf(contract, requestId)) return null;
  return (contract.paymentRequests as unknown[]).map((item) => (isMap(item) && item.id === requestId ? { ...item, ...patch } : item)) as Doc[];
}

/** Những gì người xác nhận đang thấy trên phiếu. Chỉ dùng để so, không dùng để tính. */
export const SEEN_FIELDS = ['contractId', 'contractCode', 'paymentType', 'paymentRequestId'] as const;

function seenIssue(seen: unknown, payment: Doc): ReceiptPlan | null {
  if (!isMap(seen)) return fail('invalid-argument', 'Thiếu nội dung phiếu đang xem. Tải lại trang rồi thử lại.');
  const changed = num(seen.amount) !== num(payment.amount) || SEEN_FIELDS.some((key) => str(seen[key]) !== str(payment[key]));
  return changed
    ? fail('failed-precondition', 'Phiếu thu vừa được sửa hợp đồng, số tiền hoặc loại phiếu. Tải lại trang, kiểm tra rồi xác nhận lại.')
    : null;
}

const PAYMENT_VIEW = ['accountingStatus', 'status', 'confirmedByAccountant', 'confirmedByAccounting', 'confirmedAt', 'invoiceNumber', 'invoiceDate', 'updatedAt'];
const CONTRACT_VIEW = ['paidAmount', 'remainingAmount', 'status', 'liquidation', 'paymentRequests', 'updatedAt'];

/** Trạng thái thật sau giao dịch để màn hình chép lại: chỉ các trường thu tiền. */
export function receiptView(doc: Doc | null, patch: Doc | null, kind: 'payment' | 'contract'): Doc | null {
  if (!doc) return null;
  const now: Doc = { ...doc, ...(patch || {}) };
  return Object.fromEntries((kind === 'payment' ? PAYMENT_VIEW : CONTRACT_VIEW).filter((key) => now[key] !== undefined).map((key) => [key, now[key]]));
}

/** Số hợp đồng để so: bỏ khoảng trắng đầu cuối, gộp khoảng trắng liền nhau. Số cũ gõ thừa dấu cách vẫn là cùng một số. */
export function contractCodeKey(code: unknown): string {
  return str(code).replace(/\s+/g, ' ');
}

/** Hợp đồng cùng số, cùng pháp nhân với phiếu: bỏ khoảng trắng thừa, thiếu pháp nhân là MIG. Giao diện dùng chung hàm này. */
export function sameCodeContracts<T extends { code?: unknown; entity?: unknown }>(
  contracts: readonly T[],
  payment: { contractCode?: unknown; entity?: unknown }
): T[] {
  const code = contractCodeKey(payment.contractCode);
  const entity = str(payment.entity) || 'MIG';
  return code ? contracts.filter((item) => contractCodeKey(item.code) === code && (str(item.entity) || 'MIG') === entity) : [];
}

/**
 * Các cách viết của số hợp đồng để tra bằng truy vấn khớp chính xác. Hợp đồng lưu số theo cách viết khác
 * (thừa dấu cách ở chỗ khác) thì truy vấn không thấy; khi đó máy chủ đọc thêm hợp đồng người xác nhận đang xem.
 */
export function contractCodeVariants(code: string): string[] {
  return [...new Set([code, code.trim(), contractCodeKey(code)])].filter(Boolean);
}

/**
 * Phiếu cũ không có contractId, chỉ ghi số hợp đồng. `sameCode` là mọi hợp đồng cùng số máy chủ tra được.
 * Chỉ nhận khi trong pháp nhân của phiếu có đúng một hợp đồng mang số đó, và đó là hợp đồng người xác nhận đang xem.
 */
export function legacyContract(payment: Doc, sameCode: readonly Doc[], shownId: unknown): { contract: Doc | null; issue: string } {
  const code = str(payment.contractCode);
  if (str(payment.contractId) || !code) return { contract: null, issue: '' };
  const own = sameCodeContracts(sameCode, payment);
  if (own.length > 1) {
    return { contract: null, issue: `${entityOf(payment)} có ${own.length} hợp đồng cùng số ${code}. Gắn phiếu vào đúng hợp đồng trước rồi xác nhận.` };
  }
  if (own.length === 0) return { contract: null, issue: `Không tìm thấy hợp đồng ${code} của ${entityOf(payment)}. Gắn phiếu vào đúng hợp đồng trước rồi xác nhận.` };
  if (str(own[0].id) !== str(shownId)) {
    return { contract: null, issue: `Hợp đồng ${code} đang xem không phải hợp đồng trên máy chủ. Tải lại trang rồi thử lại.` };
  }
  return { contract: own[0], issue: '' };
}

export interface ReceiptInput {
  action: unknown;
  /** Lý do không xác định được hợp đồng của phiếu cũ (legacyContract). */
  contractIssue?: string;
  seen?: unknown;
  invoiceNumber?: unknown;
  invoiceDate?: unknown;
}

/**
 * `payment` có `id`. `contract` null khi không tìm thấy. `mark`: dấu đã cộng tiền của phiếu này, null nếu chưa cộng.
 * Kết quả chỉ gồm các trường cần cập nhật; hợp đồng cũ thiếu trường khác không ảnh hưởng.
 */
export function planReceipt(
  w: Who,
  input: ReceiptInput,
  payment: Doc | null,
  contract: Doc | null,
  mark: Doc | null,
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
  // Phiếu đã cộng thì hợp đồng lấy theo dấu, không xét lại các trường có thể đã đổi trên phiếu.
  if (!mark && contract && entityOf(contract) !== entity) {
    return fail('failed-precondition', `Phiếu thu của ${entity} nhưng hợp đồng của ${entityOf(contract)}. Kiểm tra lại hợp đồng trên phiếu.`);
  }
  const requestId = str(payment.paymentRequestId);

  if (input.action === 'INVOICE') {
    const target = invoiceTarget(payment, contract, mark);
    const paymentRequests = target && contract ? withInvoice(contract, target, { invoiceNumber: str(payment.invoiceNumber) }) : null;
    return {
      ok: true,
      already: false,
      payment: null,
      contract: paymentRequests ? { paymentRequests, updatedAt: now } : null,
      posting: null,
      // Phiếu đã cộng tiền thì xét theo đợt ghi trong dấu; dấu không có đợt nào thì không có gì để chép.
      ...((mark ? str(mark.paymentRequestId) : requestId) && !paymentRequests
        ? { warning: `Số hóa đơn đã lưu trên phiếu nhưng chưa chép sang đợt thanh toán của hợp đồng. ${input.contractIssue || 'Không thấy đợt thanh toán này trên hợp đồng.'}` }
        : {})
    };
  }

  const rejected = payment.accountingStatus === 'REJECTED' || payment.status === 'REJECTED';
  if (mark && rejected) {
    return fail('failed-precondition', 'Phiếu này đã cộng tiền vào hợp đồng nhưng đang ở trạng thái từ chối. Báo quản trị kiểm tra.');
  }
  if (rejected) return fail('failed-precondition', 'Phiếu thu đã bị từ chối, không xác nhận được.');
  if (payment.accountingStatus === 'CONFIRMED_BY_ACCOUNTING' || (!mark && isPosted(payment))) {
    return { ok: true, already: true, payment: null, contract: null, posting: null };
  }
  const storedInvoice = { number: str(payment.invoiceNumber), date: str(payment.invoiceDate) };
  // Khôi phục phiếu đã cộng: chỉ điền chỗ đang thiếu, không ghi đè số hóa đơn đã có.
  const pickInvoice = (typed: unknown, stored: string) => (typed === undefined || (mark && stored) ? stored : str(typed));
  const invoiceNumber = pickInvoice(input.invoiceNumber, storedInvoice.number);
  const invoiceDate = pickInvoice(input.invoiceDate, storedInvoice.date);
  // Chỉ kiểm số vừa nhập: số cũ quá dài không được chặn việc xác nhận hay khôi phục phiếu.
  if (
    (invoiceNumber !== storedInvoice.number && invoiceNumber.length > INVOICE_NUMBER_MAX) ||
    (invoiceDate !== storedInvoice.date && invoiceDate.length > INVOICE_DATE_MAX)
  ) {
    return fail('invalid-argument', 'Số hoặc ngày hóa đơn quá dài.');
  }
  if (mark) {
    // Tiền đã cộng mà phiếu bị ghi lại thành chờ: trả phiếu về đã xác nhận, giữ người và giờ của lần cộng.
    const at = str(mark.at) || now;
    // Đợt thanh toán đang trống số hóa đơn thì chép sang; không đụng số tiền đã cộng.
    const target = invoiceTarget(payment, contract, mark);
    const empty = target && !str(requestOf(contract, target)?.invoiceNumber);
    const paymentRequests = contract && target && empty && invoiceNumber ? withInvoice(contract, target, { invoiceNumber }) : null;
    return {
      ok: true,
      already: true,
      payment: { ...confirmedFields(str(mark.by), str(mark.byUid), at, now), invoiceNumber, invoiceDate },
      contract: paymentRequests ? { paymentRequests, updatedAt: now } : null,
      posting: null
    };
  }
  const issue = seenIssue(input.seen, payment);
  if (issue) return issue;
  if (input.contractIssue) return fail('failed-precondition', input.contractIssue);
  if (linked && !contract) return fail('not-found', 'Không tìm thấy hợp đồng của phiếu thu. Kiểm tra số hợp đồng trên phiếu.');
  const refund = payment.paymentType === 'REFUND';
  // Rules không khóa số hợp đồng, loại phiếu, đợt thanh toán trên phiếu chờ: tất cả phải đúng của hợp đồng sẽ được cộng tiền.
  // Phiếu cũ không có contractId thì hợp đồng do người xác nhận chỉ ra, nên số hợp đồng bắt buộc phải khớp.
  const codeMatches = contractCodeKey(contract?.code) === contractCodeKey(payment.contractCode);
  if (contract && !codeMatches && (!str(payment.contractId) || (str(contract.code) && str(payment.contractCode)))) {
    return fail('failed-precondition', `Phiếu ghi hợp đồng ${str(payment.contractCode)} nhưng đang gắn với hợp đồng ${str(contract.code)}. Kiểm tra lại phiếu thu.`);
  }
  const amount = num(payment.amount);
  if (!(amount > 0)) return fail('failed-precondition', 'Số tiền trên phiếu thu phải lớn hơn 0.');
  if (refund && !contract) return fail('failed-precondition', 'Phiếu hoàn tiền phải gắn với hợp đồng.');
  if (refund && amount > num(contract?.paidAmount)) {
    return fail('failed-precondition', 'Số tiền hoàn lớn hơn số đã thu của hợp đồng. Kiểm tra lại phiếu.');
  }
  // Màn hình hiện mã đề nghị, máy chủ đánh dấu theo id: hai thứ phải là cùng một đợt.
  const request = requestOf(contract, requestId);
  const requestCode = str(request?.code);
  if (requestId && (!request || (requestCode && str(payment.paymentRequestCode) && requestCode !== str(payment.paymentRequestCode)))) {
    return fail('failed-precondition', 'Đợt thanh toán trên phiếu không thuộc hợp đồng này. Kiểm tra lại phiếu thu.');
  }

  const by = whoName(w);
  const delta = refund ? -amount : amount;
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
    const paymentRequests = refund ? null : withInvoice(contract, requestId, { status: 'PAID', ...(invoiceNumber ? { invoiceNumber } : {}) });
    if (paymentRequests) contractFields.paymentRequests = paymentRequests;
  }
  return {
    ok: true,
    already: false,
    payment: {
      ...confirmedFields(by, w.uid, now, now),
      invoiceNumber,
      invoiceDate
    },
    contract: contractFields,
    posting: {
      paymentId: str(payment.id),
      contractId: contract ? str(contract.id) : '',
      // Đợt đã đánh dấu thu; phiếu hoàn không đánh dấu đợt nào.
      paymentRequestId: refund ? '' : requestId,
      entity,
      amount: delta,
      paidAmount: contractFields ? contractFields.paidAmount : null,
      by,
      byUid: w.uid,
      at: now
    }
  };
}
