import assert from 'node:assert/strict';
import { buildGeneralLedger, buildTrialBalance, computeBalances, validateJournalLines, type StoredJournalDoc } from './generalLedger';
import {
  allocate,
  contractsWithCost,
  costedOrderCost,
  costingRecord,
  COSTING_PURPOSE,
  DEFAULT_COSTING_CONFIG,
  runCosting,
  type OrderCostInput
} from './productCosting';
import { adaptStockIssue, adaptStockIssues, issueJournalLines, unpostedIssues } from './materialIssues';
import { buildCostingXlsx } from './productCostingExport';

const DEC = { from: '2026-12-01', to: '2026-12-31' };

assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
assert.deepEqual(allocate(90, [20, 10]), [60, 30]);
assert.deepEqual(allocate(10, [0, 0]), [0, 0]);
assert.equal(allocate(1_000_003, [3, 7, 11]).reduce((s, x) => s + x, 0), 1_000_003);

const gj = (id: string, date: string, lines: StoredJournalDoc['lines'], extra: Record<string, unknown> = {}): StoredJournalDoc => ({
  id,
  kind: 'GENERAL_JOURNAL',
  code: id,
  entity: 'MIG',
  entryDate: date,
  status: 'APPROVED',
  amount: 0,
  lines,
  ...extra
});

const base: StoredJournalDoc[] = [
  {
    id: 'opening-balance-MIG',
    kind: 'OPENING_BALANCE',
    entity: 'MIG',
    entryDate: '2026-01-01',
    status: 'APPROVED',
    lines: [
      { account: '154', partner: 'HD-B', debit: 20, credit: 0 },
      { account: '4111', debit: 0, credit: 20 }
    ]
  },
  gj('gj-nvl', '2026-12-05', [
    { debitAccount: '621', creditAccount: '152', amount: 100, contractCode: 'HD-A', ref: 'pxk-1' },
    { debitAccount: '621', creditAccount: '152', amount: 50, contractCode: 'HD-B', ref: 'pxk-2' }
  ]),
  gj('gj-luong', '2026-12-31', [
    { debitAccount: '622', creditAccount: '334', amount: 40, contractCode: 'HD-A' },
    { debitAccount: '622', creditAccount: '334', amount: 30 }
  ]),
  gj('gj-chung', '2026-12-31', [
    { debitAccount: '627', creditAccount: '214', amount: 90 },
    { debitAccount: '627', creditAccount: '331', amount: 10, contractCode: 'HD-B' }
  ])
];

const orders: OrderCostInput[] = [
  { contractCode: 'HD-A', status: 'DONE', labourHours: 20, completedQty: 10, finishedAccount: '632' },
  { contractCode: 'HD-B', status: 'PARTIAL', completedQty: 6, wipQty: 4, wipPercent: 50, labourHours: 10, finishedAccount: '155' }
];

const ledger = buildGeneralLedger(base, 'MIG');
assert.deepEqual(contractsWithCost(ledger, DEC.to), ['HD-A', 'HD-B']);

const result = runCosting({ ledger, entries: base, period: DEC, orders });
assert.deepEqual(result.pooled, { material: 0, labour: 30, overhead: 90 });
assert.deepEqual(result.issues, []);
const [a, b] = result.orders;
assert.deepEqual(a.allocated, { labour: 20, overhead: 60 });
assert.deepEqual(a.total, { material: 100, labour: 60, overhead: 60 });
assert.equal(a.finishedTotal, 220);
assert.equal(a.unitCost, 22);
assert.deepEqual(b.openingWip, { material: 20, labour: 0, overhead: 0 });
assert.deepEqual(b.total, { material: 70, labour: 10, overhead: 40 });
// Dở dang theo NVL: 70 × 4 / 10 = 28; nhân công và chung tính hết cho thành phẩm.
assert.deepEqual(b.wipEnd, { material: 28, labour: 0, overhead: 0 });
assert.equal(b.finishedTotal, 92);
assert.equal(b.unitCost, 15);

// Khối lượng tương đương: dở dang 4 × 50% = 2 sản phẩm.
const eq = runCosting({ ledger, entries: base, period: DEC, orders, config: { ...DEFAULT_COSTING_CONFIG, wipMethod: 'EQUIVALENT' } });
assert.deepEqual(eq.orders[1].wipEnd, { material: 28, labour: 3, overhead: 10 });
assert.equal(eq.orders[1].finishedTotal, 79);

