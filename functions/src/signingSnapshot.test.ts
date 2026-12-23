import assert from 'node:assert/strict';
import type { Doc, Who } from './orderFlow';
import { canRefresh, currentToken, isCurrentLink, refreshedPayload as refresh, type SignedSource } from './signingSnapshot';
import { placeCustomerSignature, signatureFor } from '../../src/utils/customerSignature';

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

// Chỉ liên kết hiện hành, còn hiệu lực, do người có quyền với hợp đồng lập
const T = 'st_0123456789abcdef';
const secret = (extra: Doc = {}): Doc => ({ docId: 'c1', docType: 'contract', status: 'ACTIVE', token: T, createdByUid: 'u1', ...extra });
assert.equal(currentToken(secret()), T);
for (const bad of [{ status: 'REVOKED' }, { token: 'ngan' }, { token: 'a/0123456789abcdef' }, { token: undefined }]) assert.equal(currentToken(secret(bad)), '', JSON.stringify(bad));
assert.equal(currentToken(null), '');
const link = (extra: Doc = {}): Doc => ({ docId: 'c1', docType: 'contract', status: 'ACTIVE', payload: {}, ...extra });
const mine = who().actor;
assert.equal(isCurrentLink(link(), secret(), mine, contract()), true);
for (const bad of [{ status: 'REVOKED' }, { status: 'SIGNED' }, { status: 'EXPIRED' }, { docType: 'quote' }, { docId: 'c2' }]) {
  assert.equal(isCurrentLink(link(bad), secret(), mine, contract()), false, JSON.stringify(bad));
}
assert.equal(isCurrentLink(link(), secret(), who({ entity: 'MIG' }).actor, contract()), false, 'người khác pháp nhân tự lập');
assert.equal(isCurrentLink(link(), secret(), who({ status: 'LOCKED' }).actor, contract()), false);
assert.equal(isCurrentLink(link({ payload: { items: [item] } }), secret(), null, contract()), false, 'bản chụp khớp nhưng không rõ người lập');
assert.equal(isCurrentLink(null, secret(), mine, contract()), false);

const refreshedPayload = (oldPayload: unknown, c: Doc, source: Partial<SignedSource> = {}) => refresh(oldPayload, c, { proof: null, acceptances: [], ...source });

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

// Chữ ký ghi trên máy chủ, bản chụp chưa biết: nội dung khách đã thấy lúc ký giữ nguyên
const ky = (name: string, extra: Doc = {}): Doc => ({ signed: true, signerName: name, signedAt: `lúc ${name}`, signatureDataUrl: `anh-${name}`, ...extra });
const seen: Doc = { ...old, value: 700, partnerRep: 'Ông A', acceptances: [{ id: 'a1', acceptedValue: 50, status: 'PENDING' }] };
const byLink = refreshedPayload(seen, contract({ value: 999, partyASignature: ky('A') }), { proof: { partyASignature: ky('A') } });
assert.deepEqual([byLink.value, byLink.partnerRep, byLink.partyASignature], [700, 'Ông A', ky('A')]);
assert.equal((byLink.paymentRequests as Doc[]).length, 1, 'vẫn nhận đề nghị mới');
const fromQuote = refreshedPayload(seen, contract({ value: 999, partyASignature: ky('báo giá') }));
assert.equal(fromQuote.value, 999, 'chữ ký mang từ báo giá sang không khóa nội dung hợp đồng');
const acc = refreshedPayload(seen, contract({ acceptances: [{ id: 'a1', acceptedValue: 60, status: 'PENDING' }] }), {
  acceptances: [{ id: 'a1', contractId: 'c1', partyASignature: ky('A') }],
});
assert.deepEqual(acc.acceptances, [{ id: 'a1', acceptedValue: 50, status: 'PENDING', partyASignature: ky('A') }]);
const wrong = refreshedPayload(seen, contract({ acceptances: [{ id: 'a1', acceptedValue: 60 }] }), {
  acceptances: [{ id: 'a1', contractId: 'khac', partyASignature: ky('A') }],
});
assert.deepEqual(wrong.acceptances, [{ id: 'a1', acceptedValue: 60 }], 'biên bản của hợp đồng khác');

// Ký đề nghị, thanh lý không làm hợp đồng hiện là đã ký; máy chủ và trình duyệt cùng một quy tắc
const base = contract({ paymentRequests: [{ id: 'p1', requestedAmount: 100 }, { id: 'p2', requestedAmount: 5 }], liquidation: { id: 'l1' } });
for (const [type, id] of [['paymentRequest', 'p1'], ['liquidation', 'l1']] as const) {
  for (const had of [undefined, ky('hợp đồng')]) {
    const stored = { ...base, partyASignature: signatureFor(ky('A') as never, type, id, { partyASignature: had } as never) } as Doc;
    const placed = placeCustomerSignature(stored as never) as Doc;
    const snap = refreshedPayload({ ...old, paymentRequests: [{ id: 'p1', requestedAmount: 90 }] }, stored, { proof: { partyASignature: stored.partyASignature } });
    for (const doc of [placed, snap]) {
      assert.deepEqual(doc.partyASignature, had, `${type} ${had ? 'giữ chữ ký hợp đồng' : 'hợp đồng chưa ký'}`);
      const row = type === 'liquidation' ? doc.liquidation as Doc : (doc.paymentRequests as Doc[])[0];
      assert.equal((row.partyASignature as Doc).signerName, 'A');
      assert.equal('contractSignature' in (row.partyASignature as Doc), false);
      assert.equal((doc.paymentRequests as Doc[])[1].partyASignature, undefined);
    }
    if (type === 'paymentRequest') assert.equal((snap.paymentRequests as Doc[])[0].requestedAmount, 90, 'số tiền lúc khách ký');
    assert.equal('partyASignature' in placed, had !== undefined);
  }
}
assert.equal((placeCustomerSignature({ partyASignature: ky('cũ') } as never) as Doc).partyASignature !== undefined, true, 'chữ ký cũ giữ như trước');
const lost = refreshedPayload({ ...seen, partyASignature: ky('A') }, contract({ value: 999 }));
assert.deepEqual([lost.value, lost.partyASignature], [700, ky('A')], 'chữ ký chỉ còn trên bản chụp');

console.log('signingSnapshot tests passed');
