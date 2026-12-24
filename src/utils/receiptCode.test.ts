import assert from 'node:assert/strict';
import {
  alternateReceiptCode,
  isCertainlyNotSaved,
  mayRenameReceipt,
  newAttemptId,
  nextCollectionCode,
  nextPaymentRequestCode,
  paymentRequestCodeOwner,
  receiptCodeCandidates,
  receiptDocId,
  ReceiptError,
  receiptErrorMessage,
  receiptSlot,
} from './receiptCode';

const now = new Date('2027-01-02T09:00:00+07:00');
const a = { id: 'pay-pr-a', createKey: 'pay-pr-a', code: 'PT-ĐNTT-01/2027/MVN', contractId: 'ct-a', paymentRequestId: 'pr-a', paymentRequestCode: 'ĐNTT-01/2027/MVN', status: 'REQUESTED', accountingStatus: 'PENDING_ACCOUNTING' };
const b = { ...a, id: 'pay-pr-b', createKey: 'pay-pr-b', contractId: 'ct-b', paymentRequestId: 'pr-b' };
const base = receiptDocId(a.code);
const storedA = { ...a, id: base, code: base };

assert.equal(base, 'PT-_NTT-01_2027_MVN');

// Hai hợp đồng cùng số đề nghị: phiếu của B không được đè lên phiếu của A.
assert.equal(receiptSlot(base, null, a), 'FREE');
assert.equal(receiptSlot(base, storedA, a), 'OWN');
assert.equal(receiptSlot(base, storedA, b), 'TAKEN');
assert.equal(receiptSlot(base, storedA, { ...a, paymentRequestId: 'pr-a2', createKey: 'pay-pr-a2', id: 'pay-pr-a2' }), 'TAKEN');
assert.equal(receiptSlot(base, { ...storedA, accountingStatus: 'CONFIRMED_BY_ACCOUNTING' }, a), 'CONFIRMED');
assert.equal(receiptSlot(base, { ...storedA, accountingStatus: 'CONFIRMED_BY_ACCOUNTING' }, b), 'TAKEN');
// Cập nhật phiếu nạp từ máy chủ, kể cả phiếu cũ không có các trường mới.
assert.equal(receiptSlot(base, { contractId: 'ct-a' }, { id: base, code: base, contractId: 'ct-a' }), 'OWN');
// Phiếu cũ chỉ ghi số đề nghị.
assert.equal(receiptSlot(base, { contractId: 'ct-a', paymentRequestCode: a.paymentRequestCode }, a), 'OWN');

// Mã thay thế: ngắn, cố định theo đề nghị, không vượt giới hạn mã.
assert.equal(alternateReceiptCode(b), alternateReceiptCode({ ...b }));
assert.notEqual(alternateReceiptCode(a), alternateReceiptCode(b));
assert.match(alternateReceiptCode(b), /^PT-_NTT-01_2027_MVN-[0-9A-Z]{7}$/);
assert.ok(alternateReceiptCode({ ...b, code: 'X'.repeat(200) }).length <= 64);
assert.deepEqual(receiptCodeCandidates(b, [storedA]).slice(0, 2), [base, alternateReceiptCode(b)]);
// Đề nghị đã có phiếu mang hậu tố: thử đúng phiếu đó trước.
const storedB = { ...b, id: alternateReceiptCode(b), code: alternateReceiptCode(b) };
assert.equal(receiptCodeCandidates(b, [storedA, storedB])[0], storedB.id);

// Phiếu không gắn đề nghị: bấm lại cùng lần lập là một phiếu, lần lập khác là phiếu khác.
const loose = { id: 'pay-1', createKey: 'pay-1', code: 'DNTT-2027-201', contractId: 'ct-a', status: 'REQUESTED' };
const storedLoose = { ...loose, id: 'DNTT-2027-201' };
assert.equal(receiptSlot('DNTT-2027-201', storedLoose, loose), 'OWN');
assert.equal(receiptSlot('DNTT-2027-201', storedLoose, { ...loose, id: 'pay-2', createKey: 'pay-2' }), 'TAKEN');
// Sửa cả hợp đồng rồi gửi lại trong cùng lần lập: vẫn là phiếu đó.
assert.equal(receiptSlot('DNTT-2027-201', storedLoose, { ...loose, contractId: 'ct-b' }), 'OWN');
assert.notEqual(newAttemptId('pay'), newAttemptId('pay'));
assert.equal(mayRenameReceipt(loose), true);

