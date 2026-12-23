import assert from 'node:assert/strict';
import type { Doc, Who } from './orderFlow';
import { canRefresh, CONTRACT_KEY, currentToken, isCurrentLink, isNewerSignature, refreshedPayload as refresh, signatureToKeep, type SignedSource } from './signingSnapshot';
import { placeCustomerSignature, signatureFor, withoutKeptSignatures } from '../../src/utils/customerSignature';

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

// Máy chủ cất từng chữ ký theo chứng từ: ký A, B, thanh lý, hợp đồng theo thứ tự nào cũng còn đủ
const proofOf = (sig: Doc, extra: Doc = {}): Doc => ({ token: T, docId: 'c1', partyASignature: sig, ...extra });
const forDoc = (type: string, id: string, name: string) => ky(name, { signedFor: { type, id } });
const all: Array<[string, Doc]> = [
  ['p1', forDoc('paymentRequest', 'p1', 'A')], ['p2', forDoc('paymentRequest', 'p2', 'B')],
  ['l1', forDoc('liquidation', 'l1', 'TL')], [CONTRACT_KEY, ky('HĐ')],
];
for (const order of [all, [...all].reverse(), [all[2], all[0], all[3], all[1]]]) {
  const stored: Doc = { ...base, customerSignatures: {} };
  for (const [key, sig] of order) {
    const keep = signatureToKeep(proofOf(sig), secret(), stored);
    assert.equal(keep?.key, key);
    assert.equal('signedFor' in (keep?.signature || {}), false);
    (stored.customerSignatures as Doc)[key] = { ...keep?.signature, keptAt: '2026-12-23T01:00:00.000Z' };
    stored.partyASignature = sig;
    const top = (stored.customerSignatures as Doc)[CONTRACT_KEY] ? ky('HĐ') : undefined;
    for (const doc of [placeCustomerSignature(stored as never) as Doc, refreshedPayload(old, stored)]) {
      assert.deepEqual(doc.partyASignature, top, 'hợp đồng chỉ hiện đã ký khi chính hợp đồng được ký');
    }
  }
  const placed = placeCustomerSignature(stored as never) as Doc;
  for (const doc of [placed, refreshedPayload(old, stored)]) {
    const papers = [...(doc.paymentRequests as Doc[]), doc.liquidation as Doc];
    assert.deepEqual(papers.map((p) => (p.partyASignature as Doc)?.signerName), ['A', 'B', 'TL']);
    assert.equal((doc.partyASignature as Doc).signerName, 'HĐ');
  }
  assert.equal('customerSignatures' in refreshedPayload(old, stored), false);
  // Nhân sự lưu lại hợp đồng: không gửi lại chữ ký đã cất, gửi xong đọc lại vẫn đủ
  const sent = withoutKeptSignatures(placed) as Doc;
  assert.equal('partyASignature' in sent || 'customerSignatures' in sent, false);
  assert.equal([...(sent.paymentRequests as Doc[]), sent.liquidation as Doc].some((p) => 'partyASignature' in p), false);
  assert.deepEqual(placeCustomerSignature({ ...sent, customerSignatures: stored.customerSignatures } as never), placed);
}
assert.equal(refreshedPayload(seen, contract({ value: 999, customerSignatures: { [CONTRACT_KEY]: ky('A') } })).value, 700, 'đã ký hợp đồng thì giữ nội dung');
const plain = contract({ partyASignature: ky('báo giá') });
assert.equal(withoutKeptSignatures(plain), plain, 'hợp đồng cũ giữ nguyên');
for (const [name, proof, sec] of [
  ['sai mã', proofOf(ky('A'), { token: 'st_khac_0123456789' }), secret()],
  ['mã đã thu hồi', proofOf(ky('A')), secret({ status: 'REVOKED' })],
  ['mã của loại khác', proofOf(ky('A')), secret({ docType: 'quote' })],
  ['chưa ký', proofOf({ signed: false }), secret()],
  ['đề nghị không có', proofOf(forDoc('paymentRequest', 'la', 'A')), secret()],
  ['nhầm loại', proofOf(forDoc('liquidation', 'p1', 'A')), secret()],
  ['signedFor hỏng', proofOf(ky('A', { signedFor: 'p1' })), secret()],
  ['quá lớn', proofOf(ky('A', { signatureDataUrl: 'x'.repeat(200_001) })), secret()],
] as Array<[string, Doc, Doc]>) assert.equal(signatureToKeep(proof, sec, base), null, name);
assert.equal(signatureToKeep(proofOf(ky('A')), secret(), null), null);
assert.ok(signatureToKeep(proofOf(ky('A', { signatureDataUrl: 'x'.repeat(137_000) })), secret(), base), 'ảnh lớn nhất trang ký cho phép');
const keptOnce = { ...base, customerSignatures: { p1: { ...ky('A'), keptAt: '2026-12-23T01:00:00.123456Z' } } };
assert.equal(isNewerSignature(keptOnce, 'p1', '2026-12-23T00:59:59.000Z'), false, 'sự kiện cũ tới sau');
assert.equal(isNewerSignature(keptOnce, 'p1', '2026-12-23T01:00:01.000Z'), true);
assert.equal(isNewerSignature(keptOnce, 'p2', '2026-12-23T00:00:00.000Z'), true);

console.log('signingSnapshot tests passed');