// Phân bổ theo NVL trực tiếp: 100 / 50.
const byMaterial = runCosting({ ledger, entries: base, period: DEC, orders, config: { ...DEFAULT_COSTING_CONFIG, basis: 'MATERIAL' } });
assert.deepEqual(byMaterial.orders.map((o) => o.allocated.overhead), [60, 30]);
// Thiếu tiêu thức: báo lỗi, không bịa phân bổ.
const noHours = runCosting({ ledger, entries: base, period: DEC, orders: orders.map((o) => ({ ...o, labourHours: 0 })) });
assert.ok(noHours.issues.some((i) => i.code === 'NO_BASIS'));
assert.deepEqual(noHours.orders.map((o) => o.allocated.overhead), [0, 0]);

// Bút toán: Nợ = Có tự nhiên trên từng dòng; tổng chuyển vào 154 bằng tổng chi phí trong kỳ.
const into154 = result.lines.filter((l) => l.debitAccount === '154').reduce((s, l) => s + Number(l.amount), 0);
assert.equal(into154, 100 + 50 + 70 + 100);
assert.deepEqual(
  result.lines.filter((l) => l.creditAccount === '154').map((l) => [l.debitAccount, l.amount, l.contractCode]),
  [
    ['632', 220, 'HD-A'],
    ['155', 92, 'HD-B']
  ]
);

// Ghi sổ kết quả, chạy lại: không tính trùng; 621/622/627 về 0; 154 còn đúng dở dang của HD-B.
const posted = [
  ...base,
  gj('gj-gt', '2026-12-31', result.lines, { purpose: COSTING_PURPOSE, costing: costingRecord(result.orders) })
];
const after = buildGeneralLedger(posted, 'MIG');
const balances = computeBalances(after, DEC);
for (const code of ['621', '622', '627']) assert.equal(balances.leaves.get(code)?.closing || 0, 0, `TK ${code} đã kết chuyển hết`);
assert.equal(balances.leaves.get('154')?.closing, 28);
assert.equal(balances.leaves.get('632')?.closing, 220);
assert.equal(balances.leaves.get('155')?.closing, 92);
assert.deepEqual(buildTrialBalance(balances).balanced, { opening: true, turnover: true, closing: true });
const rerun = runCosting({ ledger: after, entries: posted, period: DEC, orders });
assert.equal(rerun.orders[0].finishedTotal, 0);
assert.deepEqual(rerun.pooled, { material: 0, labour: 0, overhead: 0 });
assert.deepEqual(rerun.orders[1].openingWip, { material: 28, labour: 0, overhead: 0 });

// Tháng sau HD-B xong: lấy cơ cấu dở dang từ lần tính trước.
const jan = runCosting({
  ledger: after,
  entries: posted,
  period: { from: '2027-01-01', to: '2027-01-31' },
  orders: [{ contractCode: 'HD-B', status: 'DONE', completedQty: 4, finishedAccount: '155' }]
});
assert.equal(jan.orders[0].finishedTotal, 28);

// Lãi lỗ theo đơn đọc giá thành thực tế.
assert.deepEqual(costedOrderCost(posted, 'HD-A'), { material: 100, labour: 60, overhead: 60, total: 220, documents: ['gj-gt'] });
assert.equal(costedOrderCost(posted, 'HD-X').total, 0);
assert.equal(costedOrderCost([{ ...posted[posted.length - 1], status: 'PENDING' }], 'HD-A').total, 0);

// Lớp chuyển đổi phiếu xuất kho.
assert.equal(adaptStockIssue({ id: 'x', amount: 5, date: '2026-12-01' }), null, 'thiếu mã đơn');
assert.equal(adaptStockIssue({ id: 'x', contractCode: 'HD-A', amount: 5, date: '2026-12-01', purpose: 'SALE' }), null, 'xuất bán không phải 621');
const issue = adaptStockIssue({ id: 'pxk-3', code: 'PXK003', orderCode: 'HD-A', totalValue: 12.4, issueDate: '2026-12-10', entity: 'MIG', itemName: 'IC', qty: 4 });
assert.ok(issue);
assert.equal(issue!.amount, 12);
assert.equal(issue!.stockAccount, '152');
assert.equal(issue!.costAccount, '621');
const issues = [issue!, { ...issue!, id: 'pxk-1' }];
assert.deepEqual(unpostedIssues(issues, posted, 'MIG').map((i) => i.id), ['pxk-3']);
assert.deepEqual(unpostedIssues(issues, posted, 'MIG', '2026-12-05'), []);
assert.deepEqual(issueJournalLines([issue!])[0], {
  debitAccount: '621',
  creditAccount: '152',
  amount: 12,
  contractCode: 'HD-A',
  note: 'Xuất kho PXK003 · IC',
  ref: 'pxk-3'
});

