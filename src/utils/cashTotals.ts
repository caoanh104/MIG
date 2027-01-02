/**
 * Tiền thật vào / ra cho các thẻ tổng ở màn Tài chính. Không phải phiếu nào cũng là tiền:
 * - Quyết toán tạm ứng (Nợ chi phí / Có 141): tiền đã ra từ phiếu chi tạm ứng, cộng nữa là tính hai lần.
 * - Chuyển tiền giữa quỹ và ngân hàng, hoặc giữa hai ngân hàng (Nợ 11x / Có 11x): tiền vẫn của công ty.
 * - Bù trừ công nợ: không có tiền.
 * - Thu hoàn tạm ứng thừa (Nợ 1111 / Có 141) là tiền vào, nằm trong erp_finance_entries chứ không ở phiếu thu khách.
 * Phiếu cũ chưa định khoản vẫn tính theo số tiền như trước.
 */
import { isAdvanceRefundEntry } from '../accounting/bankLedger';
import { isCashAccount } from '../accounting/generalLedger';
import { isOperatingExpense } from '../accounting/posting';
import { isBookedExpense, isConfirmedReceipt, type ReceiptStatus } from './financeReceipt';

const OFFSET = 'Bù trừ công nợ';

export interface CashEntry {
  id?: string;
  kind?: string;
  voucherKind?: string;
  status?: string;
  amount?: number;
  method?: string;
  debitAccount?: string;
  creditAccount?: string;
}

/** Phiếu chi có làm tiền ra khỏi công ty không. */
export function isCashOut(entry: CashEntry): boolean {
  if (entry.method === OFFSET) return false;
  const credit = (entry.creditAccount || '').trim();
  if (!credit) return true;
  return isCashAccount(credit) && !isCashAccount((entry.debitAccount || '').trim());
}

export interface CashTotals {
  cashIn: number;
  cashInCount: number;
  cashOut: number;
  cashOutCount: number;
  net: number;
  /** Phiếu chi đã ghi nhận nhưng không phải tiền ra (quyết toán tạm ứng, chuyển nội bộ, bù trừ). */
  nonCash: number;
}

export function cashTotals(
  receipts: readonly (ReceiptStatus & { amount?: number; paymentType?: string; method?: string })[],
  entries: readonly CashEntry[]
): CashTotals {
  const out: CashTotals = { cashIn: 0, cashInCount: 0, cashOut: 0, cashOutCount: 0, net: 0, nonCash: 0 };
  for (const receipt of receipts) {
    if (!isConfirmedReceipt(receipt) || receipt.method === OFFSET) continue;
    const amount = Number(receipt.amount) || 0;
    // Phiếu hoàn tiền cho khách là tiền ra: trừ khỏi tổng thu.
    out.cashIn += receipt.paymentType === 'REFUND' ? -Math.abs(amount) : amount;
    out.cashInCount += 1;
  }
  for (const entry of entries) {
    const amount = Number(entry.amount) || 0;
    if (isAdvanceRefundEntry(entry)) {
      if (entry.status !== 'APPROVED' && entry.status !== 'PAID') continue;
      out.cashIn += amount;
      out.cashInCount += 1;
      continue;
    }
    if (!isOperatingExpense(entry) || !isBookedExpense(entry)) continue;
    if (isCashOut(entry)) {
      out.cashOut += amount;
      out.cashOutCount += 1;
    } else out.nonCash += amount;
  }
  out.net = out.cashIn - out.cashOut;
  return out;
}
