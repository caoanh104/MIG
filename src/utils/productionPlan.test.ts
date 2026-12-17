/**
 * Kế hoạch sản xuất (tải so với công suất), mẫu kế hoạch R&D, chặn quét khi kế hoạch chưa duyệt,
 * hao phí hàng lỗi và chặn giao khách khi chưa nghiệm thu nội bộ. Chạy: tsx src/utils/productionPlan.test.ts
 */
import assert from 'node:assert/strict';
import type { PlanMilestone } from '../types/erp';
import {
  contractOrderQuantity,
  isRdTemplatePlan,
  milestoneLoad,
  planLoadSummary,
  productionPlanIssue,
  rdTemplateMilestones,
  scanPlanBlock,
  scanPlanOptions,
  SCAN_NO_PLAN,
  workingDaysBetween
} from './productionPlan';
import { bomUnitCost, defectWaste, internallyAcceptedLotIds, parseDocLines, splitFlowDocs, type FlowHandover } from './orderWaste';

// 2026-12-14 là thứ Hai, 2026-12-20 là Chủ nhật.
assert.equal(workingDaysBetween('2026-12-14', '2026-12-20'), 6, 'thứ 2 → CN: 6 ngày làm việc');
assert.equal(workingDaysBetween('2026-12-20', '2026-12-20'), 0, 'Chủ nhật không tính');
assert.equal(workingDaysBetween('2026-12-14', '2026-12-14'), 1);
assert.equal(workingDaysBetween('2026-12-15', '2026-12-14'), 0, 'ngày xong trước ngày bắt đầu');
assert.equal(workingDaysBetween('', '2026-12-14'), 0);

const ms = (id: string, extra: Partial<PlanMilestone>): PlanMilestone => ({
  id,
  title: id,
  owner: 'A',
  startDate: '2026-12-14',
  dueDate: '2026-12-19',
  ...extra
});

const ok = milestoneLoad(ms('a', { plannedQty: 500, capacityPerDay: 100, headcount: 5 }));
assert.equal(ok.days, 6);
assert.equal(ok.capacity, 600);
assert.equal(ok.loadPercent, 83.3);
assert.equal(ok.overloaded, false);
const over = milestoneLoad(ms('b', { plannedQty: 700, capacityPerDay: 100 }));
assert.equal(over.overloaded, true);
assert.equal(over.loadPercent, 116.7);
assert.equal(milestoneLoad(ms('c', {})).loadPercent, null, 'mốc không có số liệu sản xuất');

const summary = planLoadSummary(
  [
    ms('cat', { title: 'Cắt', plannedQty: 700, capacityPerDay: 100, headcount: 6, equipment: 'Máy SMT 1' }),
    ms('han', { title: 'Hàn', plannedQty: 300, capacityPerDay: 100, headcount: 5, equipment: 'máy smt 1, Lò hàn', startDate: '2026-12-17', dueDate: '2026-12-22' })
  ],
  8,
  2000
);
assert.equal(summary.peakHeadcount, 11, 'hai mốc chồng ngày cộng người');
assert.equal(summary.peakDay, '2026-12-17');
assert.equal(summary.headcountOverloaded, true);
assert.deepEqual(summary.equipmentClashes, ['máy smt 1']);
assert.ok(summary.warnings.some((w) => w.includes('Cắt') && w.includes('quá tải')));
assert.ok(summary.warnings.some((w) => w.includes('Quá tải nhân lực')));
assert.ok(summary.warnings.some((w) => w.includes('chưa đủ số lượng đặt hàng')));
assert.equal(summary.totalPlanned, 1000);
const calm = planLoadSummary([ms('x', { plannedQty: 100, capacityPerDay: 50, headcount: 2 })], 5, 100);
assert.deepEqual(calm.warnings, []);
assert.ok(planLoadSummary([ms('y', { plannedQty: 10 })]).warnings[0].includes('chưa nhập công suất'));

assert.equal(productionPlanIssue('MIG', [ms('a', {})]), '', 'MIG không bắt buộc');
assert.ok(productionPlanIssue('MVN', [ms('a', { plannedQty: 10, capacityPerDay: 5 })]).includes('MVN'));
assert.equal(productionPlanIssue('MVN', [ms('a', { plannedQty: 10, capacityPerDay: 5, headcount: 2, equipment: 'Chuyền 1' })]), '');
assert.equal(contractOrderQuantity([{ quantity: 10 }, { quantity: 5 }, {}]), 15);

