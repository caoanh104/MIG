/** Chạy: tsx src/utils/orderOffice.test.ts */
import assert from 'node:assert/strict';
import {
  linkToOrder,
  officeQueue,
  orderRegisterQueries,
  planAlerts,
  sealListQuery,
  sortInvests,
  splitDeptDocs,
  type DeptDoc,
} from './orderOffice';
import { buildSealRequest } from './officeRegister';

const ct = { id: 'ct-1', code: 'HD-1', entity: 'MIG' as const };
const staff = (extra: Record<string, unknown> = {}) => ({ status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG', ...extra });

// Truy vấn sổ công văn của đơn phải mang điều kiện rules chứng minh được.
assert.deepEqual(orderRegisterQueries(staff(), 'u1', ct), [
  { equals: [{ field: 'entity', value: 'MIG' }, { field: 'contractId', value: 'ct-1' }], arrayContains: { field: 'uids', value: 'u1' } },
]);
assert.deepEqual(orderRegisterQueries(staff({ departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' }), 'vp', ct), [
  { equals: [{ field: 'entity', value: 'MIG' }, { field: 'contractId', value: 'ct-1' }] },
]);
assert.deepEqual(orderRegisterQueries(staff({ entity: 'MVN' }), 'u2', ct), [], 'Khác pháp nhân không truy vấn');
assert.deepEqual(orderRegisterQueries(staff({ departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', entity: 'MVN' }), 'vp', ct), []);
assert.deepEqual(orderRegisterQueries(staff({ entity: 'ALL' }), 'u3', ct), [
  { equals: [{ field: 'contractId', value: 'ct-1' }], arrayContains: { field: 'uids', value: 'u3' } },
]);
assert.deepEqual(orderRegisterQueries(staff({ status: 'LOCKED' }), 'u1', ct), []);
assert.deepEqual(orderRegisterQueries(staff({ accountKind: 'CUSTOMER' }), 'u1', ct), []);
assert.equal(sealListQuery(staff({ entity: 'MVN' }), ct), null);
assert.deepEqual(sealListQuery(staff(), ct)?.equals.map((e) => e.value), ['MIG', 'SEAL']);

// Gắn đề nghị đóng dấu với đơn.
const req = buildSealRequest({
  id: 'sreq-abc', entity: 'MIG', mode: 'DONG', sealId: 'seal-1', sealName: 'Dấu công ty', keeperUid: 'vp', keeperName: 'VP',
  summary: 'HD-1: Hợp đồng', pages: 3, copies: 2, reason: 'Ký với khách', libraryFileId: '', libraryTitle: '',
}, { uid: 'kd', name: 'KD' }, '2026-12-17T03:00:00.000Z');
const linked = linkToOrder(req, ct, 'HOP_DONG');
assert.equal(linked.contractId, 'ct-1');
assert.equal(linked.orderDocKind, 'HOP_DONG');
assert.equal(linked.status, 'C');
assert.equal(linkToOrder(req, ct, 'XYZ' as never).orderDocKind, 'KHAC');

// Cảnh báo từ kế hoạch sản xuất.
const plan = {
  availableHeadcount: 5,
  milestones: [
    { id: 'm1', title: 'SMT', owner: '', startDate: '2026-12-21', dueDate: '2026-12-22', plannedQty: 1000, capacityPerDay: 100, headcount: 4, equipment: 'Chuyền 1' },
    { id: 'm2', title: 'Lắp ráp', owner: '', startDate: '2026-12-22', dueDate: '2026-12-23', plannedQty: 100, capacityPerDay: 100, headcount: 3, equipment: 'Chuyền 1' },
  ],
};
const alerts = planAlerts(plan);
assert.equal(alerts.source, 'CONG_SUAT');
assert.equal(alerts.invest.length, 2, JSON.stringify(alerts));
assert.match(alerts.headcount, /cần 7 người/);
assert.deepEqual(planAlerts(null), { invest: [], headcount: '', source: '' });
const calm = planAlerts({ availableHeadcount: 10, milestones: [plan.milestones[1]] });
assert.deepEqual(calm, { invest: [], headcount: '', source: '' });

// Bàn việc Văn phòng.
const docs = [
  { id: 'lgr-ct-1', kind: 'LEGAL_REVIEW', status: 'REQUESTED', contractId: 'ct-1', contractCode: 'HD-1', entity: 'MIG' },
  { id: 'lgr-ct-2', kind: 'LEGAL_REVIEW', status: 'OK', contractId: 'ct-2', contractCode: 'HD-2', entity: 'MIG' },
  { id: 'arc-ct-3', kind: 'ARCHIVE', status: 'HANDED', contractId: 'ct-3', contractCode: 'HD-3', entity: 'MIG' },
  { id: 'arc-ct-4', kind: 'ARCHIVE', status: 'ARCHIVED', contractId: 'ct-4', contractCode: 'HD-4', entity: 'MIG' },
] as DeptDoc[];
const q = officeQueue(docs, [
  { id: 'ct-3', code: 'HD-3', status: 'completed', entity: 'MIG' },
  { id: 'ct-4', code: 'HD-4', status: 'liquidated', entity: 'MIG' },
  { id: 'ct-5', code: 'HD-5', status: 'terminated', entity: 'MIG' },
  { id: 'ct-6', code: 'HD-6', status: 'active', entity: 'MIG' },
]);
assert.deepEqual(q.legal.map((d) => d.id), ['lgr-ct-1']);
assert.deepEqual(q.archive.map((d) => d.id), ['arc-ct-3']);
assert.deepEqual(q.notHanded.map((d) => d.id), ['ct-5']);

const split = splitDeptDocs([...docs, { id: 'inv-1', kind: 'INVEST', status: 'DRAFT', updatedAt: '1' }, { id: 'inv-2', kind: 'INVEST', status: 'SUBMITTED', updatedAt: '2' }]);
assert.equal(split.legal?.id, 'lgr-ct-1');
assert.deepEqual(split.invests.map((d) => d.id), ['inv-2', 'inv-1']);
assert.deepEqual(sortInvests([
  { id: 'a', status: 'DONE' }, { id: 'b', status: 'SUBMITTED' }, { id: 'c', status: 'IMPLEMENTING' },
] as DeptDoc[]).map((d) => d.id), ['b', 'c', 'a']);

console.log('orderOffice.test.ts: ok');
