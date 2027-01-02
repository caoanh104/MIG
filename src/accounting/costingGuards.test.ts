import assert from 'node:assert/strict';
import { pendingCosting, repricedIssues, repricedLines } from './costingGuards';
import { adaptStockIssues, issueJournalLines, unpostedIssues } from './materialIssues';
import { COSTING_PURPOSE, runCosting } from './productCosting';
import { buildGeneralLedger, type StoredJournalDoc } from './generalLedger';

const gj = (id: string, lines: StoredJournalDoc['lines'], extra: Record<string, unknown> = {}): StoredJournalDoc => ({
  id, kind: 'GENERAL_JOURNAL', code: id, entity: 'MIG', entryDate: '2026-11-30', status: 'APPROVED', amount: 0, lines, ...extra
});
const move = (id: string, amount: number, extra: Record<string, unknown> = {}) => ({
  kind: 'MOVE', id, entity: 'MIG', date: '2026-11-02', amount, qty: 5, direction: 'OUT', account: '152', counterAccount: '621',
  contractCode: 'HD-A', costFinal: true, leg: 'NORMAL', voucherCode: 'PX-1', ...extra
});

// Chứng từ giá thành chờ duyệt: chỉ của đúng pháp nhân, không tính đã duyệt / từ chối.
const docs = [
  gj('a', [], { purpose: COSTING_PURPOSE, status: 'PENDING' }),
  gj('b', [], { purpose: COSTING_PURPOSE }),
  gj('c', [], { purpose: COSTING_PURPOSE, status: 'REJECTED' }),
  gj('d', [], { purpose: COSTING_PURPOSE, status: 'PENDING', entity: 'MVN' }),
  gj('e', [], { purpose: 'MATERIAL_ISSUE', status: 'PENDING' })
];
assert.deepEqual(pendingCosting(docs, 'MIG').map((d) => d.id), ['a']);

// Kho khóa lại kỳ: 500 → 1.250. Dòng đã ghi sổ không hiện là "chưa ghi", phải báo chênh 750.
const before = adaptStockIssues([move('m1', 500), move('m2', 300, { direction: 'IN' })]);
const posted = [gj('p', issueJournalLines(before))];
assert.deepEqual(repricedIssues(before, posted, 'MIG'), []);
const after = adaptStockIssues([move('m1', 1250), move('m2', 200, { direction: 'IN' })]);
assert.equal(unpostedIssues(after, posted, 'MIG').length, 0);
const diff = repricedIssues(after, posted, 'MIG');
assert.deepEqual(diff.map((r) => [r.issue.id, r.posted, r.diff]), [['m1', 500, 750], ['m2', 300, -100]]);
const fix = repricedLines(diff);
assert.deepEqual(fix.map((l) => [l.debitAccount, l.creditAccount, l.amount, l.ref, l.contractCode]), [
  ['621', '152', 750, 'm1', 'HD-A'],
  ['621', '152', 100, 'm2', 'HD-A']
]);
// Lập chứng từ điều chỉnh rồi thì hết lệch, kể cả khi chứng từ còn chờ duyệt; từ chối thì báo lại.
assert.deepEqual(repricedIssues(after, [...posted, gj('q', fix, { status: 'PENDING' })], 'MIG'), []);
assert.equal(repricedIssues(after, [...posted, gj('q', fix, { status: 'REJECTED' })], 'MIG').length, 2);
assert.deepEqual(repricedIssues(after, posted, 'MIG', '2026-11-01'), []);

// Xong một phần mà thiếu số lượng: lỗi chặn lập bút toán (trước đây cả 100 vào giá vốn).
const entries = [gj('x', [{ debitAccount: '621', creditAccount: '152', amount: 100, contractCode: 'HD-A' }])];
const partial = (completedQty: number, wipQty: number) =>
  runCosting({
    ledger: buildGeneralLedger(entries, 'MIG'),
    entries,
    period: { from: '2026-11-01', to: '2026-11-30' },
    orders: [{ contractCode: 'HD-A', status: 'PARTIAL', completedQty, wipQty, finishedAccount: '632' }]
  });
for (const [done, left] of [[0, 0], [0, 10], [8, 0]]) {
  assert.ok(partial(done, left).issues.some((i) => i.code === 'PARTIAL_QTY' && i.level === 'error'), `${done}/${left}`);
}
assert.deepEqual(partial(8, 2).issues, []);
assert.equal(partial(8, 2).orders[0].finishedTotal, 80);

console.log('costingGuards.test.ts: passed');
