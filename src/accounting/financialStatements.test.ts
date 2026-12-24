import assert from 'node:assert/strict';
import {
  buildGeneralLedger,
  buildTrialBalance,
  computeBalances,
  openingTotals,
  parseOpeningLines,
  validateJournalLines,
  type StoredJournalDoc
} from './generalLedger';
import {
  buildBalanceSheet,
  buildCashFlowStatement,
  buildClosingLines,
  buildIncomeStatement,
  CLOSING_PURPOSE,
  fiscalYearStart,
  reportIssues
} from './financialStatements';
import { isOperatingExpense } from './posting';
import { buildFinancialReportXlsx, buildFinancialReport } from './financialReportExport';
import { journalPayload, openingPayload, validateOpening } from './journalDocs';

const M = 1_000_000;
const Q1 = { from: '2026-01-01', to: '2026-03-31' };

const opening: StoredJournalDoc = {
  id: 'opening-balance-MIG',
  kind: 'OPENING_BALANCE',
  entity: 'MIG',
  entryDate: '2026-01-01',
  status: 'APPROVED',
  amount: 900 * M,
  lines: [
    { account: '1121', debit: 500 * M, credit: 0 },
    { account: '211', debit: 300 * M, credit: 0 },
    { account: '2141', debit: 0, credit: 60 * M },
    { account: '131', partner: 'Khách A', debit: 100 * M, credit: 0 },
    { account: '331', partner: 'NCC X', debit: 0, credit: 40 * M },
    { account: '4111', debit: 0, credit: 700 * M },
    { account: '4211', debit: 0, credit: 100 * M }
  ]
};

const entries: StoredJournalDoc[] = [
  opening,
  {
    id: 'gj-dt-1',
    kind: 'GENERAL_JOURNAL',
    code: 'TH-01',
    entity: 'MIG',
    entryDate: '2026-02-10',
    status: 'APPROVED',
    amount: 220 * M,
    lines: [
      { debitAccount: '131', creditAccount: '511', amount: 200 * M, partner: 'Khách A' },
      { debitAccount: '131', creditAccount: '3331', amount: 20 * M, partner: 'Khách A' }
    ]
  },
  {
    id: 'ptj-PT1',
    code: 'PT1',
    voucherKind: 'PHIEU_THU',
    receiptConfirmed: true,
    status: 'APPROVED',
    entity: 'MIG',
    entryDate: '2026-02-20',
    amount: 150 * M,
    debitAccount: '1121',
    creditAccount: '131',
    partnerName: 'Khách A'
  },
  {
    id: 'ptj-PT2',
    code: 'PT2',
    voucherKind: 'PHIEU_THU',
    receiptConfirmed: true,
    status: 'APPROVED',
    entity: 'MIG',
    entryDate: '2026-03-05',
    amount: 50 * M,
    debitAccount: '1121',
    creditAccount: '131',
    partnerName: 'Khách B'
  },
  {
    id: 'exp-1',
    code: 'PC1',
    voucherKind: 'PHIEU_CHI',
    status: 'APPROVED',
    entity: 'MIG',
    entryDate: '2026-02-25',
    amount: 30 * M,
    debitAccount: '331',
    creditAccount: '1121',
    recipient: 'NCC X'
  },
  {
    id: 'exp-2',
    code: 'PC2',
    status: 'PAID',
    entity: 'MIG',
    date: '01/03/2026',
    amount: 25 * M,
    debitAccount: '642',
    creditAccount: '1121',
    recipient: 'Văn phòng'
  },
  // Chưa duyệt: không vào sổ.
  { id: 'exp-3', code: 'PC3', status: 'PENDING', entity: 'MIG', entryDate: '2026-03-02', amount: 5 * M, debitAccount: '642', creditAccount: '1111' },
  // Đã duyệt nhưng chưa định khoản: báo lỗi, không vào sổ.
  { id: 'exp-4', code: 'PC4', status: 'APPROVED', entity: 'MIG', entryDate: '2026-03-03', amount: 7 * M },
  // Phiếu thu chưa xác nhận tiền.
  { id: 'ptj-PT3', code: 'PT3', voucherKind: 'PHIEU_THU', receiptConfirmed: false, status: 'PENDING', entity: 'MIG', entryDate: '2026-03-04', amount: 9 * M, debitAccount: '1121', creditAccount: '131' },
  {
    id: 'gj-gv-1',
    kind: 'GENERAL_JOURNAL',
    code: 'TH-02',
    entity: 'MIG',
    entryDate: '2026-03-15',
    status: 'APPROVED',
    amount: 80 * M,
    lines: [{ debitAccount: '632', creditAccount: '331', amount: 80 * M, partner: 'NCC Y' }]
  },
  // Chứng từ tổng hợp chưa duyệt.
  { id: 'gj-x', kind: 'GENERAL_JOURNAL', entity: 'MIG', entryDate: '2026-03-16', status: 'PENDING', amount: 1 * M, lines: [{ debitAccount: '632', creditAccount: '331', amount: 1 * M }] },
  // Pháp nhân khác.
  { id: 'exp-mvn', code: 'PC9', status: 'APPROVED', entity: 'MVN', entryDate: '2026-02-01', amount: 99 * M, debitAccount: '642', creditAccount: '1121' },
  // Trước ngày số dư đầu kỳ.
  { id: 'exp-old', code: 'PC0', status: 'APPROVED', entity: 'MIG', entryDate: '2025-12-15', amount: 3 * M, debitAccount: '642', creditAccount: '1111' },
  // Danh mục ngân hàng: bỏ qua.
  { id: 'bank-catalogue-MIG', kind: 'BANK_CATALOGUE', entity: 'MIG', amount: 0, status: 'PENDING' }
];

