/**
 * Ghi thay khách xác nhận hàng mẫu (dự phòng) và các hàm hiển thị. Chạy: tsx src/utils/sampleConfirm.test.ts
 */
import assert from 'node:assert/strict';
import type { OrderAcceptance } from './orderFulfillment';
import { confirmSampleOnBehalf, customerConfirmLine, customerDecisionIssue, sampleAwaitingCustomer } from './sampleConfirm';

const NOW = '2026-12-17T03:00:00.000Z';
const ready: OrderAcceptance = {
  id: 'plan-1', planId: 'plan-1', entity: 'MIG', contractId: 'ct-1', contractCode: 'HD-1', orderType: 'SAN_PHAM_MOI',
  sampleRequired: true, sampleStatus: 'QA_PASS', massOpen: false, sampleMadeNote: 'Đã làm', qaResult: 'PASS', qaNote: 'Đạt',
  customerDecision: '', customerNote: '', attachments: [], boardQuality: { by: 'Ban TGĐ', byUid: 'b', at: NOW, note: '' },
  updatedAt: NOW, updatedByUid: 'qa'
};

assert.equal(sampleAwaitingCustomer(ready), true);
assert.equal(sampleAwaitingCustomer({ ...ready, boardQuality: null }), false);
assert.equal(sampleAwaitingCustomer({ ...ready, customerDecision: 'APPROVED' }), false);
assert.equal(sampleAwaitingCustomer(null), false);

assert.equal(customerDecisionIssue('APPROVED', ''), '');
assert.notEqual(customerDecisionIssue('REJECTED', ' '), '');
assert.equal(customerDecisionIssue('REJECTED', 'Màu sai'), '');
assert.notEqual(customerDecisionIssue('X', 'a'), '');

const actor = { name: 'Trưởng phòng KD', uid: 'head-1' };
assert.equal(confirmSampleOnBehalf(ready, 'APPROVED', 'Khách đồng ý', '', actor, NOW).ok, false, 'thiếu lý do ghi thay');
assert.equal(confirmSampleOnBehalf(ready, 'APPROVED', 'Khách đồng ý', 'Qua email', { name: 'x', uid: '' }, NOW).ok, false);
assert.equal(confirmSampleOnBehalf({ ...ready, boardQuality: null }, 'APPROVED', 'Khách đồng ý', 'Qua email', actor, NOW).ok, false,
  'vẫn chờ Ban TGĐ duyệt chất lượng mẫu');
const done = confirmSampleOnBehalf(ready, 'REJECTED', 'Khách chê màu', 'Khách gọi điện', actor, NOW);
assert.ok(done.ok);
if (done.ok) {
  assert.equal(done.value.sampleStatus, 'FAILED');
  assert.deepEqual(done.value.customerConfirm, {
    mode: 'ON_BEHALF', by: 'Trưởng phòng KD', byUid: 'head-1', at: NOW, decision: 'REJECTED', note: 'Khách chê màu', reason: 'Khách gọi điện'
  });
  assert.ok(customerConfirmLine(done.value.customerConfirm).includes('Ghi thay khách'));
  assert.ok(customerConfirmLine(done.value.customerConfirm).includes('Khách gọi điện'));
}
assert.ok(
  customerConfirmLine({ mode: 'CUSTOMER', by: 'A', byUid: 'u', at: NOW, decision: 'APPROVED', note: 'ok', email: 'k@a.vn' }).includes('Khách tự xác nhận')
);
assert.equal(customerConfirmLine(null), '');

console.log('sampleConfirm.test.ts: passed');
