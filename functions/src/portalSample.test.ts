/**
 * Khách tự xác nhận hàng mẫu trên cổng (logic thuần). Chạy: tsx functions/src/portalSample.test.ts
 */
import assert from 'node:assert/strict';
import { parsePortalSampleRequest, planPortalSampleConfirm, type PortalSampleRequest } from './portalSample';

const NOW = '2026-12-17T03:00:00.000Z';
const contract = { id: 'ct-1', code: 'HD-1', entity: 'MIG', viewerEmails: ['khach@a.vn'] };
const ready = {
  id: 'plan-1', planId: 'plan-1', contractId: 'ct-1', entity: 'MIG', sampleRequired: true, sampleStatus: 'QA_PASS',
  customerDecision: '', customerNote: '', massOpen: false, boardQuality: { by: 'Ban TGĐ', byUid: 'b', at: NOW, note: '' }
};
const req = (extra: Partial<PortalSampleRequest> = {}): PortalSampleRequest =>
  ({ contractId: 'ct-1', sampleId: 'plan-1', decision: 'APPROVED', note: '', ...extra });
const plan = (over: Record<string, unknown> = {}) =>
  planPortalSampleConfirm({
    request: req(),
    contract,
    acceptance: ready,
    email: 'khach@a.vn',
    emailVerified: true,
    uid: 'u-khach',
    name: 'Anh Khách',
    now: NOW,
    ...over
  } as Parameters<typeof planPortalSampleConfirm>[0]);

// ---- Dữ liệu gửi lên ----
assert.equal(parsePortalSampleRequest({ contractId: 'ct-1', sampleId: 'plan-1', decision: 'APPROVED' }).ok, true, 'đồng ý không cần ý kiến');
assert.equal(parsePortalSampleRequest({ contractId: 'ct-1', sampleId: 'plan-1', decision: 'REJECTED', note: '  ' }).ok, false, 'không đồng ý phải có lý do');
assert.equal(parsePortalSampleRequest({ contractId: 'ct-1', sampleId: 'plan-1', decision: 'REJECTED', note: 'Màu sai' }).ok, true);
assert.equal(parsePortalSampleRequest({ contractId: 'ct-1', sampleId: 'plan-1', decision: 'OK' }).ok, false);
assert.equal(parsePortalSampleRequest({ contractId: 'a/b', sampleId: 'plan-1', decision: 'APPROVED' }).ok, false);
assert.equal(parsePortalSampleRequest({ contractId: 'ct-1', sampleId: '', decision: 'APPROVED' }).ok, false);
assert.equal(parsePortalSampleRequest({ contractId: 'ct-1', sampleId: 'plan-1', decision: 'APPROVED', note: 'x'.repeat(2001) }).ok, false);
assert.equal(parsePortalSampleRequest(null).ok, false);

// ---- Được phép ----
const ok = plan();
assert.ok(ok.ok, JSON.stringify(ok));
if (ok.ok) {
  assert.equal(ok.update.sampleStatus, 'PASSED');
  assert.equal(ok.update.massOpen, true);
  assert.equal(ok.update.customerDecision, 'APPROVED');
  assert.ok(String(ok.update.customerNote).length > 0, 'luôn có ghi chú (rules và màn nội bộ cần)');
  assert.deepEqual(ok.update.customerConfirm, {
    mode: 'CUSTOMER', by: 'Anh Khách', byUid: 'u-khach', email: 'khach@a.vn', at: NOW, decision: 'APPROVED', note: ok.update.customerNote
  });
  assert.equal(ok.update.updatedByUid, 'u-khach');
}
const no = plan({ request: req({ decision: 'REJECTED', note: 'Màu chưa đúng' }) });
assert.ok(no.ok && no.update.sampleStatus === 'FAILED' && no.update.massOpen === false && no.update.customerNote === 'Màu chưa đúng',
  'không đồng ý: mẫu về không đạt để làm lại');

// ---- Bị từ chối ----
const code = (r: ReturnType<typeof plan>) => (r.ok ? 'ok' : r.code);
assert.equal(code(plan({ email: 'la@a.vn' })), 'permission-denied', 'email không nằm trong viewerEmails');
assert.equal(code(plan({ emailVerified: false })), 'failed-precondition', 'email chưa xác minh');
assert.equal(code(plan({ contract: null })), 'permission-denied');
assert.equal(code(plan({ acceptance: null })), 'not-found');
assert.equal(code(plan({ acceptance: { ...ready, contractId: 'ct-khac' } })), 'not-found', 'mẫu của hợp đồng khác');
assert.equal(code(plan({ acceptance: { ...ready, entity: 'MVN' } })), 'not-found', 'khác pháp nhân');
assert.equal(code(plan({ acceptance: { ...ready, boardQuality: null } })), 'failed-precondition', 'Ban TGĐ chưa duyệt chất lượng mẫu');
assert.equal(code(plan({ acceptance: { ...ready, sampleStatus: 'MADE' } })), 'failed-precondition', 'QA chưa ghi đạt');
assert.equal(code(plan({ acceptance: { ...ready, sampleRequired: false, sampleStatus: 'SKIPPED' } })), 'failed-precondition');
const twice = plan({ acceptance: { ...ready, sampleStatus: 'PASSED', customerDecision: 'APPROVED', massOpen: true } });
assert.ok(!twice.ok && twice.message.includes('một lần'), 'chỉ xác nhận một lần');

console.log('portalSample.test.ts: passed');