// --- Chứng từ tổng hợp không phải phiếu chi ---
assert.equal(isOperatingExpense({ id: 'gj-dt-1', kind: 'GENERAL_JOURNAL' }), false);
assert.equal(isOperatingExpense({ id: 'opening-balance-MIG', kind: 'OPENING_BALANCE' }), false);
assert.equal(isOperatingExpense({ id: 'exp-1', voucherKind: 'PHIEU_CHI' }), true);

// --- Kiểm tra dòng nhập ---
assert.match(validateJournalLines([]) || '', /ít nhất một dòng/);
assert.match(validateJournalLines([{ debitAccount: '131', creditAccount: '131', amount: 1 }]) || '', /khác nhau/);
assert.match(validateJournalLines([{ debitAccount: '1121', creditAccount: '131', amount: 1 }]) || '', /phiếu thu/);
assert.match(validateJournalLines([{ debitAccount: '131', creditAccount: '511', amount: 0 }]) || '', /lớn hơn 0/);
assert.match(validateJournalLines([{ debitAccount: '999', creditAccount: '511', amount: 1 }]) || '', /không có trong/);
assert.equal(validateJournalLines([{ debitAccount: '131', creditAccount: '511', amount: 1 }]), null);
assert.deepEqual(openingTotals(parseOpeningLines(opening.lines)), { debit: 900 * M, credit: 900 * M, balanced: true });

// --- Sổ cái ---
const ledger = buildGeneralLedger(entries, 'MIG');
const codes = ledger.issues.map((i) => i.code).sort();
assert.deepEqual(codes, ['BEFORE_OPENING', 'NO_POSTING', 'PENDING'].sort());
assert.equal(ledger.issues.find((i) => i.code === 'PENDING')?.count, 3);
assert.equal(ledger.issues.find((i) => i.code === 'NO_POSTING')?.amount, 7 * M);
assert.equal(ledger.lines.some((l) => l.docId === 'exp-mvn'), false);

// --- Cân đối số phát sinh: Nợ = Có ở cả ba cột ---
const tb = buildTrialBalance(computeBalances(ledger, Q1));
assert.deepEqual(tb.balanced, { opening: true, turnover: true, closing: true });
assert.equal(tb.totals.openingDebit, 900 * M);
assert.equal(tb.totals.closingDebit, 1220 * M);
const row131 = tb.rows.find((r) => r.code === '131')!;
// Theo đối tượng: Khách A dư Nợ 170, Khách B dư Có 50 (không bù trừ).
assert.equal(row131.closingDebit, 170 * M);
assert.equal(row131.closingCredit, 50 * M);
const row1121 = tb.rows.find((r) => r.code === '1121')!;
assert.equal(row1121.closingDebit, 645 * M);
assert.equal(tb.rows.find((r) => r.code === '112')?.closingDebit, 645 * M);

