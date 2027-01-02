import assert from 'node:assert/strict';
import { contractPaperSaveError, invoiceContractFields, receiptChanged, receiptContractFields } from './installmentWrite';
import { canDecideApprovalItem } from './dutyRoles';
import { decidesPaperOnServer } from './receiptPosting';

const NOW = 'n';
type Live = Parameters<typeof receiptContractFields>[0];
// Hợp đồng trên máy chủ đã có thêm đợt r2 và tiền của phiếu khác mà màn hình chưa thấy.
const live = {
  partnerName: 'A', customerName: 'A', value: 1000, subtotal: 900, totalValue: 1000, paidAmount: 200,
  paymentRequests: [{ id: 'r1', status: 'APPROVED', invoiceNumber: 'HD-CU' }, { id: 'r2', status: 'PENDING' }]
} as unknown as Live;
const pay = (extra = {}) => ({ amount: 300, paymentRequestId: 'r1', ...extra }) as Parameters<typeof receiptContractFields>[1];

assert.deepEqual(receiptContractFields(live, pay(), 'HD1', NOW), {
  paidAmount: 500, remainingAmount: 500, updatedAt: NOW,
  paymentRequests: [{ id: 'r1', status: 'PAID', invoiceNumber: 'HD1' }, { id: 'r2', status: 'PENDING' }]
});
assert.equal((receiptContractFields(live, pay(), '', NOW).paymentRequests as { invoiceNumber: string }[])[0].invoiceNumber, 'HD-CU', 'không nhập thì giữ số cũ');
assert.equal('paymentRequests' in receiptContractFields(live, pay({ paymentRequestId: undefined }), '', NOW), false);
assert.equal(receiptContractFields(live, pay({ amount: 800 }), '', NOW).status, 'completed');
assert.equal(receiptContractFields(live, pay({ amount: 50, paymentType: 'REFUND' }), '', NOW).paidAmount, 150);
assert.deepEqual(receiptContractFields({ partnerName: 'B', value: 10 } as Live, pay({ amount: 1, paymentRequestId: '' }), '', NOW), {
  customerName: 'B', subtotal: 10, totalValue: 10, paidAmount: 1, remainingAmount: 9, updatedAt: NOW
}, 'hợp đồng cũ: điền trường rules cần');
// Hợp đồng đã ký mà thiếu trường tổng tiền: không gửi trường nội dung, nếu không rules từ chối cả phiếu thu.
for (const signed of [{ status: 'SIGNED' }, { partyBSignature: { signed: true } }]) {
  assert.deepEqual(receiptContractFields({ partnerName: 'B', value: 10, ...signed } as Live, pay({ amount: 1, paymentRequestId: '' }), '', NOW), {
    paidAmount: 1, remainingAmount: 9, updatedAt: NOW
  }, 'hợp đồng đã ký: chỉ ghi phần tiền');
}
assert.deepEqual(invoiceContractFields(live, 'r2', 'HD2', NOW), {
  paymentRequests: [{ id: 'r1', status: 'APPROVED', invoiceNumber: 'HD-CU' }, { id: 'r2', status: 'PENDING', invoiceNumber: 'HD2' }], updatedAt: NOW
}, 'không đụng số đã thu');
assert.equal(invoiceContractFields(live, 'r9', 'HD2', NOW), null);

const seen = { amount: 300, contractId: 'c1', contractCode: 'HD', paymentRequestId: 'r1' };
assert.equal(receiptChanged({ ...seen }, seen), false);
assert.equal(receiptChanged({ amount: 300 }, seen), false, 'phiếu cũ thiếu trường');
assert.equal(receiptChanged({ ...seen, amount: 301 }, seen), true);
assert.equal(receiptChanged({ ...seen, paymentRequestId: 'r2' }, seen), true);

const user = (role: string, financeDuty: string, entity = 'ALL', departmentCode = 'PHONG_TAI_CHINH_KE_TOAN') =>
  ({ id: 'u', role, financeDuty, entity, departmentCode, status: 'ACTIVE' }) as Parameters<typeof canDecideApprovalItem>[0];
const chief = user('DEPT_HEAD', 'KE_TOAN_TRUONG');
const clerk = user('STAFF', 'KE_TOAN_VIEN');
for (const sourceType of ['payment_request', 'acceptance']) {
  const item = { sourceType, moduleCode: 'KD06', requesterUid: 'kd', status: 'Chờ phê duyệt' } as Parameters<typeof canDecideApprovalItem>[1];
  assert.equal(canDecideApprovalItem(chief, item), true);
  assert.equal(canDecideApprovalItem(clerk, item), false, 'kế toán viên không có nút duyệt');
  assert.equal(canDecideApprovalItem(user('STAFF', '', 'ALL', 'BAN_TONG_GIAM_DOC'), item), true);
  assert.equal(decidesPaperOnServer(chief, item), true);
  assert.equal(decidesPaperOnServer(user('DEPT_HEAD', 'KE_TOAN_TRUONG', 'MIG'), item), false, 'pháp nhân cụ thể giữ đường cũ');
}
assert.equal(decidesPaperOnServer(chief, { sourceType: 'erp_contracts' }), false);

assert.match(contractPaperSaveError(new Error('{"error":"PERMISSION_DENIED"}')), /^Chưa lưu: hồ sơ của bạn không được/);
assert.match(contractPaperSaveError(new Error('{"error":"x"}')), /Kiểm tra mạng/);
assert.equal(contractPaperSaveError(new Error('Hợp đồng đã ký.')), 'Hợp đồng đã ký.');
console.log('installmentWrite.test.ts ok');
