import assert from 'node:assert/strict';
import { decisionPayToIssue, issueDecisionPay } from './hrDecisionPay';
import type { HrDoc } from './hrOffice';

const dec = (body: Record<string, unknown>) => ({
  id: 'QD-MIG-2026-001', kind: 'DEC', entity: 'MIG', status: 'I', dept: 'PHONG_KINH_DOANH', owner: 'staff-1', viewers: [],
  body: { title: 'Tiếp nhận Trần Mẫu', note: '', code: 'QĐ-MIG-2026-001', seq: 1, year: 2026, ...body },
  by: 'hc-1', at: 'a', up: 'b'
});

function fakeStore(rows: Record<string, Record<string, unknown>>, deny = true) {
  const reads: string[] = [];
  const saved: HrDoc[] = [];
  return {
    reads,
    saved,
    deps: {
      read: async (id: string) => {
        reads.push(id);
        // Rules: đọc hồ sơ không tồn tại bị từ chối (resource != null).
        if (!rows[id]) {
          if (deny) throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
          return null;
        }
        return rows[id];
      },
      save: async (doc: HrDoc) => { saved.push(doc); },
      now: () => '2026-12-16T00:00:00.000Z'
    }
  };
}

// Quyết định không có lương (Tiếp nhận): không đọc phiếu lương, không ghi gì, không lỗi.
{
  const store = fakeStore({});
  const result = await issueDecisionPay('QD-MIG-2026-001', dec({ decisionType: 'TIEP_NHAN', hasPay: false }), 'I', store.deps);
  assert.equal(result, 'none');
  assert.deepEqual(store.reads, []);
  assert.deepEqual(store.saved, []);
}
// Quyết định cũ không có cờ hasPay cũng không đọc phiếu lương.
{
  const store = fakeStore({});
  assert.equal(await issueDecisionPay('QD-MIG-2026-001', dec({ decisionType: 'DIEU_CHUYEN' }), 'I', store.deps), 'none');
  assert.deepEqual(store.reads, []);
}
// Từ chối (X) hoặc không phải DEC: không đụng phiếu lương.
assert.equal(decisionPayToIssue('QD-1', dec({ hasPay: true }), 'X'), null);
assert.equal(decisionPayToIssue('REQ-1', { kind: 'REQ', body: { hasPay: true } }, 'I'), null);
assert.equal(decisionPayToIssue('QD-1', dec({ hasPay: true }), 'I'), 'pay-QD-1');

// Tăng lương có phiếu lương nháp: ban hành phiếu lương (status I), bỏ updatedAt, đặt up mới.
{
  const pay = {
    id: 'pay-QD-MIG-2026-001', kind: 'PAY', entity: 'MIG', status: 'D', dept: 'PHONG_KINH_DOANH', owner: '', viewers: [],
    body: { amount: 15000000, subject: 'staff-1' }, by: 'hc-1', at: 'a', up: 'b', ref: 'QD-MIG-2026-001', updatedAt: 'x'
  };
  const store = fakeStore({ 'pay-QD-MIG-2026-001': pay });
  const result = await issueDecisionPay('QD-MIG-2026-001', dec({ decisionType: 'TANG_LUONG', hasPay: true }), 'I', store.deps);
  assert.equal(result, 'issued');
  assert.deepEqual(store.reads, ['pay-QD-MIG-2026-001']);
  assert.equal(store.saved.length, 1);
  const saved = store.saved[0] as unknown as Record<string, unknown>;
  assert.equal(saved.status, 'I');
  assert.equal(saved.up, '2026-12-16T00:00:00.000Z');
  assert.equal('updatedAt' in saved, false);
  assert.deepEqual(saved.body, { amount: 15000000, subject: 'staff-1' });
  assert.equal(saved.ref, 'QD-MIG-2026-001');
}
// Phiếu lương đã ban hành rồi: không ghi lại.
{
  const store = fakeStore({ 'pay-QD-1': { kind: 'PAY', status: 'I', body: { amount: 1, subject: 's' } } });
  assert.equal(await issueDecisionPay('QD-1', dec({ hasPay: true }), 'I', store.deps), 'skipped');
  assert.deepEqual(store.saved, []);
}
// Đọc/ghi phiếu lương lỗi: hàm không ném lỗi, để tờ trình vẫn được chốt.
{
  const errors: unknown[] = [];
  const store = fakeStore({});
  const result = await issueDecisionPay('QD-1', dec({ hasPay: true }), 'I', { ...store.deps, onError: (e) => errors.push(e) });
  assert.equal(result, 'failed');
  assert.equal(errors.length, 1);
}

console.log('hrDecisionPay tests passed');
