/**
 * Mã phiếu thu và số đề nghị thanh toán.
 * Mã phiếu thu là mã bản ghi erp_payments nên hai phiếu cùng mã sẽ đè lên nhau.
 * File này chỉ có phần tính toán; phần đọc ghi Firestore ở src/lib/receiptClaim.ts.
 */
import { vietnamYear } from './vietnamYear';

export interface ReceiptLike {
  id?: string;
  code?: string;
  contractId?: string;
  contractCode?: string;
  paymentRequestId?: string;
  paymentRequestCode?: string;
  createKey?: string;
  accountingStatus?: string;
  status?: string;
}

interface ContractLike {
  id: string;
  code?: string;
  paymentRequests?: { id: string; code?: string }[];
}

export const RECEIPT_CODE_MAX = 64;

/** Cùng quy tắc với sanitizeDocId trong src/lib/firebase.ts, cắt theo giới hạn mã phiếu thu. */
export function receiptDocId(code: string): string {
  return String(code || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, RECEIPT_CODE_MAX);
}

function sameContract(a: ReceiptLike, b: ReceiptLike): boolean {
  if (a.contractId && b.contractId) return a.contractId === b.contractId;
  return Boolean(a.contractCode) && a.contractCode === b.contractCode;
}

/** Mã riêng của một lần lập. Có phần ngẫu nhiên để hai người lập cùng lúc không trùng nhau. */
export function newAttemptId(prefix: 'pay' | 'pr'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Cùng một lần lập (bấm lại sau khi lỗi mạng), hoặc cùng một đề nghị của cùng hợp đồng. */
export function sameReceipt(stored: ReceiptLike, next: ReceiptLike): boolean {
  if (next.createKey && stored.createKey === next.createKey) return true;
  if (!next.paymentRequestId || !sameContract(stored, next)) return false;
  if (stored.paymentRequestId) return stored.paymentRequestId === next.paymentRequestId;
  return Boolean(stored.paymentRequestCode) && stored.paymentRequestCode === next.paymentRequestCode;
}

/** Phiếu đề nghị thu: phần mềm được tự đổi mã. Phiếu Kế toán lập có định khoản nối theo mã nên không tự đổi. */
export function mayRenameReceipt(next: ReceiptLike): boolean {
  return Boolean(next.paymentRequestId) || next.status === 'REQUESTED';
}

function confirmed(receipt: ReceiptLike): boolean {
  return receipt.accountingStatus === 'CONFIRMED_BY_ACCOUNTING' || receipt.status === 'CONFIRMED';
}

export type ReceiptSlot = 'FREE' | 'OWN' | 'CONFIRMED' | 'TAKEN';

/** Bản ghi đang có ở mã này: trống, của chính phiếu này, của phiếu này nhưng đã thu tiền, hay của phiếu khác. */
export function receiptSlot(docId: string, stored: ReceiptLike | null | undefined, next: ReceiptLike): ReceiptSlot {
  if (!stored) return 'FREE';
  // Phiếu nạp từ máy chủ có id trùng mã bản ghi: đây là cập nhật phiếu có sẵn.
  const own = receiptDocId(next.id || '') === docId || sameReceipt(stored, next);
  if (!own) return 'TAKEN';
  return confirmed(stored) ? 'CONFIRMED' : 'OWN';
}

function shortHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).toUpperCase().padStart(7, '0');
}

/** Mã thay thế: thêm hậu tố ngắn. Cùng một đề nghị luôn ra cùng mã nên lập lại không sinh phiếu thứ hai. */
export function alternateReceiptCode(next: ReceiptLike, attempt = 1): string {
  const suffix = `-${shortHash(`${next.contractId || next.contractCode || ''}|${next.paymentRequestId || next.createKey || next.id || ''}|${attempt}`)}`;
  return receiptDocId(next.code || '').slice(0, RECEIPT_CODE_MAX - suffix.length) + suffix;
}

