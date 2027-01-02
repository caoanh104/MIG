import assert from 'node:assert/strict';
import { acceptedSoFar, remainingToAccept, remainingToRequest } from './paperDefaults';

// Hợp đồng 110 triệu. Đợt 1 nghiệm thu 44 triệu: đợt 2 gợi ý 66 triệu, không phải 110 triệu.
const contract = {
  value: 110_000_000,
  paidAmount: 33_000_000,
  acceptances: [
    { type: 'ACCEPTANCE', acceptedValue: 44_000_000, approvalStatus: 'APPROVED' },
    { type: 'HANDOVER', acceptedValue: 44_000_000 },
    { type: 'ACCEPTANCE', acceptedValue: 9_000_000, approvalStatus: 'REJECTED' }
  ],
  paymentRequests: [
    { requestedAmount: 33_000_000, status: 'PAID' },
    { requestedAmount: 50_000_000, status: 'PENDING' },
    { requestedAmount: 5_000_000, status: 'REJECTED' }
  ]
};
assert.equal(acceptedSoFar(contract, 'ACCEPTANCE'), 44_000_000);
assert.equal(remainingToAccept(contract, 'ACCEPTANCE'), 66_000_000);
assert.equal(remainingToAccept(contract, 'HANDOVER'), 66_000_000);
assert.equal(remainingToRequest(contract), 27_000_000);
assert.equal(remainingToRequest({ value: 110, paidAmount: 110 }), 0, 'đã thu đủ thì không gợi ý thêm 30%');
assert.equal(remainingToAccept({ value: 110 }, 'ACCEPTANCE'), 110, 'hợp đồng cũ thiếu danh sách');

console.log('paperDefaults.test.ts: ok');
