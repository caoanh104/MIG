import assert from 'node:assert/strict';
import { canPostReceipt, contractCodeKey, contractCodeVariants, legacyContract, persistedWho, planReceipt, receiptView } from './receiptPosting';
import type { Doc, Who } from './orderFlow';

const NOW = '2026-12-22T03:00:00.000Z';
const KT = 'PHONG_TAI_CHINH_KE_TOAN';
const who = (extra: Doc = {}): Who => ({
  uid: 'u1', admin: false,
  actor: { email: 'ktt@mig.vn', fullName: 'KTT', role: 'DEPT_HEAD', departmentCode: KT, financeDuty: 'KE_TOAN_TRUONG', entity: 'ALL', status: 'ACTIVE', accountKind: 'STAFF', ...extra },
});
const payment = (extra: Doc = {}): Doc => ({ id: 'PT1', contractId: 'c1', amount: 400, entity: 'MVN', accountingStatus: 'PENDING_ACCOUNTING', ...extra });
const contract = (extra: Doc = {}): Doc => ({ id: 'c1', entity: 'MVN', value: 1000, paidAmount: 100, status: 'ACTIVE', ...extra });
const MARK: Doc = { by: 'KTT cũ', byUid: 'u0', at: '2026-12-20T03:00:00.000Z' };
const confirm = (w: Who, p: Doc | null, c: Doc | null, posted = false, input: Doc = {}) =>
  planReceipt(w, { action: 'CONFIRM', seen: p || {}, ...input }, p, c, posted ? MARK : null, NOW);
const code = (plan: ReturnType<typeof planReceipt>) => (plan.ok ? 'ok' : plan.code);

// Quyền
assert.equal(canPostReceipt(who()), true);
assert.equal(canPostReceipt(who({ role: 'STAFF', financeDuty: 'KE_TOAN_VIEN' })), false);
assert.equal(canPostReceipt(who({ financeDuty: undefined })), false, 'trưởng phòng chưa gắn chức danh Kế toán trưởng');
assert.equal(canPostReceipt(who({ financeDuty: undefined, canConfirmAccountingCash: true })), true);
assert.equal(canPostReceipt(who({ departmentCode: 'PHONG_KINH_DOANH' })), false);
assert.equal(canPostReceipt(who({ departmentCode: 'PHONG_KINH_DOANH', canConfirmAccountingCash: true })), false);
assert.equal(canPostReceipt(who({ status: 'LOCKED' })), false);
assert.equal(canPostReceipt(who({ accountKind: 'CUSTOMER' })), false);
assert.equal(canPostReceipt(who({ accountKind: 'PARTNER' })), false);
assert.equal(canPostReceipt(who({ departmentCode: 'BAN_TONG_GIAM_DOC', financeDuty: undefined })), true);
assert.equal(canPostReceipt(who({ role: 'SUPREME_ADMIN', departmentCode: '' })), true);
assert.equal(canPostReceipt({ uid: 'x', admin: false, actor: null }), false);
// Claim quản trị của ứng dụng khác, hoặc hồ sơ của email khác: không tin
assert.equal(canPostReceipt(persistedWho({ uid: 'x', admin: true, actor: null }, 'a@b.vn')), false);
assert.equal(canPostReceipt(persistedWho(who(), 'khac@mig.vn')), false);
assert.equal(canPostReceipt(persistedWho(who(), 'KTT@mig.vn')), true);

// Pháp nhân
assert.equal(code(confirm(who({ entity: 'MIG' }), payment(), contract())), 'permission-denied');
assert.equal(code(confirm(who({ entity: 'MVN' }), payment(), contract())), 'ok');
assert.equal(code(confirm(who(), payment(), contract({ entity: 'MIG' }))), 'failed-precondition', 'phiếu và hợp đồng khác pháp nhân');
assert.equal(code(confirm(who(), payment({ entity: undefined }), contract({ entity: undefined }))), 'ok', 'bản ghi cũ thiếu pháp nhân là MIG');
assert.equal(code(confirm(who(), payment({ entity: 'ALL' }), contract({ entity: 'ALL' }))), 'failed-precondition');

