/** Chạy: tsx src/utils/cashTotals.test.ts — thẻ tổng thu, tổng chi khớp tiền thật ra vào quỹ. */
import assert from 'node:assert/strict';
import { cashTotals, isCashOut } from './cashTotals';

const chi = (amount: number, debitAccount: string, creditAccount: string, extra: Record<string, unknown> = {}) => ({
  id: `exp-${debitAccount}-${creditAccount}-${amount}`, voucherKind: 'PHIEU_CHI', status: 'APPROVED', amount, debitAccount, creditAccount, method: 'Tiền mặt', ...extra
});
const payout = chi(10_000_000, '141', '1111');
const settle = chi(8_000_000, '642', '141', { kind: 'ADVANCE_SETTLEMENT' });
const refund = { id: 'exp-advht-adv-1', kind: 'ADVANCE_REFUND', voucherKind: 'PHIEU_THU', status: 'APPROVED', amount: 2_000_000, debitAccount: '1111', creditAccount: '141' };

// Ứng 10 triệu, chi hết 8 triệu, nộp lại 2 triệu: quỹ giảm đúng 8 triệu.
const advance = cashTotals([], [payout, settle, refund]);
assert.deepEqual(advance, { cashIn: 2_000_000, cashInCount: 1, cashOut: 10_000_000, cashOutCount: 1, net: -8_000_000, nonCash: 8_000_000 });
// Ứng 10 triệu, chi 13 triệu, chi bổ sung 3 triệu: quỹ giảm 13 triệu.
assert.equal(cashTotals([], [payout, chi(13_000_000, '642', '141'), chi(3_000_000, '141', '11211')]).net, -13_000_000);

// Chuyển nội bộ, bù trừ không phải tiền ra; phiếu chờ, bị từ chối không tính; phiếu cũ chưa định khoản vẫn tính.
assert.equal(isCashOut(chi(1, '1111', '1121')), false);
assert.equal(isCashOut(chi(1, '11212', '11211')), false);
assert.equal(isCashOut(chi(1, '331', '131', { method: 'Bù trừ công nợ' })), false);
assert.equal(isCashOut({ amount: 1 }), true);
assert.equal(cashTotals([], [chi(5, '642', '1111', { status: 'PENDING' }), chi(7, '642', '1111', { status: 'REJECTED' }), { id: 'exp-1', amount: 9 }]).cashOut, 9);

// Phiếu thu: chỉ tính đã xác nhận, trừ hoàn tiền khách, bỏ bù trừ công nợ.
const totals = cashTotals(
  [
    { amount: 100, accountingStatus: 'CONFIRMED_BY_ACCOUNTING', method: 'Tiền mặt' },
    { amount: 30, accountingStatus: 'CONFIRMED_BY_ACCOUNTING', paymentType: 'REFUND' },
    { amount: 40, accountingStatus: 'CONFIRMED_BY_ACCOUNTING', method: 'Bù trừ công nợ' },
    { amount: 50, accountingStatus: 'PENDING_ACCOUNTING' }
  ],
  [{ ...refund, status: 'PENDING' }, { id: 'bank-catalogue-MIG', kind: 'BANK_CATALOGUE', amount: 0 }]
);
assert.equal(totals.cashIn, 70);
assert.equal(totals.cashInCount, 2);
assert.equal(totals.cashOut, 0);

console.log('cashTotals.test: ok');
