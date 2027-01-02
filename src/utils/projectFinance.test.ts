import assert from 'node:assert/strict';
import { revenueShareOfReceipts } from './orderFulfillment';
import { bookedContractCosts, canonicalProfit, projectEstimate } from './orderProfit';
import { averageTaskScore, projectFinancials, projectNetRevenue } from './projectFinance';

// Hợp đồng 110 triệu (100 + thuế 10), đã thu 55 triệu. Dự án lập lúc chưa thu đồng nào, giá vốn 70 triệu.
const contract = { value: 110_000_000, paidAmount: 55_000_000, subtotalValue: 100_000_000, taxAmount: 10_000_000 };
const stored = {
  contractValue: 110_000_000, collectedAmount: 0, hardwareBomCost: 70_000_000,
  softwareCloudCost: 0, deploymentLaborCost: 0, commissionAndBonusCost: 0, warrantyReserveCost: 0
};
const fin = projectFinancials(stored, contract);
assert.equal(fin.collectedAmount, 55_000_000, 'đã thu theo hợp đồng, không theo bản chép lúc lập dự án');
assert.equal(fin.hardwareBomCost, 70_000_000);

const revenue = projectNetRevenue(fin, contract);
assert.equal(revenue, 100_000_000);
const bom = [{ id: '1', itemCode: 'A', description: 'Hàng A', unit: 'Bộ', quantity: 10, unitCost: 7_000_000, costSource: 'MANUAL' as const }];
const profit = canonicalProfit({
  pnl: null,
  confirmedRevenue: 0,
  estimate: projectEstimate({ fin: { ...fin, contractValue: revenue }, explicitBom: bom, catalogBom: [], booked: bookedContractCosts([], 'HD') }),
  contractValue: revenue
});
assert.equal(profit.margin, 30_000_000, 'lãi 30 triệu, không phải 40 triệu gồm cả thuế');
assert.equal(profit.marginPercent, '30.0');

// Phụ lục tăng, giảm giá (đã gồm thuế): tỷ lệ chưa thuế vẫn là 100/110.
assert.equal(Math.round(132_000_000 * revenueShareOfReceipts({ ...contract, value: 132_000_000 })), 120_000_000);
assert.equal(Math.round(88_000_000 * revenueShareOfReceipts({ ...contract, value: 88_000_000 })), 80_000_000);
assert.equal(revenueShareOfReceipts({ value: 110 }), 1, 'hợp đồng không tách thuế');

// Số minh họa 1,85 tỷ không được coi là số thật.
assert.equal(projectFinancials({ ...stored, contractValue: 1850000000, hardwareBomCost: 1020000000 }, null).contractValue, 0);
assert.equal(projectFinancials(undefined, contract).contractValue, 110_000_000);
assert.equal(projectFinancials(stored, null).contractValue, 110_000_000, 'không thấy hợp đồng thì giữ số đã lưu');

assert.equal(averageTaskScore([]), null);
assert.equal(averageTaskScore([{ contractTasks: [] }]), null);
assert.equal(averageTaskScore([{ contractTasks: [] }, { contractTasks: [{ kpiScorePercent: 80 }, { kpiScorePercent: 60 }] }]), 70);

console.log('projectFinance.test.ts: ok');