// Cộng tiền: lấy số trên máy chủ, bỏ qua số trình duyệt gửi
const done = confirm(who(), payment(), contract({ liquidation: { finalContractValue: 900, note: 'x' } }), false, { amount: 9999, paidAmount: 9999, invoiceNumber: ' HD1 ' });
assert.ok(done.ok);
assert.deepEqual(done.contract, { paidAmount: 500, remainingAmount: 500, updatedAt: NOW, liquidation: { finalContractValue: 900, note: 'x', paidAmount: 500, remainingAmount: 400 } });
assert.equal(done.payment?.accountingStatus, 'CONFIRMED_BY_ACCOUNTING');
assert.equal(done.payment?.confirmedByUid, 'u1');
assert.equal(done.payment?.invoiceNumber, 'HD1');
assert.equal('amount' in (done.payment || {}), false);
assert.equal(done.posting?.amount, 400);
assert.equal(done.posting?.contractId, 'c1');

const full = confirm(who(), payment({ amount: 900 }), contract());
assert.equal(full.ok && full.contract?.status, 'completed');
const refund = confirm(who(), payment({ paymentType: 'REFUND', amount: 300, paymentRequestId: 'r1' }), contract({ paidAmount: 500, paymentRequests: [{ id: 'r1', status: 'APPROVED' }] }));
assert.ok(refund.ok);
assert.equal(refund.contract?.paidAmount, 200);
assert.equal(refund.contract?.paymentRequests, undefined, 'hoàn tiền không đánh dấu đợt đã thu');
assert.equal(refund.posting?.amount, -300);
assert.equal(code(confirm(who(), payment({ paymentType: 'REFUND', amount: 300 }), contract())), 'failed-precondition', 'hoàn nhiều hơn số đã thu của hợp đồng');
assert.equal(code(confirm(who(), payment({ paymentType: 'REFUND', contractId: '', contractCode: '' }), null)), 'failed-precondition');
assert.equal(code(confirm(who(), payment({ paymentRequestId: 'r9' }), contract({ paymentRequests: [{ id: 'r1' }] }))), 'failed-precondition', 'đợt của hợp đồng khác');
assert.equal(code(confirm(who(), payment({ paymentRequestId: 'r9' }), contract())), 'failed-precondition');
const coded = contract({ paymentRequests: [{ id: 'r1', code: 'DN-1' }, { id: 'r2', code: 'DN-2' }] });
assert.equal(code(confirm(who(), payment({ paymentRequestId: 'r2', paymentRequestCode: 'DN-1' }), coded)), 'failed-precondition', 'mã đợt hiện trên phiếu khác đợt sẽ đánh dấu');
assert.equal(code(confirm(who(), payment({ paymentRequestId: 'r1', paymentRequestCode: 'DN-1' }), coded)), 'ok');
// Phiếu cũ chỉ ghi số hợp đồng: hợp đồng do người xác nhận chỉ ra phải khớp số
assert.equal(code(confirm(who(), payment({ contractId: '', contractCode: 'HD-A' }), contract({ code: 'HD-A' }))), 'ok');
assert.equal(code(confirm(who(), payment({ contractId: '', contractCode: 'HD-A' }), contract({ code: 'HD-B' }))), 'failed-precondition');
assert.equal(code(confirm(who(), payment({ contractId: '', contractCode: 'HD-A' }), contract())), 'failed-precondition');
assert.equal(code(confirm(who(), payment({ contractId: '', contractCode: '' }), contract({ code: 'HD-B' }))), 'failed-precondition');

// Hợp đồng cũ thiếu status, code, tên khách, paidAmount, value: chỉ thêm trường thu tiền
const old = confirm(who(), payment(), { id: 'c1', entity: 'MVN', totalValue: 1000 });
assert.ok(old.ok);
assert.deepEqual(old.contract, { paidAmount: 400, remainingAmount: 600, updatedAt: NOW });