// Dòng thẻ kho thật (phân hệ Kho, erp_stock kind MOVE).
const move = (patch: Record<string, unknown>) => ({
  kind: 'MOVE',
  id: 'mv-px1-1',
  entity: 'MIG',
  voucherId: 'px1',
  date: '2026-12-08',
  itemCode: 'R10K',
  itemName: 'Điện trở',
  account: '152',
  counterAccount: '621',
  direction: 'OUT',
  qty: 100,
  amount: 50_000,
  leg: 'NORMAL',
  costFinal: true,
  contractCode: 'HD-A',
  lotCode: 'L1',
  ...patch
});
const moves = adaptStockIssues([
  move({}),
  move({ id: 'mv-2', counterAccount: '627', contractCode: '' }),
  move({ id: 'mv-3', direction: 'IN', amount: 5_000 }),
  move({ id: 'mv-4', counterAccount: '632' }),
  move({ id: 'mv-5', direction: 'IN', counterAccount: '154', account: '155' }),
  move({ id: 'mv-6', leg: 'TRANSFER', counterAccount: '152' }),
  move({ id: 'mv-7', contractCode: '' }),
  move({ id: 'mv-8', costFinal: false })
]);
assert.deepEqual(moves.map((m) => m.id), ['mv-px1-1', 'mv-2', 'mv-3', 'mv-8']);
assert.equal(moves[3].costFinal, false);
assert.deepEqual(
  issueJournalLines(moves.slice(0, 3)).map((l) => [l.debitAccount, l.creditAccount, l.amount, l.contractCode || '']),
  [
    ['621', '152', 50_000, 'HD-A'],
    ['627', '152', 50_000, ''],
    ['152', '621', 5_000, 'HD-A']
  ]
);
assert.equal(validateJournalLines(issueJournalLines(moves)), null);
// Ghi sổ xong thì 621 của HD-A tăng đúng phần xuất trừ phần trả lại.
const withStock = [...base, gj('gj-kho', '2026-12-31', issueJournalLines(moves.slice(0, 3)))];
const stockRun = runCosting({ ledger: buildGeneralLedger(withStock, 'MIG'), entries: withStock, period: DEC, orders });
assert.equal(stockRun.orders[0].direct.material, 100 + 45_000);
assert.equal(stockRun.pooled.overhead, 90 + 50_000);

const bytes = await buildCostingXlsx(result, 'MIG', 'Tháng 12/2026', DEFAULT_COSTING_CONFIG);
assert.ok(bytes.byteLength > 1000);

// Chi phí ghi ở tài khoản con (khấu hao 6274, lương quản đốc 6271, nhân công 6221): kết chuyển đúng tài khoản con đó.
// Giờ công A 20, B 10. 6271 có 5 đ chia 3 và 2; 6274 có 10 đ chia 7 và 3; 6274 ghi thẳng cho B 4 đ.
{
  const docs = [
    gj('gj-sub', '2026-12-31', [
      { debitAccount: '6274', creditAccount: '2141', amount: 10 },
      { debitAccount: '6271', creditAccount: '334', amount: 5 },
      { debitAccount: '6274', creditAccount: '2141', amount: 4, contractCode: 'B' },
      { debitAccount: '6221', creditAccount: '334', amount: 8, contractCode: 'A' }
    ])
  ];
  const orders: OrderCostInput[] = [
    { contractCode: 'A', status: 'DONE', labourHours: 20, finishedAccount: '155' },
    { contractCode: 'B', status: 'DONE', labourHours: 10, finishedAccount: '155' }
  ];
  const sub = runCosting({ ledger: buildGeneralLedger(docs, 'MIG'), entries: docs, period: DEC, orders });
  assert.deepEqual(sub.orders.map((o) => [o.direct.labour, o.direct.overhead, o.allocated.overhead, o.finishedTotal]), [[8, 0, 10, 18], [0, 4, 5, 9]]);
  const credits = new Map<string, number>();
  for (const line of sub.lines) if (line.debitAccount === '154') credits.set(line.creditAccount || '', (credits.get(line.creditAccount || '') || 0) + (line.amount || 0));
  assert.deepEqual([...credits].sort(), [['6221', 8], ['6271', 5], ['6274', 14]]);
  const closed = buildGeneralLedger([...docs, gj('gj-sub-gt', '2026-12-31', sub.lines, { purpose: COSTING_PURPOSE })], 'MIG');
  const leaves = computeBalances(closed, DEC).leaves;
  assert.deepEqual(['6221', '6271', '6274', '627', '622', '154'].map((code) => leaves.get(code)?.closing || 0), [0, 0, 0, 0, 0, 0]);
  assert.equal(leaves.get('155')?.closing, 27);
  // Tính lại sau khi đã kết chuyển: không còn gì để chuyển.
  assert.equal(runCosting({ ledger: closed, entries: docs, period: DEC, orders }).lines.length, 0);
}

console.log('productCosting.test: ok');
