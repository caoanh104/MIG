export interface ReceiptStatus {
  status?: string;
  accountingStatus?: string;
}

/** Phiếu đã vào thực thu. Phiếu seed cũ không có trạng thái vẫn được tính. */
export function isConfirmedReceipt(payment: ReceiptStatus): boolean {
  if (
    payment.accountingStatus === 'CONFIRMED_BY_ACCOUNTING' ||
    payment.status === 'CONFIRMED'
  ) {
    return true;
  }
  if (
    payment.accountingStatus === 'PENDING_ACCOUNTING' ||
    payment.accountingStatus === 'REJECTED' ||
    payment.status === 'REQUESTED' ||
    payment.status === 'OVERDUE' ||
    payment.status === 'REJECTED'
  ) {
    return false;
  }
  return !payment.status && !payment.accountingStatus;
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