// Đợt thanh toán
const requests = [{ id: 'r1', status: 'APPROVED' }, { id: 'r2', status: 'PENDING' }];
const pr = confirm(who(), payment({ paymentRequestId: 'r1' }), contract({ paymentRequests: requests }), false, { invoiceNumber: 'HD2' });
assert.equal(pr.ok && pr.posting?.paymentRequestId, 'r1', 'dấu lưu đợt đã thu');
assert.deepEqual(pr.ok && pr.contract?.paymentRequests, [{ id: 'r1', status: 'PAID', invoiceNumber: 'HD2' }, { id: 'r2', status: 'PENDING' }]);
const invoice = planReceipt(who(), { action: 'INVOICE', invoiceNumber: 'GIA' }, payment({ paymentRequestId: 'r1', invoiceNumber: 'HD3' }), contract({ paymentRequests: requests }), null, NOW);
assert.deepEqual(invoice.ok && invoice.contract, { paymentRequests: [{ id: 'r1', status: 'APPROVED', invoiceNumber: 'HD3' }, requests[1]], updatedAt: NOW }, 'lấy số hóa đơn trên phiếu, không đụng số đã thu');
assert.equal(invoice.ok && invoice.payment, null);
assert.equal(invoice.ok && invoice.warning, undefined);
const unsynced = planReceipt(who(), { action: 'INVOICE', contractIssue: 'MVN có 2 hợp đồng cùng số HD-A.' }, payment({ contractId: '', contractCode: 'HD-A', paymentRequestId: 'r1', invoiceNumber: 'HD3' }), null, null, NOW);
assert.match((unsynced.ok && unsynced.warning) || '', /chưa chép sang đợt thanh toán.*2 hợp đồng cùng số/);
assert.equal(code(planReceipt(who({ role: 'STAFF', financeDuty: 'KE_TOAN_VIEN' }), { action: 'INVOICE' }, payment(), contract(), null, NOW)), 'permission-denied');

// Một phiếu chỉ cộng một lần
for (const again of [confirm(who(), payment({ accountingStatus: 'CONFIRMED_BY_ACCOUNTING' }), contract(), true), confirm(who(), payment({ accountingStatus: 'CONFIRMED_BY_ACCOUNTING' }), contract()), confirm(who(), payment({ status: 'CONFIRMED' }), contract())]) {
  assert.deepEqual(again, { ok: true, already: true, payment: null, contract: null, posting: null });
}
// Đã có dấu cộng mà phiếu bị ghi lại thành chờ: chỉ trả phiếu về đã xác nhận, giữ người và giờ cũ
const healed = confirm(who(), payment({ status: 'REQUESTED' }), contract(), true, { seen: undefined });
assert.ok(healed.ok && healed.already);
assert.equal(healed.contract, null);
assert.equal(healed.posting, null);
assert.equal(healed.payment?.accountingStatus, 'CONFIRMED_BY_ACCOUNTING');
assert.equal(healed.payment?.confirmedByUid, 'u0');
assert.equal(healed.payment?.invoiceNumber, '');
const healedInvoice = confirm(who(), payment(), contract(), true, { invoiceNumber: 'HD9' });
assert.equal(healedInvoice.ok && healedInvoice.payment?.invoiceNumber, 'HD9', 'phiếu thiếu số thì nhận số vừa nhập');
const kept = confirm(who(), payment({ invoiceNumber: 'HD-CU' }), contract(), true, { invoiceNumber: 'HD9', invoiceDate: '1/1/2027' });
assert.equal(kept.ok && kept.payment?.invoiceNumber, 'HD-CU', 'không ghi đè số đã có');
assert.equal(kept.ok && kept.payment?.invoiceDate, '1/1/2027');
assert.equal(code(confirm(who(), payment({ accountingStatus: 'REJECTED' }), contract(), true)), 'failed-precondition');
assert.deepEqual(receiptView(contract({ code: 'HD', notes: 'x' }), { paidAmount: 7 }, 'contract'), { paidAmount: 7, status: 'ACTIVE' });
assert.deepEqual(receiptView(payment({ amount: 5 }), healed.payment, 'payment')?.status, 'CONFIRMED');
assert.equal(receiptView(null, null, 'contract'), null);

// Phiếu bị sửa sau khi người xác nhận mở màn hình: không cộng
for (const changed of [{ amount: 401 }, { contractId: 'c2' }, { contractCode: 'HD-9' }, { paymentType: 'REFUND' }, { paymentRequestId: 'r1' }]) {
  assert.equal(code(confirm(who(), payment(changed), contract(), false, { seen: payment() })), 'failed-precondition', JSON.stringify(changed));
}
assert.equal(code(confirm(who(), payment(), contract(), false, { seen: undefined })), 'invalid-argument');
assert.equal(code(confirm(who(), payment({ contractCode: 'HD-B' }), contract({ code: 'HD-A' }))), 'failed-precondition', 'số hợp đồng trên phiếu khác hợp đồng được gắn');
assert.equal(code(confirm(who(), payment({ contractCode: 'HD-A' }), contract({ code: 'HD-A' }))), 'ok');