// Phiếu Kế toán lập nối định khoản theo mã: không tự đổi mã.
const cash = { id: 'pay-9', createKey: 'pay-9', code: 'PT-2027-abc', contractId: 'ct-a' };
assert.equal(mayRenameReceipt(cash), false);
assert.deepEqual(receiptCodeCandidates(cash, []), ['PT-2027-abc']);

// Số gợi ý: tiếp theo số lớn nhất của pháp nhân trong năm, không dùng lại số của hợp đồng khác.
const contracts = [
  { id: 'ct-a', code: 'HD-A', paymentRequests: [{ id: 'pr-a', code: 'ĐNTT-01/2027/MVN' }] },
  { id: 'ct-m', code: 'HD-M', paymentRequests: [{ id: 'pr-m', code: 'ĐNTT-08/2027/MIG' }, { id: 'pr-o', code: 'ĐNTT-15/2026/MVN' }] },
];
assert.equal(nextPaymentRequestCode('MVN', 1, [], [], now), 'ĐNTT-01/2027/MVN');
assert.equal(nextPaymentRequestCode('MVN', 1, contracts, [], now), 'ĐNTT-02/2027/MVN');
assert.equal(nextPaymentRequestCode('MIG', 1, contracts, [], now), 'ĐNTT-09/2027/MIG');
assert.equal(nextPaymentRequestCode('MSG', 3, contracts, [], now), 'ĐNTT-03/2027/MSG');
assert.equal(nextPaymentRequestCode('MVN', 1, contracts, [{ paymentRequestCode: 'ĐNTT-06/2027/MVN' }], now), 'ĐNTT-07/2027/MVN');
assert.equal(nextPaymentRequestCode('MVN', 1, contracts, [{ id: 'PT-_NTT-02_2027_MVN' }], now), 'ĐNTT-03/2027/MVN');
assert.equal(nextPaymentRequestCode('MVN', 1, [{ id: 'x', paymentRequests: [{ id: 'p', code: 'ĐNTT-09/2027/MVN' }] }], [], now), 'ĐNTT-10/2027/MVN');

assert.equal(paymentRequestCodeOwner('ĐNTT-01/2027/MVN', 'pr-moi', contracts, []), 'HD-A');
assert.equal(paymentRequestCodeOwner('ĐNTT-01/2027/MVN', 'pr-a', contracts, [storedA]), null);
assert.equal(paymentRequestCodeOwner('ĐNTT-77/2027/MVN', 'pr-moi', contracts, []), null);

assert.equal(nextCollectionCode([], now), 'DNTT-2027-201');
assert.equal(nextCollectionCode([{ code: 'DNTT-2027-240' }, { code: 'DNTT-2026-900' }], now), 'DNTT-2027-241');
assert.equal(nextCollectionCode([{ code: 'PT-1' }, { code: 'PT-2' }], now), 'DNTT-2027-203');

// Chỉ mở khóa form khi chắc chắn máy chủ chưa ghi. Không rõ thì coi là chưa chắc.
for (const error of [
  new ReceiptError('x'),
  Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }),
  new Error('{"error":"PERMISSION_DENIED: evaluation error","path":"erp_contracts/a"}'),
  Object.assign(new Error('bad'), { code: 'invalid-argument' }),
]) assert.equal(isCertainlyNotSaved(error), true, String(error));
for (const error of [
  Object.assign(new Error('offline'), { code: 'unavailable' }),
  Object.assign(new Error('timeout'), { code: 'deadline-exceeded' }),
  new TypeError('Failed to fetch'), 'lỗi lạ', undefined,
]) assert.equal(isCertainlyNotSaved(error), false, String(error));

assert.equal(receiptErrorMessage(new ReceiptError('Câu rõ')), 'Câu rõ');
assert.match(receiptErrorMessage(new Error('Missing or insufficient permissions.')), /^Chưa lưu/);
assert.match(receiptErrorMessage(new Error('Failed to fetch')), /^Chưa chắc/);

console.log('receiptCode.test.ts: all assertions passed');
