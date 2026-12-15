import { isOperatingExpense } from '../accounting/posting';

export interface ReceiptStatus {
  status?: string;
  accountingStatus?: string;
}

/**
 * Phiếu đã vào thực thu. Phiếu cũ không có trạng thái vẫn được tính.
 * accountingStatus là trạng thái có thẩm quyền: REJECTED hoặc chờ xác nhận
 * thắng status CONFIRMED mâu thuẫn.
 */
export function isConfirmedReceipt(payment: ReceiptStatus): boolean {
  if (
    payment.accountingStatus === 'REJECTED' ||
    payment.accountingStatus === 'PENDING_ACCOUNTING' ||
    payment.status === 'REJECTED' ||
    payment.status === 'REQUESTED' ||
    payment.status === 'OVERDUE'
  ) {
    return false;
  }
  if (
    payment.accountingStatus === 'CONFIRMED_BY_ACCOUNTING' ||
    payment.status === 'CONFIRMED'
  ) {
    return true;
  }
  return !payment.status && !payment.accountingStatus;
}

/** Phiếu chi đã được ghi nhận chi. Phiếu chờ duyệt hoặc bị từ chối không cộng vào tổng chi. */
export function isBookedExpense(expense: { status?: string }): boolean {
  return expense.status !== 'PENDING' && expense.status !== 'REJECTED';
}

/**
 * Chi phí vận hành đã duyệt. Phiếu thu (kể cả đã xác nhận), danh mục ngân hàng và hệ thống tài khoản không phải chi phí.
 */
export function operatingCostTotal(
  entries: readonly {
    id?: string;
    kind?: string;
    voucherKind?: string;
    status?: string;
    amount?: number;
    contractCode?: string;
  }[],
  contractCode?: string
): number {
  return entries.reduce((sum, entry) => {
    if (!isOperatingExpense(entry)) return sum;
    if (contractCode && entry.contractCode !== contractCode) return sum;
    if (entry.status !== 'APPROVED' && entry.status !== 'PAID') return sum;
    return sum + (Number(entry.amount) || 0);
  }, 0);
}

/** Đề nghị đã lập nhưng kế toán chưa xác nhận tiền về. */
export function isPendingAccountingReceipt(payment: ReceiptStatus): boolean {
  if (isConfirmedReceipt(payment)) return false;
  if (payment.accountingStatus === 'REJECTED' || payment.status === 'REJECTED') return false;
  return (
    payment.accountingStatus === 'PENDING_ACCOUNTING' ||
    payment.status === 'REQUESTED' ||
    payment.status === 'OVERDUE'
  );
}

// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
