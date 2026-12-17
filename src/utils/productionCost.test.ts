import assert from 'node:assert/strict';
import {
  canEnterProductionCost,
  canEnterTechCost,
  costSourceOf,
  productionCostFor,
  techCostDocId,
  isProductionCostRecord,
  leadsAwaitingCost,
  productionCostDocId,
  productionCostGate,
  productionCostIssue,
  quoteCostIssue
} from './productionCost';

const user = (role: string, departmentCode: string, entity = 'MIG', status = 'ACTIVE') =>
  ({ role, departmentCode, entity, status }) as never;

assert.equal(canEnterProductionCost(user('DEPT_HEAD', 'KHOI_SAN_XUAT_MES'), 'MIG'), true);
assert.equal(canEnterProductionCost(user('STAFF', 'KHOI_SAN_XUAT_MES'), undefined), true);
assert.equal(canEnterProductionCost(user('STAFF', 'KHOI_SAN_XUAT_MES', 'MVN'), 'MIG'), false);
assert.equal(canEnterProductionCost(user('STAFF', 'KHOI_SAN_XUAT_MES', 'ALL'), 'MSG'), true);
assert.equal(canEnterProductionCost(user('DEPT_HEAD', 'PHONG_KINH_DOANH'), 'MIG'), false);
assert.equal(canEnterProductionCost(user('DEPT_HEAD', 'BAN_TONG_GIAM_DOC'), 'MVN'), true);
assert.equal(canEnterProductionCost(user('STAFF', 'KHOI_SAN_XUAT_MES', 'MIG', 'LOCKED'), 'MIG'), false);
assert.equal(canEnterProductionCost(null, 'MIG'), false);

assert.equal(productionCostIssue({ costVnd: 0, leadTimeDays: 10, costNote: '' }), 'Nhập giá thành sản xuất lớn hơn 0.');
assert.equal(productionCostIssue({ costVnd: 1000, leadTimeDays: 0, costNote: '' }), 'Nhập thời gian sản xuất, tính bằng ngày.');
assert.equal(productionCostIssue({ costVnd: 1000, leadTimeDays: 1.5, costNote: '' }), 'Nhập thời gian sản xuất, tính bằng ngày.');
assert.equal(productionCostIssue({ costVnd: 1000, leadTimeDays: 30, costNote: 'x'.repeat(2001) }), 'Ghi chú tối đa 2000 ký tự.');
assert.equal(productionCostIssue({ costVnd: 1000, leadTimeDays: 30, costNote: 'ok' }), '');

// Ban Công nghệ / Trung tâm nghiên cứu PTSP đánh giá khả thi và chi phí đầu vào (bước I của lưu đồ).
assert.equal(canEnterTechCost(user('STAFF', 'KHOI_RD_CONG_NGHE'), 'MIG'), true);
assert.equal(canEnterTechCost(user('STAFF', 'KHOI_RD_CONG_NGHE', 'MVN'), 'MIG'), false);
assert.equal(canEnterTechCost(user('DEPT_HEAD', 'BAN_TONG_GIAM_DOC'), 'MSG'), true);
assert.equal(canEnterTechCost(user('DEPT_HEAD', 'KHOI_SAN_XUAT_MES'), 'MIG'), false);
assert.equal(canEnterTechCost(user('DEPT_HEAD', 'PHONG_KINH_DOANH'), 'MIG'), false);
assert.equal(canEnterTechCost(user('STAFF', 'KHOI_RD_CONG_NGHE', 'MIG', 'LOCKED'), 'MIG'), false);
assert.equal(productionCostIssue({ costVnd: 0, leadTimeDays: 10, costNote: 'x' }, 'CONG_NGHE'), 'Nhập chi phí đầu vào dự kiến lớn hơn 0.');
assert.equal(productionCostIssue({ costVnd: 10, leadTimeDays: 10, costNote: '  ' }, 'CONG_NGHE'), 'Ghi đánh giá khả thi: tính năng, yêu cầu kỹ thuật, rủi ro.');
assert.equal(productionCostIssue({ costVnd: 10, leadTimeDays: 10, costNote: 'BOM 120 linh kiện' }, 'CONG_NGHE'), '');
assert.equal(techCostDocId('lead/01'), 'ptech-lead-01');
assert.equal(costSourceOf({}), 'SAN_XUAT');
assert.equal(costSourceOf({ costSource: 'CONG_NGHE' }), 'CONG_NGHE');

assert.equal(productionCostDocId('lead/01 x'), 'pcost-lead-01-x');
assert.equal(isProductionCostRecord({ recordKind: 'PRODUCTION_COST' }), true);
assert.equal(isProductionCostRecord({ recordKind: 'GATE_REVIEW' }), false);
assert.equal(isProductionCostRecord(null), false);

const records = [
  { leadId: 'l1', costVnd: 5000, costSource: 'CONG_NGHE' },
  { leadId: 'l3', costVnd: 0, costSource: 'CONG_NGHE' },
  // Chỉ Quản lý sản xuất gửi (bản cũ không có costSource): chưa đủ để báo giá.
  { leadId: 'l2', costVnd: 9000 },
  { leadId: 'l6', costVnd: 7000, costSource: 'CONG_NGHE', feasible: false }
];
const gate = productionCostGate({ id: 'l1' }, records);
assert.ok(gate.ok && gate.costVnd === 5000);
const onlyProduction = productionCostGate({ id: 'l2' }, records);
assert.ok(!onlyProduction.ok && /Ban Công nghệ chưa đánh giá/.test(onlyProduction.message));
const zeroCost = productionCostGate({ id: 'l3' }, records);
assert.ok(!zeroCost.ok && /đã đánh giá/.test(zeroCost.message) && !/chưa đánh giá/.test(zeroCost.message));
// Cổng chỉ chặn lập báo giá: câu báo không được nói là chặn trình duyệt (tự mâu thuẫn với chú thích hàm).
for (const blocked of [onlyProduction, zeroCost]) {
  assert.ok(!blocked.ok && /lập báo giá/.test(blocked.message) && !/trình duyệt/.test(blocked.message), JSON.stringify(blocked));
}
const infeasible = productionCostGate({ id: 'l6' }, records);
assert.ok(!infeasible.ok && /không khả thi/.test(infeasible.message));
assert.equal(productionCostFor('l2', records)?.costVnd, 9000);
assert.equal(productionCostFor('l2', records, 'CONG_NGHE'), undefined);

const leadsOpen = [{ id: 'l1', stage: 'PROPOSAL' }, { id: 'l2', stage: 'PROPOSAL' }, { id: 'l4', stage: 'WON' }, { id: 'l5', stage: 'LOST' }];
assert.deepEqual(leadsAwaitingCost(leadsOpen, records, 'CONG_NGHE').map((lead) => lead.id), ['l2']);
assert.deepEqual(leadsAwaitingCost(leadsOpen, records).map((lead) => lead.id), ['l1']);

assert.equal(quoteCostIssue(1000, 5000), '');
assert.match(quoteCostIssue(0, 351000000), /351\.000\.000 đ/);
assert.match(quoteCostIssue(0, 1000), /Ban Công nghệ ước tính/);
assert.match(quoteCostIssue(Number.NaN, 5000), /Chưa nhập giá vốn/);

console.log('productionCost.test.ts: ok');
