import assert from 'node:assert/strict';
import type { Doc, Who } from './orderFlow';
import { canRefresh, isLive, isTrusted, refreshedPayload } from './signingSnapshot';

const who = (extra: Doc = {}): Who => ({
  uid: 'u1', admin: false,
  actor: { email: 'kd@mig.vn', role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH', entity: 'MVN', status: 'ACTIVE', accountKind: 'STAFF', ...extra },
});
const sign = (name: string): Doc => ({ signed: true, signerName: name });
const item: Doc = { id: 'i1', description: 'Bộ điều khiển', unitPrice: 700, quantity: 1 };
const contract = (extra: Doc = {}): Doc => ({
  id: 'c1', entity: 'MVN', code: 'HD-1', value: 700, items: [item], acceptances: [], annexes: [],
  paymentRequests: [{ id: 'p1', requestedAmount: 100, status: 'PENDING' }], status: 'active', paidAmount: 0, updatedAt: '2', ...extra,
});

// Quyền: đúng rules sửa hợp đồng (theo pháp nhân, không theo phòng)
assert.equal(canRefresh(who(), contract()), true);
assert.equal(canRefresh(who({ departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' }), contract()), true, 'rules cho phòng khác cùng pháp nhân sửa');
assert.equal(canRefresh(who({ entity: 'MIG' }), contract()), false);
assert.equal(canRefresh(who({ entity: 'ALL' }), contract()), false);
assert.equal(canRefresh(who({ entity: 'ALL', departmentCode: 'BAN_TONG_GIAM_DOC' }), contract()), true);
assert.equal(canRefresh(who({ entity: 'ALL', role: 'SUPREME_ADMIN' }), contract()), true);
assert.equal(canRefresh(who({ accountKind: 'CUSTOMER' }), contract()), false);
assert.equal(canRefresh(who({ accountKind: 'PARTNER' }), contract()), false);
assert.equal(canRefresh(who({ status: 'LOCKED' }), contract()), false);
assert.equal(canRefresh({ uid: 'x', admin: false, actor: null }, contract()), false);
assert.equal(canRefresh(who({ entity: undefined }), contract({ entity: undefined })), true, 'bản ghi cũ thiếu pháp nhân là MIG');

// Chỉ liên kết hợp đồng còn hiệu lực
const token = (extra: Doc = {}): Doc => ({ docId: 'c1', docType: 'contract', status: 'ACTIVE', ...extra });
assert.equal(isLive(token(), 'c1'), true);
for (const bad of [{ status: 'REVOKED' }, { status: 'SIGNED' }, { status: 'EXPIRED' }, { docType: 'quote' }, { docType: 'asset' }, { docId: 'c2' }]) {
  assert.equal(isLive(token(bad), 'c1'), false, JSON.stringify(bad));
}

// Token tự tạo với mã hợp đồng của pháp nhân khác không được nhận dữ liệu
const mine = who().actor;
const outsider = who({ entity: 'MIG' }).actor;
assert.equal(isTrusted('t1', { id: 'c1', items: [item] }, contract(), null, null), true, 'bản chụp khớp hợp đồng');
assert.equal(isTrusted('t1', { id: 'c1', items: [] }, contract(), null, null), false);
assert.equal(isTrusted('t1', { id: 'c1', items: [{ ...item, unitPrice: 1 }] }, contract(), null, null), false);
assert.equal(isTrusted('t1', { items: [{ id: 'i1' }] }, contract({ items: [{ id: 'i1' }] }), null, null), false, 'thiếu số tiền thì không tính');
assert.equal(isTrusted('t1', {}, contract(), { token: 't1' }, mine), true, 'mã ký hiện hành do người đúng pháp nhân lập');
assert.equal(isTrusted('t1', {}, contract(), { token: 't1' }, outsider), false);
assert.equal(isTrusted('t1', {}, contract(), { token: 't2' }, mine), false);

// Đề nghị mới vào bản chụp; trường nội bộ mới không vào, trường nội bộ cũ giữ nguyên
const old: Doc = { id: 'c1', entity: 'MVN', code: 'HD-1', items: [item], paymentRequests: [], versionHistory: ['cũ'], notes: 'ghi chú khách đã thấy' };
const fresh = refreshedPayload(old, contract({
  versionHistory: ['cũ', 'nội bộ mới'], callOffs: [{ floorPriceVnd: 1 }], depositWaiver: { note: 'nội bộ' }, viewerEmails: ['a@b.vn'], signToken: 'bi-mat', verifyToken: 'bi-mat',
}));
assert.deepEqual((fresh.paymentRequests as Doc[]).map((p) => p.id), ['p1']);
assert.deepEqual(fresh.versionHistory, ['cũ']);
assert.equal(fresh.notes, 'ghi chú khách đã thấy');
for (const key of ['callOffs', 'depositWaiver', 'viewerEmails', 'signToken', 'verifyToken']) assert.equal(key in fresh, false, key);
assert.equal('signToken' in refreshedPayload({ signToken: 'x' }, contract()), false);
assert.equal('liquidation' in refreshedPayload({ liquidation: { id: 'l' } }, contract()), false, 'biên bản thanh lý đã bỏ');
assert.deepEqual(refreshedPayload(null, contract()).acceptances, [], 'bản chụp hỏng vẫn dựng được');

// Phần khách đã ký giữ nguyên
const signedOld: Doc = {
  ...old, value: 700, partyASignature: sign('Khách'),
  acceptances: [{ id: 'a1', acceptedValue: 50, status: 'PENDING', partyASignature: sign('Khách') }, { id: 'a2', acceptedValue: 9, partyASignature: sign('Khách') }],
  liquidation: { id: 'l1', finalContractValue: 700, partyASignature: sign('Khách') },
};
const kept = refreshedPayload(signedOld, contract({
  value: 999, partyBSignature: sign('MIG'), paidAmount: 100,
  acceptances: [{ id: 'a1', acceptedValue: 60, status: 'SIGNED', partyBSignature: sign('MIG') }],
  liquidation: { id: 'l1', finalContractValue: 1, status: 'LIQUIDATED' },
}));
assert.equal(kept.value, 700);
assert.deepEqual(kept.partyASignature, sign('Khách'));
assert.deepEqual(kept.partyBSignature, sign('MIG'));
assert.equal(kept.paidAmount, 100);
assert.deepEqual((kept.acceptances as Doc[])[0], { id: 'a1', acceptedValue: 50, status: 'SIGNED', partyASignature: sign('Khách'), partyBSignature: sign('MIG') });
assert.equal((kept.acceptances as Doc[])[1].id, 'a2', 'chứng từ khách đã ký không biến mất');
assert.deepEqual(kept.liquidation, { id: 'l1', finalContractValue: 700, partyASignature: sign('Khách'), status: 'LIQUIDATED' });
assert.equal((kept.paymentRequests as Doc[]).length, 1);
assert.equal(refreshedPayload(old, contract({ value: 999 })).value, 999, 'chưa ký thì theo hợp đồng');

console.log('signingSnapshot tests passed');
