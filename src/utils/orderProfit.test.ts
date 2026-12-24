import assert from 'node:assert/strict';
import { pnlView } from './orderFulfillment';
import {
  bookedContractCosts,
  canonicalProfit,
  orderPnlFigures,
  pnlForContract,
  projectEstimate,
  type LedgerCostEntry
} from './orderProfit';
import type { ProjectBomLine } from './projectBom';

const ledger: LedgerCostEntry[] = [
  { id: 'e1', code: 'PC-1', contractCode: 'HD-1', category: 'Mua linh kiện & BOM', amount: 100, status: 'APPROVED', debitAccount: '331' },
  { id: 'e2', code: 'PC-2', contractCode: 'HD-1', category: 'Chi phí R&D / Khuôn mẫu', amount: 50, status: 'PAID', debitAccount: '242' },
  // R&D cũ chưa định khoản: theo nhóm chi phí.
  { id: 'e3', code: 'PC-3', contractCode: 'HD-1', category: 'Chi phí R&D / Khuôn mẫu', amount: 20, status: 'APPROVED' },
  // Nhóm R&D nhưng kế toán định khoản sang 642: không phải 242.
  { id: 'e4', code: 'PC-4', contractCode: 'HD-1', category: 'Chi phí R&D / Khuôn mẫu', amount: 7, status: 'APPROVED', debitAccount: '642' },
  { id: 'e5', code: 'PC-5', contractCode: 'HD-1', amount: 999, status: 'PENDING', debitAccount: '242' },
  { id: 'e6', code: 'PC-6', contractCode: 'HD-1', amount: 300, status: 'APPROVED', debitAccount: '141' },
  { id: 'e7', code: 'PT-7', contractCode: 'HD-1', amount: 400, status: 'APPROVED', voucherKind: 'PHIEU_THU' },
  { id: 'e8', code: 'PC-8', contractCode: 'HD-2', amount: 11, status: 'APPROVED', debitAccount: '242' },
  { id: 'bank-catalogue-MIG', contractCode: 'HD-1', amount: 5, status: 'APPROVED' }
];

const booked = bookedContractCosts(ledger, 'HD-1');
assert.equal(booked.total, 177);
assert.equal(booked.rd242, 70);
assert.equal(booked.advances, 300);
assert.deepEqual(booked.rdEntries.map((e) => e.code), ['PC-2', 'PC-3']);
assert.equal(bookedContractCosts(ledger, '').total, 0);

// Bảng lãi lỗ đơn: số cũ (pnlView) + dòng R&D.
const pnl = {
  contractId: 'ct-1',
  plannedRevenue: 1000,
  plannedCost: 600,
  actualRevenue: 0,
  materials: 300,
  labour: 100,
  overhead: 0,
  logistics: 0,
  customsFees: 0,
  locked: false,
  updatedAt: '2026-12-01'
};
const figures = orderPnlFigures(pnl, { confirmedRevenue: 800, rdCost: 70 });
const legacy = pnlView({ ...pnl, actualRevenue: 800 });
assert.equal(figures.storedActualCost, legacy.actualCost);
assert.equal(figures.actualCost, legacy.actualCost + 70);
assert.equal(figures.actualMargin, legacy.actualMargin - 70);
assert.equal(figures.plannedMargin, legacy.plannedMargin);
assert.equal(figures.actualRevenue, 800);
// Đã khóa: doanh thu giữ số đã khóa, R&D vẫn cộng từ sổ.
const locked = orderPnlFigures({ ...pnl, locked: true, actualRevenue: 900 }, { confirmedRevenue: 800, rdCost: 70 });
assert.equal(locked.actualRevenue, 900);
assert.equal(locked.actualCost, 470);

// Ước tính KD07 (dùng chung cho tổng danh mục và thẻ dự án)
const line = (id: string, unitCost: number | null, quantity = 1): ProjectBomLine => ({
  id,
  itemCode: id,
  description: id,
  unit: 'Bộ',
  quantity,
  unitCost,
  costSource: unitCost == null ? 'MISSING' : 'CATALOG'
});
const fin = {
  contractValue: 1000,
  collectedAmount: 0,
  hardwareBomCost: 0,
  softwareCloudCost: 10,
  deploymentLaborCost: 20,
  commissionAndBonusCost: 0,
  warrantyReserveCost: 0
};
const est = projectEstimate({ fin, explicitBom: [], catalogBom: [line('a', 200, 2)], booked });
assert.equal(est.costReady, true);
assert.equal(est.bomValue, 400);
assert.equal(est.totalCost, 400 + 177 + 30);
assert.equal(est.netProfit, 1000 - 607);
assert.equal(est.rdCost, 70);
const notReady = projectEstimate({ fin, explicitBom: [], catalogBom: [line('a', null)], booked });
assert.equal(notReady.costReady, false);
assert.equal(notReady.netProfit, 0);
// Danh mục làm dự án lỗ vô lý mà đã có giá vốn lưu: dùng giá vốn đã lưu.
const stored = projectEstimate({
  fin: { ...fin, hardwareBomCost: 500 },
  explicitBom: [],
  catalogBom: [line('a', 2000)],
  booked: { total: 0, rd242: 0, advances: 0, rdEntries: [] }
});
assert.equal(stored.bomValue, 500);
assert.equal(stored.costReady, true);
// BOM sửa tay ưu tiên.
assert.equal(projectEstimate({ fin, explicitBom: [line('m', 50)], catalogBom: [line('a', 200)], booked }).bomValue, 50);

// Nguồn chuẩn
const withPnl = canonicalProfit({ pnl, confirmedRevenue: 800, estimate: est, contractValue: 1000 });
assert.equal(withPnl.basis, 'ACTUAL_SO_FAR');
assert.equal(withPnl.fromOrderPnl, true);
assert.equal(withPnl.cost, 470);
assert.equal(withPnl.margin, 330);
const planned = canonicalProfit({
  pnl: { ...pnl, materials: 0, labour: 0 },
  confirmedRevenue: 0,
  estimate: { ...est, rdCost: 0 },
  contractValue: 1000
});
assert.equal(planned.basis, 'PLANNED');
assert.equal(planned.margin, 400);
assert.equal(canonicalProfit({ pnl: { ...pnl, locked: true, actualRevenue: 900 }, confirmedRevenue: 0, estimate: est, contractValue: 1000 }).basis, 'LOCKED');
const noPnl = canonicalProfit({ pnl: null, confirmedRevenue: 0, estimate: est, contractValue: 1000 });
assert.equal(noPnl.basis, 'ESTIMATE');
assert.equal(noPnl.margin, est.netProfit);
assert.equal(canonicalProfit({ pnl: null, confirmedRevenue: 0, estimate: notReady, contractValue: 1000 }).basis, 'NOT_READY');

// Chọn bảng của hợp đồng: bảng đã khóa trước.
assert.equal(
  pnlForContract(
    [
      { ...pnl, updatedAt: '2026-12-10' },
      { ...pnl, locked: true, updatedAt: '2026-11-01' },
      { ...pnl, contractId: 'ct-2' }
    ],
    'ct-1'
  )?.locked,
  true
);
assert.equal(pnlForContract([pnl], 'ct-9'), null);

console.log('orderProfit tests passed');
