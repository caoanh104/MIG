/**
 * Khóa nội dung hợp đồng sau duyệt / sau ký (src/utils/contractApprovalLock.ts). Chạy thuần: tsx src/utils/contractApprovalLock.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CONTRACT_APPROVAL_EXTRA_KEYS,
  CONTRACT_SIGNED_EXTRA_KEYS,
  CONTRACT_TERM_KEYS,
  changedContractTerms,
  contractTermsLocked,
  needsReapproval,
  prepareContractWrite,
  withApprovalReset
} from './contractApprovalLock';

// Danh sách trường phải khớp firestore.rules: contractValueLocked (đã ký) và contractEditOk (đã duyệt).
const rules = readFileSync('firestore.rules', 'utf8');
const list = (src: string) => [...src.matchAll(/'([A-Za-z]+)'/g)].map((m) => m[1]);
const fnBody = (name: string) => rules.slice(rules.indexOf(`function ${name}(`), rules.indexOf('\n    }\n', rules.indexOf(`function ${name}(`)));
const listAfter = (body: string, marker: string) => {
  const at = body.indexOf(marker);
  return list(body.slice(at + marker.length, body.indexOf('])', at)));
};
const signedBody = fnBody('contractValueLocked');
const approvedBody = fnBody('contractEditOk');
assert.deepEqual(listAfter(signedBody, 'affectedKeys().hasAny(['), [...CONTRACT_TERM_KEYS, ...CONTRACT_SIGNED_EXTRA_KEYS],
  'contractValueLocked khớp danh sách khóa khi đã ký');
assert.deepEqual(listAfter(approvedBody, 'ch.hasAny(['), [...CONTRACT_TERM_KEYS, ...CONTRACT_APPROVAL_EXTRA_KEYS],
  'contractEditOk khớp danh sách phải trình lại khi đã duyệt');
assert.ok(approvedBody.includes("ch.hasOnly(['approvalStatus', 'updatedAt', 'signToken'])"));
assert.ok(approvedBody.includes("!('partnerReceipts' in ch)"));

const approved = {
  id: 'ct-1', code: 'HD-1', approvalStatus: 'APPROVED', status: 'pending', value: 100, totalValue: 100, subtotal: 100,
  customerName: 'Khach', partnerName: 'Khach', paymentTerms: '30 ngày', items: [{ id: 'i1', qty: 1 }], signDate: '1/12/2026',
  period: '1/12/2026 - 31/12/2026', notes: 'a', paidAmount: 0, remainingAmount: 100,
  partnerReceipts: { p1: { byUid: 'kho', at: 't' } }
};

// Sửa trường vận hành: giữ đã duyệt.
for (const change of [{ notes: 'b' }, { status: 'active' }, { paidAmount: 50, remainingAmount: 50 }, { callOffs: [{ id: 'c' }] },
  { designPhase: 'SAN_XUAT' }, { contractFiles: [{ kind: 'PO' }] }, { signDate: '5/12/2026', period: '5/12/2026 - 31/12/2026' }]) {
  const r = prepareContractWrite(approved, { ...approved, ...change });
  assert.equal(r.reapproval, false, JSON.stringify(change));
  assert.equal(r.payload.approvalStatus, 'APPROVED');
}
// Sửa nội dung: về chờ duyệt.
for (const change of [{ value: 120, totalValue: 120, subtotal: 120 }, { paymentTerms: '60 ngày' }, { items: [{ id: 'i1', qty: 2 }] },
  { partnerName: 'Khac', customerName: 'Khac' }, { contractModel: 'HOP_TAC_SAN_PHAM' }, { code: 'HD-2' },
  { collaboration: { items: [{ id: 'p2', owner: 'DOI_TAC' }] } }, { deliveryLocation: 'Kho B' }]) {
  const r = prepareContractWrite(approved, { ...approved, ...change });
  assert.equal(r.reapproval, true, JSON.stringify(change));
  assert.equal(r.payload.approvalStatus, 'PENDING');
}
// Ban TGĐ duyệt hợp đồng đang chờ: không bị đẩy về chờ duyệt.
const pending = { ...approved, approvalStatus: 'PENDING' };
const approve = prepareContractWrite(pending, { ...pending, approvalStatus: 'APPROVED', notes: 'khác', updatedAt: 'now' });
assert.deepEqual(approve.payload, { approvalStatus: 'APPROVED', id: 'ct-1', updatedAt: 'now' }, 'duyệt chỉ ghi trạng thái duyệt');
// Hợp đồng bị trả lại / chờ duyệt: sửa thoải mái, không đổi trạng thái.
assert.equal(prepareContractWrite(pending, { ...pending, value: 1 }).payload.approvalStatus, 'PENDING');

// Không gửi partnerReceipts (chỉ máy chủ ghi).
assert.equal('partnerReceipts' in prepareContractWrite(approved, approved).payload, false);
assert.equal('partnerReceipts' in prepareContractWrite(null, approved).payload, false);

// Dữ liệu cũ: trường chưa có mà bản ghi gửi giá trị rỗng (items: [], ''...) coi như không đổi, bỏ khỏi bản ghi.
const legacy = { id: 'ct-2', approvalStatus: 'APPROVED', value: 10, partnerName: 'A' };
const legacyWrite = prepareContractWrite(legacy, { ...legacy, items: [], deliveryLocation: '', warrantyMonths: 0, notes: 'x' });
assert.equal(legacyWrite.reapproval, false);
assert.equal('items' in legacyWrite.payload, false);
assert.equal('deliveryLocation' in legacyWrite.payload, false);
// Trường phản chiếu (subtotal, totalValue, customerName) giữ như đang lưu khi trường gốc không đổi.
const mirrorWrite = prepareContractWrite(legacy, { ...legacy, subtotal: 10, totalValue: 10, customerName: 'A' });
assert.equal(mirrorWrite.reapproval, false);
assert.equal('subtotal' in mirrorWrite.payload, false);
assert.equal('customerName' in mirrorWrite.payload, false);
const oddMirror = prepareContractWrite({ ...approved, subtotal: 90 }, { ...approved, subtotal: 100 });
assert.equal(oddMirror.payload.subtotal, 90, 'trường gốc không đổi thì không ghi đè trường phản chiếu');
assert.equal(oddMirror.reapproval, false);

// Đã ký: báo trường nội dung bị sửa (rules từ chối), gồm ngày ký; loại hình, phần hợp tác thì chỉ phải trình lại.
const signed = { ...approved, status: 'ACTIVE' };
assert.equal(contractTermsLocked(signed), true);
assert.equal(contractTermsLocked({ status: 'active', partyBSignature: { signed: true } }), true);
assert.equal(contractTermsLocked({ status: 'active' }), false);
assert.deepEqual(prepareContractWrite(signed, { ...signed, paymentTerms: 'khác' }).signedChanges, ['paymentTerms']);
assert.deepEqual(prepareContractWrite(signed, { ...signed, signDate: '2/12/2026' }).signedChanges, ['signDate']);
assert.deepEqual(prepareContractWrite(signed, { ...signed, notes: 'z', contractModel: 'HOP_TAC_SAN_PHAM' }).signedChanges, []);

// Ghi vài trường (ContractModelPanel).
assert.deepEqual(withApprovalReset(approved, { designPhase: 'SAN_XUAT' }), { fields: { designPhase: 'SAN_XUAT' }, reapproval: false });
assert.deepEqual(withApprovalReset(approved, { contractModel: 'PROTO_HANG_MAU' }), {
  fields: { contractModel: 'PROTO_HANG_MAU', approvalStatus: 'PENDING' },
  reapproval: true
});
assert.deepEqual(withApprovalReset(pending, { contractModel: 'PROTO_HANG_MAU' }).reapproval, false);
assert.equal('partnerReceipts' in withApprovalReset(approved, { partnerReceipts: {} }).fields, false);
assert.equal(needsReapproval(null, { value: 1 }), false);
assert.deepEqual(changedContractTerms(approved, { ...approved, value: 5, notes: 'q' }), ['value']);

console.log('contractApprovalLock.test.ts: passed');
