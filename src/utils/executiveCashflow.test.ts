import assert from 'node:assert/strict';
import { quarterlyCashflow } from './executiveCashflow';

const contracts = [
  { signDate: '31/12/2026', value: 2_000_000_000 },
  { signDate: '2027-01-01', value: 500_000_000 },
  { signDate: '01/01/2020', value: 9_000_000_000 },
  { signDate: '', value: 7_000_000_000 }
];
const payments = [
  { date: '31/12/2026', amount: 800_000_000, accountingStatus: 'CONFIRMED_BY_ACCOUNTING' },
  { date: '31/12/2026', amount: 100_000_000, accountingStatus: 'CONFIRMED_BY_ACCOUNTING', paymentType: 'REFUND' },
  { date: '31/12/2026', amount: 999_000_000, accountingStatus: 'PENDING_ACCOUNTING' },
  { date: '2/1/2027', amount: 50_000_000 }
];
const expenses = [
  { id: 'exp-1', date: '01/01/2027', entryDate: '2026-12-31', amount: 120_000_000, status: 'APPROVED' },
  { id: 'exp-2', date: '31/12/2026', amount: 70_000_000, status: 'PENDING' },
  { id: 'ptj-PT1', voucherKind: 'PHIEU_THU', date: '31/12/2026', amount: 800_000_000, status: 'APPROVED' },
  { id: 'opening-balance-MIG', kind: 'OPENING_BALANCE', date: '31/12/2026', amount: 1, status: 'APPROVED' }
];

const rows = quarterlyCashflow({ contracts, payments, expenses, today: '2027-01-02' });
assert.deepEqual(rows.map((r) => r.quarter), ['Q4/2025', 'Q1/2026', 'Q2/2026', 'Q3/2026', 'Q4/2026', 'Q1/2027 (đang chạy)']);
// Không có số gõ sẵn nào: 2 tỷ hợp đồng thì biểu đồ là 2, không phải 90 hay 94,5.
assert.deepEqual(rows[4], { quarter: 'Q4/2026', kyMoi: 2, thucThu: 0.7, chiPhi: 0.12 });
assert.deepEqual(rows[5], { quarter: 'Q1/2027 (đang chạy)', kyMoi: 0.5, thucThu: 0.05, chiPhi: 0 });
assert.deepEqual(rows[0], { quarter: 'Q4/2025', kyMoi: 0, thucThu: 0, chiPhi: 0 });
console.log('executiveCashflow.test OK');