// --- B01 ---
const b01 = buildBalanceSheet(ledger, Q1);
const v = (code: string) => b01.rows.find((r) => r.code === code)!.current;
assert.equal(v('111'), 645 * M);
assert.equal(v('131'), 170 * M);
assert.equal(v('312'), 50 * M);
assert.equal(v('311'), 90 * M);
assert.equal(v('313'), 20 * M);
assert.equal(v('221'), 240 * M);
assert.equal(v('223'), -60 * M);
assert.equal(v('421a'), 100 * M);
assert.equal(v('421b'), 95 * M);
assert.equal(v('270'), 1055 * M);
assert.equal(v('440'), 1055 * M);
assert.equal(b01.difference.current, 0);
assert.equal(b01.provisional.current, 95 * M);
// Số đầu năm = số dư đầu kỳ đã nhập.
assert.equal(b01.rows.find((r) => r.code === '270')!.compare, 840 * M);
assert.equal(b01.difference.compare, 0);

// --- B02 ---
const b02 = buildIncomeStatement(ledger, Q1);
const i = (code: string) => b02.find((r) => r.code === code)!.current;
assert.equal(i('01'), 200 * M);
assert.equal(i('10'), 200 * M);
assert.equal(i('11'), 80 * M);
assert.equal(i('20'), 120 * M);
assert.equal(i('26'), 25 * M);
assert.equal(i('30'), 95 * M);
assert.equal(i('60'), 95 * M);

// --- B03 trực tiếp ---
const b03 = buildCashFlowStatement(ledger, Q1);
const c = (code: string) => b03.rows.find((r) => r.code === code)!.current;
assert.equal(c('01'), 200 * M);
assert.equal(c('02'), -55 * M);
assert.equal(c('20'), 145 * M);
assert.equal(c('60'), 500 * M);
assert.equal(c('70'), 645 * M);
assert.equal(b03.current.difference, 0);
assert.equal(b03.current.unclassified.length, 0);

// --- Kết chuyển cuối kỳ ---
const closing = buildClosingLines(ledger, Q1);
assert.equal(closing.result, 95 * M);
assert.deepEqual(
  closing.lines.map((l) => [l.debitAccount, l.creditAccount, l.amount]),
  [
    ['511', '911', 200 * M],
    ['911', '632', 80 * M],
    ['911', '642', 25 * M],
    ['911', '4212', 95 * M]
  ]
);
assert.equal(validateJournalLines(closing.lines), null);
const closed = buildGeneralLedger(
  [
    ...entries,
    { id: 'gj-kc', kind: 'GENERAL_JOURNAL', purpose: CLOSING_PURPOSE, entity: 'MIG', entryDate: '2026-03-31', status: 'APPROVED', amount: 0, lines: closing.lines }
  ],
  'MIG'
);
const closedBalances = computeBalances(closed, Q1);
for (const n of closedBalances.leaves.values()) {
  if ('5678'.includes(n.code.charAt(0)) || n.code === '911') assert.equal(n.closing, 0, `TK ${n.code} đã kết chuyển hết`);
}
const b01Closed = buildBalanceSheet(closed, Q1);
assert.equal(b01Closed.provisional.current, 0);
assert.equal(b01Closed.rows.find((r) => r.code === '421b')!.current, 95 * M);
assert.equal(b01Closed.difference.current, 0);
// B02 bỏ dòng kết chuyển 911 nên không đổi.
assert.equal(buildIncomeStatement(closed, Q1).find((r) => r.code === '60')!.current, 95 * M);
assert.deepEqual(buildClosingLines(closed, Q1).lines, []);