// Khôi phục: chép số hóa đơn sang đợt đang trống của đúng hợp đồng; số cũ quá dài không chặn
const long = 'x'.repeat(70);
const requestsOf = (invoiceNumber?: string) => contract({ paymentRequests: [{ id: 'r1', status: 'PAID', ...(invoiceNumber ? { invoiceNumber } : {}) }] });
const heal = (p: Doc, c: Doc, mark: Doc, input: Doc = {}) => planReceipt(who(), { action: 'CONFIRM', ...input }, payment({ paymentRequestId: 'r1', ...p }), c, { ...MARK, contractId: 'c1', paymentRequestId: 'r1', ...mark }, NOW);
const copied = heal({}, requestsOf(), {}, { invoiceNumber: 'HD9' });
assert.deepEqual(copied.ok && copied.contract, { paymentRequests: [{ id: 'r1', status: 'PAID', invoiceNumber: 'HD9' }], updatedAt: NOW });
for (const none of [heal({}, requestsOf('HD-CU'), {}, { invoiceNumber: 'HD9' }), heal({}, requestsOf(), { contractId: 'khac' }, { invoiceNumber: 'HD9' }), heal({}, requestsOf(), { paymentRequestId: '' }, { invoiceNumber: 'HD9' }), heal({}, requestsOf(), { paymentRequestId: undefined }, { invoiceNumber: 'HD9' }), heal({}, requestsOf(), {})]) {
  assert.equal(none.ok, true);
  assert.equal(none.ok && none.contract, null);
}
const two = contract({ paymentRequests: [{ id: 'r1', status: 'PAID' }, { id: 'r2' }] });
const moved = heal({ paymentRequestId: 'r2' }, two, {}, { invoiceNumber: 'HD9' });
assert.deepEqual(moved.ok && moved.contract?.paymentRequests, [{ id: 'r1', status: 'PAID', invoiceNumber: 'HD9' }, { id: 'r2' }], 'theo đợt trong dấu, không theo đợt vừa đổi trên phiếu');
const late = planReceipt(who(), { action: 'INVOICE' }, payment({ paymentRequestId: 'r2', invoiceNumber: 'HD8', status: 'CONFIRMED' }), two, { ...MARK, contractId: 'c1', paymentRequestId: 'r1' }, NOW);
assert.deepEqual(late.ok && late.contract?.paymentRequests, [{ id: 'r1', status: 'PAID', invoiceNumber: 'HD8' }, { id: 'r2' }], 'nhập hóa đơn sau cũng theo dấu');
const unmarked = planReceipt(who(), { action: 'INVOICE' }, payment({ paymentRequestId: 'r2', invoiceNumber: 'HD8' }), two, { ...MARK, contractId: 'c1', paymentRequestId: '' }, NOW);
assert.equal(unmarked.ok && unmarked.contract, null);
assert.equal(unmarked.ok && unmarked.warning, undefined, 'lúc cộng tiền không gắn đợt nào thì không báo');
const lost = planReceipt(who(), { action: 'INVOICE' }, payment({ paymentRequestId: '', invoiceNumber: 'HD8' }), two, { ...MARK, contractId: 'c1', paymentRequestId: 'r9' }, NOW);
assert.match((lost.ok && lost.warning) || '', /chưa chép sang đợt thanh toán/, 'đợt trong dấu không còn trên hợp đồng');
const longKept = heal({ invoiceNumber: long, invoiceDate: long }, requestsOf('có rồi'), {}, { invoiceNumber: long, invoiceDate: long });
assert.equal(longKept.ok && longKept.payment?.invoiceNumber, long);
assert.equal(code(confirm(who(), payment({ invoiceNumber: long }), contract(), false, { invoiceNumber: long })), 'ok');
assert.equal(code(heal({}, requestsOf(), {}, { invoiceNumber: long })), 'invalid-argument');

