import assert from 'node:assert/strict';
import { paperRef, paperView, planPaperDecision } from './contractPaperDecision';
import type { Doc, Who } from './orderFlow';

const NOW = '2026-12-23T03:00:00.000Z';
const KT = 'PHONG_TAI_CHINH_KE_TOAN';
const who = (extra: Doc = {}): Who => ({
  uid: 'u1', admin: false,
  actor: { id: 'p1', email: 'ktt@mig.vn', fullName: 'KTT', role: 'DEPT_HEAD', departmentCode: KT, financeDuty: 'KE_TOAN_TRUONG', entity: 'ALL', status: 'ACTIVE', accountKind: 'STAFF', ...extra },
});
const slip = (extra: Doc = {}): Doc => ({ id: 'apr-1', sourceType: 'payment_request', sourceId: 'c1/r1', entity: 'MVN', requesterUid: 'kd', status: 'Chờ phê duyệt', ...extra });
const contract = (extra: Doc = {}): Doc => ({
  id: 'c1', entity: 'MVN', value: 1000, paidAmount: 100, approvalStatus: 'APPROVED', notes: 'giữ',
  paymentRequests: [{ id: 'r1', status: 'PENDING', requestedAmount: 300 }, { id: 'r2', status: 'PENDING' }],
  acceptances: [{ id: 'a1', status: 'SIGNED', approvalStatus: 'PENDING' }, { id: 'a2', approvalStatus: 'PENDING' }], ...extra
});
const YES = { decision: 'Đã phê duyệt' };
const NO = { decision: 'Từ chối', reason: ' Sai số tiền ' };
const run = (w: Who, input: Doc, s: Doc | null = slip(), c: Doc | null = contract()) => planPaperDecision(w, input, s, c, NOW);
const code = (plan: ReturnType<typeof run>) => (plan.ok ? 'ok' : plan.code);

// Quyền: chỉ Kế toán trưởng, Ban TGĐ, quản trị
assert.equal(code(run(who(), YES)), 'ok');
assert.equal(code(run(who({ role: 'STAFF', financeDuty: 'KE_TOAN_VIEN' }), YES)), 'permission-denied');
assert.equal(code(run(who({ role: 'STAFF', financeDuty: 'KE_TOAN_VIEN' }), NO)), 'permission-denied');
assert.equal(code(run(who({ financeDuty: 'KE_TOAN_VIEN' }), YES)), 'permission-denied', 'trưởng phòng chưa là Kế toán trưởng');
assert.equal(code(run(who({ departmentCode: 'PHONG_KINH_DOANH' }), YES)), 'permission-denied');
assert.equal(code(run(who({ status: 'LOCKED' }), YES)), 'permission-denied');
assert.equal(code(run(who({ departmentCode: 'BAN_TONG_GIAM_DOC', financeDuty: undefined }), YES)), 'ok');
assert.equal(code(run({ uid: 'x', admin: false, actor: null }, YES)), 'permission-denied');
assert.equal(code(run(who({ entity: 'MIG' }), YES)), 'permission-denied', 'khác pháp nhân');
assert.equal(code(run(who(), YES, slip({ requesterUid: 'u1' }))), 'permission-denied', 'không tự duyệt');
assert.equal(code(run(who(), YES, slip({ requesterUid: 'p1' }))), 'permission-denied', 'mã hồ sơ khác mã đăng nhập');
assert.equal(code(run(who(), YES, slip({ createdByUid: 'u1' }))), 'permission-denied');

// Đầu vào và nguồn
assert.equal(code(run(who(), { decision: 'APPROVED' })), 'invalid-argument');
assert.equal(code(run(who(), { decision: 'Từ chối', reason: ' ' })), 'invalid-argument');
assert.equal(code(run(who(), { ...NO, reason: 'x'.repeat(2001) })), 'invalid-argument');
assert.equal(code(run(who(), YES, null)), 'not-found');
assert.equal(code(run(who(), YES, slip(), null)), 'not-found');
assert.equal(code(run(who(), YES, slip({ sourceType: 'erp_contracts', sourceId: 'c1' }))), 'failed-precondition', 'không duyệt được hợp đồng qua đường này');
assert.equal(code(run(who(), YES, slip({ sourceId: 'c1/r9' }))), 'not-found');
assert.equal(code(run(who(), YES, slip({ entity: 'MIG' }))), 'failed-precondition');
assert.equal(code(run(who(), YES, slip({ entity: undefined }), contract({ entity: undefined }))), 'ok', 'bản ghi cũ thiếu pháp nhân là MIG');
assert.equal(paperRef(slip({ sourceId: 'c1' })), null);
assert.equal(paperRef(slip({ sourceId: 'a/b/c' })), null);

// Chỉ đổi đúng một giấy, không nhận trường nào khác từ trình duyệt
const yes = run(who(), { ...YES, paidAmount: 9, status: 'x' });
assert.ok(yes.ok);
assert.deepEqual(yes.contract, { paymentRequests: [{ id: 'r1', status: 'APPROVED', requestedAmount: 300 }, { id: 'r2', status: 'PENDING' }], updatedAt: NOW });
assert.equal(yes.approval?.status, 'Đã phê duyệt');
assert.equal(yes.approval?.decidedByUid, 'u1');
assert.equal(yes.approval?.approverEntity, 'ALL');
assert.equal('rejectReason' in (yes.approval || {}), false);
const no = run(who(), NO);
assert.deepEqual(no.ok && (no.contract?.paymentRequests as Doc[])[0].status, 'REJECTED');
assert.equal(no.ok && no.approval?.rejectReason, 'Sai số tiền');
const accept = run(who(), YES, slip({ sourceType: 'acceptance', sourceId: 'c1/a2' }));
assert.deepEqual(accept.ok && accept.contract, { acceptances: [{ id: 'a1', status: 'SIGNED', approvalStatus: 'PENDING' }, { id: 'a2', approvalStatus: 'APPROVED' }], updatedAt: NOW }, 'không ký thay Bên B');
const refuse = run(who(), NO, slip({ sourceType: 'acceptance', sourceId: 'c1/a1' }));
assert.deepEqual(refuse.ok && (refuse.contract?.acceptances as Doc[])[0], { id: 'a1', status: 'PENDING', approvalStatus: 'REJECTED' });
assert.deepEqual(paperView(slip(), contract(), { contract: yes.contract }), { paymentRequests: yes.contract?.paymentRequests, updatedAt: NOW });

// Tiền đã về trước khi duyệt
const paid = contract({ paymentRequests: [{ id: 'r1', status: 'PAID' }] });
const late = run(who(), YES, slip(), paid);
assert.equal(late.ok && late.approval?.status, 'Đã phê duyệt');
assert.equal(late.ok && late.contract, null, 'giữ nguyên đã thu');
assert.equal(code(run(who(), NO, slip(), paid)), 'failed-precondition');

// Bấm lại, và hoàn tất tờ trình ghi dở trước đây
const done = slip({ status: 'Đã phê duyệt' });
const heal = run(who(), YES, done);
assert.equal(heal.ok && heal.already, true);
assert.equal(heal.ok && heal.approval, null, 'giữ người và giờ duyệt cũ');
assert.equal(heal.ok && (heal.contract?.paymentRequests as Doc[])[0].status, 'APPROVED');
const again = run(who(), YES, done, contract({ paymentRequests: [{ id: 'r1', status: 'APPROVED' }] }));
assert.deepEqual(again, { ok: true, already: true, approval: null, contract: null });
assert.equal(code(run(who(), NO, done)), 'failed-precondition', 'không đảo quyết định đã chốt');
console.log('contractPaperDecision.test.ts ok');
