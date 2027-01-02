import assert from 'node:assert/strict';
import { contractInForce } from './contractInForce';
import { agingReport } from './receivables';

const sig = { signed: true };
// Trạng thái cũ giữ nguyên cách hiểu.
assert.equal(contractInForce({ status: 'active' }), true);
assert.equal(contractInForce({ status: 'completed' }), true);
assert.equal(contractInForce({}), true, 'hợp đồng cũ không có trạng thái');
assert.equal(contractInForce({ status: 'pending' }), false);
assert.equal(contractInForce({ status: 'active', approvalStatus: 'REJECTED' }), false);
// Hợp đồng tạo trên phần mềm luôn ở "pending": xét chữ ký, bản đã ký, tiền đã thu.
assert.equal(contractInForce({ status: 'pending', approvalStatus: 'APPROVED' }), false, 'mới duyệt, chưa ký');
assert.equal(contractInForce({ status: 'pending', approvalStatus: 'APPROVED', partyASignature: sig }), false, 'một bên ký');
assert.equal(contractInForce({ status: 'pending', approvalStatus: 'APPROVED', partyASignature: sig, partyBSignature: sig }), true);
assert.equal(contractInForce({ status: 'pending', approvalStatus: 'PENDING', partyASignature: sig, partyBSignature: sig }), false, 'chữ ký chép từ báo giá');
assert.equal(contractInForce({ status: 'pending', approvalStatus: 'PENDING', contractFiles: [{ kind: 'SIGNED' }] }), true);
assert.equal(contractInForce({ status: 'pending', approvalStatus: 'PENDING', contractFiles: [{ kind: 'PO' }] }), false);
assert.equal(contractInForce({ status: 'pending', approvalStatus: 'APPROVED', paidAmount: 5 }), true);
assert.equal(contractInForce({ status: 'pending', approvalStatus: 'APPROVED', paymentRequests: [{ status: 'PENDING' }] }), false);
assert.equal(contractInForce({ status: 'pending', approvalStatus: 'REJECTED', partyASignature: sig, partyBSignature: sig }), false);

// Hợp đồng 110 triệu đã ký hai bên, thu 33 triệu, đề nghị 77 triệu hạn 01/11/2026: ngày 20/12/2026 nợ quá hạn 49 ngày.
const report = agingReport({
  asOf: '2026-12-20',
  payments: [{ id: 'coc', contractId: 'c', amount: 33_000_000, dueDate: '01/09/2026', status: 'CONFIRMED', accountingStatus: 'CONFIRMED_BY_ACCOUNTING' }],
  contracts: [{
    id: 'c', code: 'HD-1', entity: 'MIG', partnerName: 'Khách A', value: 110_000_000, paidAmount: 33_000_000,
    status: 'pending', approvalStatus: 'APPROVED', partyASignature: sig, partyBSignature: sig,
    paymentRequests: [{ id: 'p', dueDate: '01/11/2026', requestedAmount: 77_000_000, status: 'APPROVED' }]
  }]
});
assert.equal(report.totals.outstanding, 77_000_000);
assert.equal(report.totals.buckets.D31_60, 77_000_000);

console.log('contractInForce.test.ts: ok');