// Phiếu cũ chỉ ghi số hợp đồng
const oldPay = payment({ contractId: undefined, contractCode: 'HD-A' });
const same = (id: string, entity?: string): Doc => ({ id, code: 'HD-A', ...(entity ? { entity } : {}) });
assert.equal(legacyContract(oldPay, [same('a', 'MVN'), same('b', 'MIG')], 'a').contract?.id, 'a', 'cùng số ở pháp nhân khác không cản');
assert.match(legacyContract(oldPay, [same('a', 'MVN'), same('b', 'MIG')], 'b').issue, /Tải lại trang/);
assert.match(legacyContract(oldPay, [same('a', 'MVN')], undefined).issue, /Tải lại trang/);
assert.match(legacyContract(oldPay, [same('a', 'MVN'), same('c', 'MVN')], 'a').issue, /có 2 hợp đồng cùng số HD-A.*Gắn phiếu/);
assert.match(legacyContract(oldPay, [same('b', 'MIG')], 'b').issue, /Không tìm thấy hợp đồng HD-A của MVN/);
assert.equal(legacyContract(payment({ entity: undefined, contractId: '', contractCode: 'HD-A' }), [same('b')], 'b').contract?.id, 'b');
assert.deepEqual(legacyContract(payment({ contractCode: 'HD-A' }), [], 'x'), { contract: null, issue: '' }, 'phiếu có contractId không dùng đường này');
assert.equal(code(confirm(who(), oldPay, null, false, { contractIssue: 'Gắn phiếu trước' })), 'failed-precondition');

// Số hợp đồng cũ gõ thừa dấu cách (đầu, cuối, giữa) vẫn là cùng một số
assert.equal(contractCodeKey('  09 /2026/HĐKT /MIG  '), '09 /2026/HĐKT /MIG');
assert.equal(contractCodeKey('HD  A\u00a0 1'), 'HD A 1');
assert.equal(contractCodeKey(undefined), '');
assert.deepEqual(contractCodeVariants(' HD  A '), [' HD  A ', 'HD  A', 'HD A']);
assert.deepEqual(contractCodeVariants('HD-A'), ['HD-A']);
const spaced = (id: string, text: string): Doc => ({ id, code: text, entity: 'MVN' });
assert.equal(legacyContract(oldPay, [spaced('a', ' HD-A ')], 'a').contract?.id, 'a', 'hợp đồng lưu số có dấu cách đầu cuối');
assert.equal(legacyContract(payment({ contractId: undefined, contractCode: 'HD  A' }), [spaced('a', 'HD A')], 'a').contract?.id, 'a', 'thừa dấu cách ở giữa');
assert.match(legacyContract(oldPay, [spaced('a', 'HD-A'), spaced('c', 'HD-A ')], 'a').issue, /có 2 hợp đồng cùng số HD-A/, 'hai cách viết của cùng một số vẫn là trùng số');
assert.match(legacyContract(oldPay, [spaced('a', 'HD-AB')], 'a').issue, /Không tìm thấy hợp đồng HD-A của MVN/, 'số khác thì không nhận');
// Phiếu có contractId: số trên phiếu và trên hợp đồng chỉ lệch dấu cách thì không coi là gắn nhầm
assert.equal(code(confirm(who(), payment({ contractCode: 'HD  A' }), contract({ code: ' HD A ' }))), 'ok');
assert.equal(code(confirm(who(), payment({ contractCode: 'HD A' }), contract({ code: 'HD B' }))), 'failed-precondition');
// Số hóa đơn nhập sau của phiếu cũ: số hợp đồng lệch dấu cách vẫn chép sang đúng đợt thanh toán
const spacedInvoice = planReceipt(
  who(), { action: 'INVOICE' },
  payment({ contractId: undefined, contractCode: 'HD  A', paymentRequestId: 'r1', invoiceNumber: 'HD9' }),
  contract({ code: ' HD A ', paymentRequests: [{ id: 'r1', status: 'PAID' }] }), null, NOW
);
assert.deepEqual(spacedInvoice.ok && spacedInvoice.contract?.paymentRequests, [{ id: 'r1', status: 'PAID', invoiceNumber: 'HD9' }]);
assert.equal(spacedInvoice.ok && spacedInvoice.warning, undefined);

// Từ chối
assert.equal(code(confirm(who(), null, null)), 'not-found');
assert.equal(code(confirm(who(), payment(), null)), 'not-found');
assert.equal(code(confirm(who(), payment({ contractId: '', contractCode: '' }), null)), 'ok', 'phiếu không gắn hợp đồng');
assert.equal(code(confirm(who(), payment({ accountingStatus: 'REJECTED' }), contract())), 'failed-precondition');
for (const amount of [0, -5, Number.NaN, 'abc', undefined]) assert.equal(code(confirm(who(), payment({ amount }), contract())), 'failed-precondition');
assert.equal(code(planReceipt(who(), { action: 'XOA' }, payment(), contract(), null, NOW)), 'invalid-argument');
assert.equal(code(confirm(who(), payment(), contract(), false, { invoiceNumber: 'x'.repeat(65) })), 'invalid-argument');
console.log('receiptPosting.test.ts ok');
