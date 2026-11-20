import assert from 'node:assert/strict';
import {
  canEnterProductionCost,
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

assert.equal(productionCostDocId('lead/01 x'), 'pcost-lead-01-x');
assert.equal(isProductionCostRecord({ recordKind: 'PRODUCTION_COST' }), true);
assert.equal(isProductionCostRecord({ recordKind: 'GATE_REVIEW' }), false);
assert.equal(isProductionCostRecord(null), false);

const records = [{ leadId: 'l1', costVnd: 5000 }, { leadId: 'l3', costVnd: 0 }];
const gate = productionCostGate({ id: 'l1' }, records);
assert.ok(gate.ok && gate.costVnd === 5000);
assert.equal(productionCostGate({ id: 'l2' }, records).ok, false);
assert.equal(productionCostGate({ id: 'l3' }, records).ok, false);

const waiting = leadsAwaitingCost(
  [{ id: 'l1', stage: 'PROPOSAL' }, { id: 'l2', stage: 'PROPOSAL' }, { id: 'l4', stage: 'WON' }, { id: 'l5', stage: 'LOST' }],
  records
);
assert.deepEqual(waiting.map((lead) => lead.id), ['l2']);

assert.equal(quoteCostIssue(1000, 5000), '');
assert.match(quoteCostIssue(0, 351000000), /351\.000\.000 đ/);
assert.match(quoteCostIssue(Number.NaN, 5000), /Chưa nhập giá vốn/);

console.log('productionCost.test.ts: ok');