/** Thứ tự mã sẽ thử: phiếu đã lập cho chính đề nghị này, mã gợi ý, rồi mã có hậu tố. */
export function receiptCodeCandidates(next: ReceiptLike, visible: readonly ReceiptLike[]): string[] {
  const base = receiptDocId(next.code || '');
  if (!mayRenameReceipt(next)) return [base];
  const own = visible.find((item) => sameReceipt(item, next));
  const codes = [own ? receiptDocId(own.id || own.code || '') : '', base, ...[1, 2, 3].map((n) => alternateReceiptCode(next, n))];
  return [...new Set(codes.filter(Boolean))];
}

/** Hợp đồng khác (hoặc đợt khác) đang dùng số đề nghị này, trong phạm vi người lập nhìn thấy. */
export function paymentRequestCodeOwner(
  code: string,
  requestId: string,
  contracts: readonly ContractLike[],
  payments: readonly ReceiptLike[]
): string | null {
  const wanted = receiptDocId(`PT-${code}`);
  for (const contract of contracts) {
    if ((contract.paymentRequests || []).some((item) => item.id !== requestId && receiptDocId(`PT-${item.code || ''}`) === wanted)) {
      return contract.code || contract.id;
    }
  }
  const receipt = payments.find((item) => item.paymentRequestId !== requestId && receiptDocId(item.id || item.code || '') === wanted);
  return receipt ? receipt.contractCode || receipt.contractId || 'khác' : null;
}

/** Số đề nghị gợi ý: tiếp theo số lớn nhất trong năm của pháp nhân, ví dụ ĐNTT-07/2027/MVN. */
export function nextPaymentRequestCode(
  entity: string,
  batch: number,
  contracts: readonly ContractLike[],
  payments: readonly ReceiptLike[],
  now: Date = new Date()
): string {
  const year = vietnamYear(now);
  const pattern = new RegExp(`^ĐNTT-0*(\\d{1,6})/${year}/${entity}$`);
  const used = [
    ...contracts.flatMap((contract) => (contract.paymentRequests || []).map((item) => item.code || '')),
    ...payments.map((item) => item.paymentRequestCode || '')
  ].map((code) => Number(pattern.exec(code.trim())?.[1] || 0));
  let number = Math.max(batch, ...used.map((value) => value + 1));
  const codeOf = (value: number) => `ĐNTT-${String(value).padStart(2, '0')}/${year}/${entity}`;
  while (paymentRequestCodeOwner(codeOf(number), '', contracts, payments)) number += 1;
  return codeOf(number);
}

/** Mã đề nghị thu lập ở mục Thanh toán, ví dụ DNTT-2027-201. */
export function nextCollectionCode(payments: readonly ReceiptLike[], now: Date = new Date()): string {
  const year = vietnamYear(now);
  const pattern = new RegExp(`^DNTT-${year}-(\\d{1,6})$`);
  const used = payments.map((item) => Number(pattern.exec(String(item.code || item.id || ''))?.[1] || 0));
  return `DNTT-${year}-${Math.max(payments.length + 201, ...used.map((value) => value + 1))}`;
}

/** Lỗi có câu tiếng Việt để hiện thẳng cho người dùng. */
export class ReceiptError extends Error {}

/** Máy chủ chắc chắn chưa ghi: bị từ chối quyền, dữ liệu không hợp lệ, hoặc phần mềm tự chặn trước khi ghi. */
export function isCertainlyNotSaved(error: unknown): boolean {
  if (error instanceof ReceiptError) return true;
  const text = `${(error as { code?: string })?.code || ''} ${error instanceof Error ? error.message : String(error)}`;
  return /permission[-_ ]denied|insufficient permissions|invalid[-_ ]argument/i.test(text);
}

export function receiptErrorMessage(error: unknown): string {
  if (error instanceof ReceiptError) return error.message;
  return isCertainlyNotSaved(error)
    ? 'Chưa lưu: tài khoản không có quyền hoặc dữ liệu không hợp lệ.'
    : 'Chưa chắc đã lưu được, có thể do mất mạng.';
}