// Mẫu kế hoạch R&D: 5 mốc nối tiếp, có giai đoạn.
const rd = rdTemplateMilestones('Lan', '2026-12-01', 1);
assert.deepEqual(rd.map((m) => m.phase), ['THIET_KE', 'MAU', 'THU_NGHIEM', 'HOAN_THIEN', 'CHUYEN_GIAO']);
assert.equal(rd[0].startDate, '2026-12-01');
assert.equal(rd[0].dueDate, '2026-12-15');
assert.equal(rd[1].startDate, '2026-12-16');
assert.ok(rd.every((m) => m.owner === 'Lan' && m.title));
assert.equal(isRdTemplatePlan({ orderType: 'NGHIEN_CUU_PHAT_TRIEN', milestones: rd }), true);
assert.equal(isRdTemplatePlan({ orderType: 'SAN_PHAM_MOI', milestones: rd }), false);
assert.equal(isRdTemplatePlan({ orderType: 'DON_PHAT_TRIEN', milestones: [ms('a', {})] }), false);

// Quét sản xuất chỉ khi có kế hoạch đã duyệt.
const plans = [
  { id: 'p1', entity: 'MVN' as const, status: 'APPROVED' as const },
  { id: 'p2', entity: 'MVN' as const, status: 'PENDING' as const },
  { id: 'p3', entity: 'MIG' as const, status: 'APPROVED' as const }
];
assert.deepEqual(scanPlanOptions(plans, 'MVN').map((p) => p.id), ['p1']);
assert.deepEqual(scanPlanOptions(plans, 'ALL').map((p) => p.id), ['p1', 'p3']);
assert.equal(scanPlanBlock(plans, 'MSG', ''), SCAN_NO_PLAN);
assert.ok(scanPlanBlock(plans, 'MVN', '').includes('Chọn kế hoạch'));
assert.ok(scanPlanBlock(plans, 'MVN', 'p2').includes('chưa được duyệt'));
assert.ok(scanPlanBlock(plans, 'MVN', 'p3').length > 0, 'kế hoạch pháp nhân khác');
assert.equal(scanPlanBlock(plans, 'MVN', 'p1'), '');

// Hao phí hàng lỗi.
const lots = [
  { quantityAccepted: 90, quantityRejected: 10 },
  { quantityAccepted: 95, quantityRejected: 5 }
];
const locked = { status: 'LOCKED' as const, total: 20_000_000, orderQuantity: 200 };
assert.equal(bomUnitCost(locked), 100_000);
assert.equal(bomUnitCost({ ...locked, status: 'DRAFT' }), null);
const waste = defectWaste(lots, locked);
assert.equal(waste.rejected, 15);
assert.equal(waste.total, 200);
assert.equal(waste.ratePercent, 7.5);
assert.equal(waste.value, 1_500_000);
const noCost = defectWaste(lots, null);
assert.equal(noCost.value, null);
assert.ok(noCost.costNote.includes('Chưa có BOM'));
assert.equal(defectWaste([], locked).ratePercent, 0);

// Giao khách: chỉ lô thuộc phiếu SX_KD đã nghiệm thu nội bộ.
const h = (status: FlowHandover['status'], lotIds: string[], type: FlowHandover['type'] = 'SX_KD') =>
  ({ type, status, lotIds } as FlowHandover);
const ids = internallyAcceptedLotIds([h('ACCEPTED', ['a', 'b']), h('RECEIVED', ['c']), h('ACCEPTED', ['d'], 'RD_TRANSFER')]);
assert.deepEqual([...ids].sort(), ['a', 'b']);

const split = splitFlowDocs([
  { kind: 'BOM', id: 'bom-1' },
  { kind: 'HANDOVER', id: 'ho-1', sentAt: '2026-12-01' },
  { kind: 'HANDOVER', id: 'ho-2', sentAt: '2026-12-02' },
  { kind: 'RD_PROGRESS', id: 'rdp-1' }
]);
assert.equal(split.bom?.id, 'bom-1');
assert.deepEqual(split.handovers.map((x) => x.id), ['ho-2', 'ho-1']);
assert.equal(split.progress.length, 1);

assert.deepEqual(parseDocLines('HDSD | https://a.b/c\n\n Gerber \nX|https://x?a=1|2'), [
  { name: 'HDSD', link: 'https://a.b/c' },
  { name: 'Gerber', link: '' },
  { name: 'X', link: 'https://x?a=1|2' }
]);

console.log('productionPlan.test.ts: passed');
