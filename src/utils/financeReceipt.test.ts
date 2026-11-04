import assert from 'node:assert/strict';
import { isConfirmedReceipt, isPendingAccountingReceipt } from './financeReceipt';

const cases = [
  { value: { accountingStatus: 'CONFIRMED_BY_ACCOUNTING' }, confirmed: true, pending: false },
  { value: { status: 'CONFIRMED' }, confirmed: true, pending: false },
  { value: { accountingStatus: 'PENDING_ACCOUNTING' }, confirmed: false, pending: true },
  { value: { status: 'REQUESTED' }, confirmed: false, pending: true },
  { value: { status: 'OVERDUE' }, confirmed: false, pending: true },
  { value: { accountingStatus: 'REJECTED' }, confirmed: false, pending: false },
  { value: { status: 'REJECTED' }, confirmed: false, pending: false },
  { value: {}, confirmed: true, pending: false },
] as const;

for (const { value, confirmed, pending } of cases) {
  assert.equal(isConfirmedReceipt(value), confirmed, JSON.stringify(value));
  assert.equal(isPendingAccountingReceipt(value), pending, JSON.stringify(value));
}

assert.equal(
  isConfirmedReceipt({ status: 'CONFIRMED', accountingStatus: 'REJECTED' }),
  true,
  'Existing implementation prioritizes explicit CONFIRMED status; verify policy with accounting'
);

console.log('financeReceipt.test.ts: all assertions passed');