// Giảm trừ doanh thu: 521 kết chuyển về 511 trước, không tính trùng ở mã 02.
const withReturn = buildGeneralLedger(
  [
    ...entries,
    { id: 'gj-tl', kind: 'GENERAL_JOURNAL', entity: 'MIG', entryDate: '2026-03-20', status: 'APPROVED', amount: 10 * M, lines: [{ debitAccount: '5213', creditAccount: '131', amount: 10 * M, partner: 'Khách A' }] }
  ],
  'MIG'
);
assert.equal(buildIncomeStatement(withReturn, Q1).find((r) => r.code === '02')!.current, 10 * M);
const closeReturn = buildClosingLines(withReturn, Q1);
assert.deepEqual(closeReturn.lines[0], { debitAccount: '511', creditAccount: '5213', amount: 10 * M, note: 'Kết chuyển giảm trừ doanh thu 5213' });
assert.equal(closeReturn.result, 85 * M);
const afterReturn = buildGeneralLedger(
  [
    ...entries,
    { id: 'gj-tl', kind: 'GENERAL_JOURNAL', entity: 'MIG', entryDate: '2026-03-20', status: 'APPROVED', amount: 10 * M, lines: [{ debitAccount: '5213', creditAccount: '131', amount: 10 * M, partner: 'Khách A' }] },
    { id: 'gj-kc2', kind: 'GENERAL_JOURNAL', purpose: CLOSING_PURPOSE, entity: 'MIG', entryDate: '2026-03-31', status: 'APPROVED', amount: 0, lines: closeReturn.lines }
  ],
  'MIG'
);
assert.equal(buildIncomeStatement(afterReturn, Q1).find((r) => r.code === '02')!.current, 10 * M);
assert.equal(buildIncomeStatement(afterReturn, Q1).find((r) => r.code === '60')!.current, 85 * M);

// --- Năm tài chính ---
assert.equal(fiscalYearStart('2026-03-31', 1), '2026-01-01');
assert.equal(fiscalYearStart('2026-03-31', 4), '2025-04-01');

// --- Kiểm tra báo cáo và xuất Excel ---
const issues = reportIssues(b01, b02, b03.current);
assert.ok(issues.some((x) => x.code === 'NOT_CLOSED'));
assert.ok(!issues.some((x) => x.code === 'B01_DIFF' || x.code === 'B03_DIFF'));

const report = buildFinancialReport(entries, 'MIG', Q1, 'Quý 1/2026');
assert.equal(report.balanceSheet.difference.current, 0);
const bytes = await buildFinancialReportXlsx(report);
assert.ok(bytes.byteLength > 1000);
const ExcelJS = await import('exceljs');
const Book = (ExcelJS as unknown as { default?: { Workbook: new () => import('exceljs').Workbook } }).default?.Workbook || ExcelJS.Workbook;
const book = new Book();
await book.xlsx.load(bytes as unknown as ArrayBuffer);
assert.deepEqual(
  book.worksheets.map((s) => s.name),
  ['B01-DN', 'B02-DN', 'B03-DN', 'Cân đối phát sinh', 'Kiểm tra số liệu']
);

// --- Chứng từ để lưu ---
const gjPayload = journalPayload({
  entity: 'MVN',
  date: '2026-12-31',
  note: ' Kết chuyển ',
  lines: [{ debitAccount: '911', creditAccount: '642', amount: 12.6, partner: ' ', note: 'x' }],
  purpose: CLOSING_PURPOSE,
  preparedBy: 'Kế toán',
  now: 1_000_000
});
assert.equal(gjPayload.kind, 'GENERAL_JOURNAL');
assert.equal(gjPayload.status, 'PENDING');
assert.equal(gjPayload.amount, 13);
assert.equal(gjPayload.date, '31/12/2026');
assert.equal(gjPayload.note, 'Kết chuyển');
assert.ok(String(gjPayload.id).startsWith('gj-'));
assert.equal(isOperatingExpense(gjPayload), false);
assert.deepEqual(gjPayload.lines, [{ debitAccount: '911', creditAccount: '642', amount: 13, note: 'x' }]);
const known = (code: string) => ['131', '4111', '1121'].includes(code);
assert.match(validateOpening([{ account: '131', partner: '', debit: 5, credit: 0 }], known) || '', /phải bằng/);
assert.match(validateOpening([{ account: '131', partner: '', debit: 5, credit: 5 }], known) || '', /một bên/);
assert.match(validateOpening([{ account: '999', partner: '', debit: 5, credit: 0 }], known) || '', /không có/);
const okOpening = [
  { account: '1121', partner: '', debit: 5, credit: 0 },
  { account: '4111', partner: '', debit: 0, credit: 5 },
  { account: '', partner: '', debit: 0, credit: 0 }
];
assert.equal(validateOpening(okOpening, known), null);
const obPayload = openingPayload({ entity: 'MSG', date: '2026-01-01', lines: okOpening, preparedBy: 'KT' });
assert.equal(obPayload.id, 'opening-balance-MSG');
assert.equal((obPayload.lines as unknown[]).length, 2);
assert.equal(obPayload.amount, 5);

console.log('financialStatements.test: ok');
