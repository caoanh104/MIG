/**
 * Kho tự lên sổ kế toán: một tháng mẫu, đáp án tính tay (đơn vị đồng, M = triệu). Chạy: npx tsx src/accounting/stockLedger.test.ts
 */
import assert from 'node:assert/strict';
import { buildFinancialReport, type FinancialReport } from './financialReportExport';
import { buildGeneralLedger, computeBalances, netOf, type StoredJournalDoc, type StoredJournalLine } from './generalLedger';
import { adaptStockIssues, issueJournalLines, MATERIAL_ISSUE_PURPOSE } from './materialIssues';
import { pendingMaterialDocs, repricedIssues, stockCostingBlock, stockDestinationNotes } from './costingGuards';
import { isStockJournal, mergeStockJournals, provisionalMonths, stockJournals, stockLines, stockMoves, stockSettings } from './stockLedger';
import { cashStockVouchers, doubleCosts, reconcileStock, revenueWithoutCost, stockLedgerIssues, type StockSource } from './stockReconcile';
import { readAllPages } from '../utils/pagedRead';
import { planStockWrite } from '../../functions/src/stockWrite';

type Raw = Record<string, unknown>;
const M = 1_000_000;
const AN_PHAT = 'NCC An Phát';
const BINH = 'Cửa hàng Bình';

/** Phiếu kho đúng dạng postVoucher lưu (functions/src/stock.ts). `amount` của dòng kiểm kê thiếu là số âm. */
function phieu(code: string, type: string, date: string, purpose: string, counterAccount: string, lines: Array<[string, number]>, extra: Raw = {}): Raw {
  return {
    kind: 'VOUCHER', id: `vc-${code}`, code, entity: 'MIG', type, purpose, date, period: date.slice(0, 7), counterAccount, status: 'POSTED', partner: '', contractCode: '', reason: '',
    lines: lines.map(([account, amount], i) => ({ itemKey: `${account}-${i}`, itemCode: `${account}-${i}`, name: `Hàng ${account}`, unit: 'Cái', account, amount, ...(type === 'KIEM_KE' ? { diff: Math.sign(amount) } : { qty: 10 }) })),
    totalAmount: lines.reduce((s, [, a]) => s + a, 0), ...extra
  };
}
const gj = (id: string, date: string, lines: StoredJournalLine[], extra: Raw = {}): StoredJournalDoc => ({ id, kind: 'GENERAL_JOURNAL', code: id, entity: 'MIG', entryDate: date, status: 'APPROVED', amount: 0, lines, ...extra });
const chi = (id: string, date: string, debitAccount: string, amount: number, recipient: string): StoredJournalDoc => ({ id, code: id, voucherKind: 'PHIEU_CHI', status: 'APPROVED', entity: 'MIG', entryDate: date, amount, debitAccount, creditAccount: '1111', recipient });

/** Tháng 12 của năm `y`. Giá thành đơn HD-A 11M; phiếu nhập thành phẩm gõ tay 9M, bán một nửa. */
function thang(y: number) {
  const d = (day: number) => `${y}-12-${String(day).padStart(2, '0')}`;
  const vouchers: Raw[] = [
    phieu('PN1', 'NHAP', `${y}-11-30`, 'TON_DAU', '', [['152', 10 * M]]),
    phieu('PN2', 'NHAP', d(3), 'MUA_HANG', '331', [['152', 20 * M], ['156', 5 * M]], { partner: AN_PHAT }),
    phieu('PN3', 'NHAP', d(5), 'MUA_HANG', '111', [['153', 2 * M]], { partner: BINH }),
    phieu('PX1', 'XUAT', d(6), 'SX_DON', '621', [['152', 12 * M]], { contractCode: 'HD-A' }),
    phieu('PX2', 'XUAT', d(7), 'SX_CHUNG', '627', [['152', 1 * M]]),
    phieu('PN4', 'NHAP', d(8), 'TRA_LAI_SX', '621', [['152', 2 * M]], { contractCode: 'HD-A' }),
    phieu('DC1', 'DIEU_CHUYEN', d(9), '', '', [['152', 7 * M]]),
    phieu('PN5', 'NHAP', d(20), 'SX_HOAN_THANH', '154', [['155', 9 * M]], { contractCode: 'HD-A' }),
    phieu('PX3', 'XUAT', d(22), 'BAN_HANG', '632', [['155', 4.5 * M]], { contractCode: 'HD-A' }),
    phieu('PX4', 'XUAT', d(23), 'QUAN_LY', '642', [['153', 0.5 * M]]),
    phieu('PX5', 'XUAT', d(23), 'BAN_HANG_CP', '641', [['156', 1 * M]]),
    phieu('KK1', 'KIEM_KE', d(31), '', '', [['152', -0.3 * M], ['153', 0], ['156', 0.2 * M]]),
    phieu('PN9', 'NHAP', d(4), 'MUA_HANG', '331', [['152', 99 * M]], { entity: 'MVN' })
  ];
  const opening: StoredJournalDoc = {
    id: 'opening-balance-MIG', kind: 'OPENING_BALANCE', entity: 'MIG', entryDate: d(1), status: 'APPROVED', amount: 10 * M,
    lines: [{ account: '152', debit: 10 * M, credit: 0 }, { account: '4111', debit: 0, credit: 10 * M }]
  };
  const costing = gj('GT-1', d(31), [
    { debitAccount: '154', creditAccount: '621', amount: 10 * M, contractCode: 'HD-A' },
    { debitAccount: '154', creditAccount: '627', amount: 1 * M, contractCode: 'HD-A', ref: 'PHAN_BO' },
    { debitAccount: '155', creditAccount: '154', amount: 11 * M, contractCode: 'HD-A' }
  ], { purpose: 'COSTING_154' });
  return { vouchers, entries: [opening, costing], range: { from: d(1), to: d(31) }, d };
}

function book(vouchers: readonly Raw[], entries: readonly StoredJournalDoc[], to: string) {
  const lines = stockLines(vouchers, 'MIG');
  const merged = mergeStockJournals(entries, stockJournals(lines, vouchers, 'MIG'));
  const ledger = buildGeneralLedger(merged, 'MIG');
  const balance = (code: string) => netOf(computeBalances(ledger, { from: '2000-01-01', to }), [code]);
  const gaps = Object.fromEntries(reconcileStock({ lines, entries: merged, ledger, to }).map((row) => {
    assert.equal(row.gaps.reduce((s, g) => s + g.amount, 0), row.diff, `TK ${row.account}: các nguyên nhân cộng lại phải bằng số chênh`);
    return [row.account, row];
  }));
  return { lines, merged, ledger, balance, gaps };
}

// ---- 1. Bút toán từng phiếu, theo đúng hợp đồng chung ----
{
  const { vouchers, entries, range, d } = thang(2026);
  const { merged, balance, gaps, lines, ledger } = book(vouchers, entries, range.to);
  const stock = merged.filter(isStockJournal);
  // Không lên sổ: tồn đầu, điều chuyển, thành phẩm sản xuất xong, phiếu của pháp nhân khác.
  assert.deepEqual(stock.map((doc) => doc.code), ['PN2', 'PN3', 'PX1', 'PX2', 'PN4', 'PX3', 'PX4', 'PX5', 'KK1']);
  const pn2 = stock[0];
  assert.deepEqual([pn2.id, pn2.kind, pn2.purpose, pn2.status, pn2.entity, pn2.entryDate, pn2.sourceRef, pn2.amount], ['stk-vc-PN2', 'GENERAL_JOURNAL', 'STOCK', 'APPROVED', 'MIG', d(3), 'vc-PN2', 25 * M]);
  const rows = stock.flatMap((doc) => (doc.lines as StoredJournalLine[]).map((l) => [doc.code, l.debitAccount, l.creditAccount, l.amount, l.partner || l.contractCode || '', l.ref]));
  assert.deepEqual(rows, [
    ['PN2', '152', '331', 20 * M, AN_PHAT, 'mv-vc-PN2-1'],
    ['PN2', '156', '331', 5 * M, AN_PHAT, 'mv-vc-PN2-2'],
    ['PN3', '153', '331', 2 * M, BINH, 'mv-vc-PN3-1'],
    ['PX1', '621', '152', 12 * M, 'HD-A', 'mv-vc-PX1-1'],
    ['PX2', '627', '152', 1 * M, '', 'mv-vc-PX2-1'],
    ['PN4', '152', '621', 2 * M, 'HD-A', 'mv-vc-PN4-1'],
    ['PX3', '632', '155', 4.5 * M, 'HD-A', 'mv-vc-PX3-1'],
    ['PX4', '642', '153', 0.5 * M, '', 'mv-vc-PX4-1'],
    ['PX5', '641', '156', 1 * M, '', 'mv-vc-PX5-1'],
    ['KK1', '1381', '152', 0.3 * M, '', 'mv-vc-KK1-1'],
    ['KK1', '156', '3381', 0.2 * M, '', 'mv-vc-KK1-3']
  ]);
  // 152: 10 + 20 − 12 − 1 + 2 − 0,3 = 18,7. 153: 2 − 0,5. 155: giá thành 11 − bán 4,5. 156: 5 − 1 + 0,2.
  assert.deepEqual(['152', '153', '155', '156', '331', '621', '627', '154', '632', '641', '642', '1381', '3381'].map(balance), [18.7 * M, 1.5 * M, 6.5 * M, 4.2 * M, -27 * M, 0, 0, 0, 4.5 * M, 1 * M, 0.5 * M, 0.3 * M, -0.2 * M]);
  // Kho: 155 còn 9 − 4,5 = 4,5 nên sổ nhiều hơn kho 2M vì giá thành chưa cập nhật; ba TK còn lại khớp.
  assert.deepEqual(['152', '153', '155', '156'].map((a) => [gaps[a].stock, gaps[a].diff, gaps[a].gaps.map((g) => g.reason)]), [
    [18.7 * M, 0, []], [1.5 * M, 0, []], [4.5 * M, 2 * M, ['FINISHED']], [4.2 * M, 0, []]
  ]);
  // Ghép hai lần không nhân đôi.
  assert.equal(mergeStockJournals(merged, stock).length, merged.length);

  // Giá tạm: chỉ tháng 12 có phiếu xuất. Khóa tháng 12 hoặc bình quân sau mỗi lần nhập thì hết tạm.
  assert.deepEqual(provisionalMonths(lines, stockSettings(null), range.to), ['2026-12']);
  assert.deepEqual(provisionalMonths(lines, stockSettings({ lastClosedPeriod: '2026-11' }), range.to, ['621']), ['2026-12']);
  assert.deepEqual(provisionalMonths(lines, stockSettings({ lastClosedPeriod: '2026-12' }), range.to), []);
  assert.deepEqual(provisionalMonths(lines, stockSettings({ costMethod: 'BQ_TUC_THOI' }), range.to), []);

  // Chọn tiền mặt làm TK đối ứng: báo PN3 tới khi có phiếu chi Nợ 331 đúng người (2,2M gồm thuế).
  assert.deepEqual(cashStockVouchers(lines, ledger, range).map((r) => [r.code, r.partner, r.amount]), [['PN3', BINH, 2 * M]]);
  const paid = book(vouchers, [...entries, chi('PC-1', d(6), '331', 2.2 * M, 'cửa hàng  bình')], range.to);
  assert.deepEqual(cashStockVouchers(paid.lines, paid.ledger, range), []);

  // Cập nhật giá thành phẩm: phiếu nhập 11M, bán một nửa 5,5M. Sổ tự đổi theo, 155 khớp.
  const priced = vouchers.map((v) => (v.code === 'PN5' ? phieu('PN5', 'NHAP', d(20), 'SX_HOAN_THANH', '154', [['155', 11 * M]], { contractCode: 'HD-A' }) : v.code === 'PX3' ? phieu('PX3', 'XUAT', d(22), 'BAN_HANG', '632', [['155', 5.5 * M]], { contractCode: 'HD-A' }) : v));
  const after = book(priced, entries, range.to);
  assert.deepEqual([after.balance('155'), after.balance('632'), after.gaps['155'].diff], [5.5 * M, 5.5 * M, 0]);
}

// ---- 2. Báo cáo tài chính: kỳ 2026 (Thông tư 99) và 2025 (Thông tư 200) ra cùng số ----
for (const [year, regime] of [[2026, 'TT99'], [2025, 'TT200']] as const) {
  const { vouchers, entries, range } = thang(year);
  const { merged, lines } = book(vouchers, entries, range.to);
  const source = (over: Partial<StockSource> = {}): StockSource => ({ status: 'ready', truncated: false, settings: stockSettings(null), lines, ...over });
  const report = (stock: StockSource) => buildFinancialReport(merged, 'MIG', range, 'Tháng 12', undefined, { payments: [], cap: 500, stock });
  const full = report(source());
  const b01 = (r: FinancialReport, code: string) => r.balanceSheet.rows.find((row) => row.code === code)?.current;
  const b02 = (r: FinancialReport, code: string) => r.income.find((row) => row.code === code)?.current;
  assert.equal(full.regime, regime);
  // Hàng tồn kho 18,7 + 1,5 + 6,5 + 4,2 = 30,9. Phải trả người bán 27. Giá vốn 4,5; chi phí bán hàng 1; quản lý 0,5.
  assert.deepEqual([b01(full, '141'), b01(full, '311'), b02(full, '11')], [30.9 * M, 27 * M, 4.5 * M], String(year));
  assert.equal(b01(full, regime === 'TT99' ? '280' : '270'), b01(full, '440'), 'tài sản bằng nguồn vốn');
  const codes = full.issues.map((i) => i.code);
  assert.ok(codes.includes('STOCK_OPEN') && codes.includes('STOCK_CASH') && codes.includes('STOCK_GAP'), codes.join());
  assert.ok(!codes.includes('NO_PARTNER') && !codes.includes('BAD_JOURNAL'), codes.join());
  assert.match(full.issues.find((i) => i.code === 'STOCK_GAP')!.message, /TK 155 sổ cái nhiều hơn 2\.000\.000 đ\. Xem/);
  // Không có quyền đọc kho hoặc chưa đọc hết: báo cáo vẫn lập được và ghi rõ, mức lỗi.
  for (const [over, code] of [[{ status: 'denied' }, 'STOCK_MISSING'], [{ status: 'failed' }, 'STOCK_MISSING'], [{ truncated: true }, 'STOCK_CAP']] as const) {
    assert.ok(report(source(over)).issues.some((i) => i.code === code && i.level === 'error'), code);
  }
  assert.ok(report(source({ status: 'loading' })).issues.some((i) => i.code === 'STOCK_LOADING'));
}

// ---- 3. Chứng từ ghi sổ xuất kho lập tay trước kia: không ghi hai lần ----
{
  const { vouchers, entries, range, d } = thang(2026);
  const moves = stockMoves(stockLines(vouchers, 'MIG'), 'MIG', '2026-12');
  const issues = adaptStockIssues(moves);
  assert.deepEqual(issues.map((i) => [i.issueNo, i.costAccount, i.outbound, i.amount]), [['PX1', '621', true, 12 * M], ['PX2', '627', true, 1 * M], ['PN4', '621', false, 2 * M]]);
  const old = (status: string, px1 = issues.slice(0, 1)) => gj('XK-1', d(31), issueJournalLines(px1), { purpose: MATERIAL_ISSUE_PURPOSE, status });
  const approved = book(vouchers, [...entries, old('APPROVED')], range.to);
  assert.equal(approved.balance('621'), 0, 'dòng PX1 chỉ vào sổ một lần');
  assert.equal(approved.gaps['152'].diff, 0);
  assert.ok(!approved.merged.some((doc) => doc.code === 'PX1'));
  // Chờ duyệt: dòng đó chưa vào sổ ở cả hai đường, màn đối chiếu chỉ đúng nguyên nhân. Từ chối: kho tự ghi lại.
  const waiting = book(vouchers, [...entries, old('PENDING')], range.to);
  assert.deepEqual([waiting.gaps['152'].diff, waiting.gaps['152'].gaps.map((g) => g.reason)], [12 * M, ['OLD_DOC']]);
  assert.equal(pendingMaterialDocs([...entries, old('PENDING')], 'MIG').length, 1);
  assert.equal(book(vouchers, [...entries, old('REJECTED')], range.to).gaps['152'].diff, 0);
  // Kho khóa lại, PX1 từ 11M thành 12M: chứng từ cũ lệch 1M và được đề nghị điều chỉnh; phần tự động thì không.
  const cheap = old('APPROVED', [{ ...issues[0], amount: 11 * M }]);
  const drift = book(vouchers, [...entries, cheap], range.to);
  assert.deepEqual([drift.gaps['152'].diff, drift.gaps['152'].gaps[0].reason], [1 * M, 'OLD_DOC']);
  assert.deepEqual(repricedIssues(issues, [...entries, cheap], 'MIG').map((r) => [r.issue.id, r.diff]), [['mv-vc-PX1-1', 1 * M]]);
}

// ---- 4. Các nguyên nhân chênh khác ----
{
  const { vouchers, entries, range, d } = thang(2026);
  // Phiếu chi ghi thẳng 152 thay vì 331: sổ nhiều hơn kho đúng 3M.
  const cash = book(vouchers, [...entries, chi('PC-9', d(10), '152', 3 * M, AN_PHAT)], range.to).gaps['152'];
  assert.deepEqual([cash.diff, cash.gaps.map((g) => g.reason)], [3 * M, ['CASH_VOUCHER']]);
  assert.match(cash.gaps[0].text, /PC-9/);
  // Chưa nhập số dư đầu kỳ: sổ thiếu đúng tồn đầu 10M.
  const none = book(vouchers, entries.slice(1), range.to).gaps['152'];
  assert.deepEqual([none.diff, none.gaps[0].reason], [-10 * M, 'OPENING']);
  // Số dư đầu kỳ ghi 9M trong khi kho 10M.
  const wrong = { ...entries[0], lines: [{ account: '152', debit: 9 * M, credit: 0 }, { account: '4111', debit: 0, credit: 9 * M }] };
  assert.deepEqual(book(vouchers, [wrong, entries[1]], range.to).gaps['152'].diff, -1 * M);
  // Tháng trước ngày số dư đầu kỳ.
  assert.match(book(vouchers, entries, '2026-11-30').gaps['152'].gaps[0].text, /trước ngày số dư đầu kỳ 01\/12\/2026/);
  // Phiếu cũ thiếu tài khoản: vẫn mở được, báo đúng số phiếu.
  const broken = phieu('PN7', 'NHAP', d(12), 'KHAC', '', [['152', 1 * M]], { purpose: 'LA', counterAccount: undefined });
  const bad = book([...vouchers, broken, { kind: 'VOUCHER', id: 'x', entity: 'MIG', type: 'NHAP' }, { kind: 'VOUCHER', id: 'y', entity: 'MIG', type: 'NHAP', lines: [null, {}] }], entries, range.to);
  assert.deepEqual([bad.gaps['152'].diff, bad.gaps['152'].gaps[0].reason], [-1 * M, 'NOT_POSTED']);
  assert.match(bad.gaps['152'].gaps[0].text, /PN7/);
  // Xuất trả lại người bán, chọn tiền gửi: Nợ 331 đúng tên. Xuất bán chọn tiền mặt: vẫn vào giá vốn 632.
  const odd = stockLines([
    phieu('PX8', 'XUAT', d(12), 'KHAC', '112', [['152', 1 * M]], { partner: AN_PHAT }), phieu('PX9', 'XUAT', d(13), 'BAN_HANG', '111', [['156', 1 * M]]),
    phieu('PN8', 'NHAP', d(14), 'KHAC', '154', [['155', 1 * M]]), phieu('PN6', 'NHAP', d(15), 'KHAC', '154', [['152', 1 * M]])
  ], 'MIG');
  assert.deepEqual(odd.map((l) => [l.code, l.counter, l.cash, l.posting]), [['PX8', '331', true, 'POSTED'], ['PX9', '632', true, 'POSTED'], ['PN8', '154', false, 'FINISHED'], ['PN6', '154', false, 'POSTED']]);
}

// ---- 5. Giá vốn hai lần, doanh thu chưa có giá vốn ----
{
  const { vouchers, entries, range, d } = thang(2026);
  const sale = (code: string, amount: number) => gj(`DT-${code}`, d(25), [{ debitAccount: '131', creditAccount: '5112', amount, partner: 'Khách', contractCode: code }], { purpose: 'INVOICE' });
  const direct = gj('GT-2', d(31), [{ debitAccount: '632', creditAccount: '154', amount: 6 * M, contractCode: 'HD-A' }, { debitAccount: '632', creditAccount: '154', amount: 3 * M, contractCode: 'HD-C' }], { purpose: 'COSTING_154' });
  const closing = gj('KC', d(31), [{ debitAccount: '5112', creditAccount: '911', amount: 1 * M, contractCode: 'HD-B' }], { purpose: 'CLOSING_911' });
  const all = [...entries, direct, closing, sale('HD-A', 20 * M), sale('HD-B', 7 * M), sale('HD-C', 9 * M)];
  const { ledger } = book(vouchers, all, range.to);
  assert.deepEqual(doubleCosts(ledger, range.to), [{ contractCode: 'HD-A', direct: 6 * M, stock: 4.5 * M }]);
  assert.deepEqual(revenueWithoutCost(ledger, range).rows.map((r) => [r.contractCode, r.revenue]), [['HD-B', 7 * M]]);
  // Đảo phần thừa Nợ 155 / Có 632 thì hết báo.
  const fixed = book(vouchers, [...all, gj('SUA', d(31), [{ debitAccount: '155', creditAccount: '632', amount: 6 * M, contractCode: 'HD-A' }])], range.to);
  assert.deepEqual(doubleCosts(fixed.ledger, range.to), []);

  const lines = stockLines(vouchers, 'MIG');
  const order = (contractCode: string, finishedAccount: '155' | '632', status: 'DONE' | 'WIP' = 'DONE') => ({ contractCode, finishedAccount, status });
  assert.match(stockDestinationNotes([order('HD-A', '632')], lines, range)[0], /HD-A có hàng đi qua kho thành phẩm/);
  assert.deepEqual(stockDestinationNotes([order('HD-A', '155'), order('HD-C', '632'), order('HD-A', '632', 'WIP')], lines, range), []);
  assert.match(stockDestinationNotes([order('HD-C', '155')], lines, range)[0], /HD-C đưa giá thành vào 155 nhưng chưa có phiếu nhập kho/);
  // Hàng nhập tháng trước: không bảo chuyển sang 632 (sẽ ghi giá vốn hai lần), chỉ nhắc tính đúng tháng.
  const january = stockDestinationNotes([order('HD-A', '155')], lines, { from: '2027-01-01', to: '2027-01-31' });
  assert.ok(january.length === 1 && /nhập kho thành phẩm từ trước kỳ này/.test(january[0]) && !/632/.test(january[0]), january.join());

  // Tính giá thành khi kho chưa khóa: chặn; khóa rồi thì cho; không có quyền xem kho thì không chặn.
  const block = (over: Partial<StockSource>) => stockCostingBlock({ status: 'ready', truncated: false, settings: stockSettings(null), lines, ...over }, range.to);
  assert.match(block({}), /Kho tháng 12\/2026 chưa khóa sổ/);
  assert.equal(block({ settings: stockSettings({ lastClosedPeriod: '2026-12' }) }), '');
  assert.equal(block({ status: 'denied', lines: [] }), '');
  assert.ok(block({ status: 'loading', lines: [] }) && block({ status: 'failed', lines: [] }) && block({ truncated: true }));
}

// ---- 6. Nhiều phiếu kho không làm báo nhầm "chạm mức tải" của sổ chứng từ ----
{
  const many = Array.from({ length: 600 }, (_, i) => phieu(`PN-${i}`, 'NHAP', '2026-12-05', 'MUA_HANG', '331', [['152', 1000]], { partner: AN_PHAT }));
  const { merged, lines } = book(many, [], '2026-12-31');
  const report = (entries: StoredJournalDoc[]) => buildFinancialReport(entries, 'MIG', { from: '2026-12-01', to: '2026-12-31' }, 'T12', undefined, { payments: [], cap: 500, stock: { status: 'ready', truncated: false, settings: stockSettings(null), lines } });
  assert.ok(merged.length === 600 && !report(merged).issues.some((i) => i.code === 'LIST_CAP'));
  assert.ok(report([...merged, ...Array.from({ length: 500 }, (_, i) => gj(`gj-${i}`, '2026-12-01', [], { status: 'REJECTED' }))]).issues.some((i) => i.code === 'LIST_CAP'));
  assert.deepEqual(stockLedgerIssues({ source: undefined, entries: merged, ledger: buildGeneralLedger(merged, 'MIG'), entity: 'MIG', period: { from: '2026-12-01', to: '2026-12-31' } }), []);
}

async function main() {
  // ---- 7. Đọc theo trang: đủ, và biết khi còn thiếu ----
  const rows = Array.from({ length: 2500 }, (_, i) => ({ id: String(i).padStart(5, '0') }));
  const page = (size: number, list = rows) => async (after: string | null) => list.filter((r) => after === null || r.id > after).slice(0, size);
  assert.deepEqual(await readAllPages(page(1000), 1000, 60).then((r) => [r.docs.length, r.truncated]), [2500, false]);
  assert.deepEqual(await readAllPages(page(1000), 1000, 2).then((r) => [r.docs.length, r.truncated]), [2000, true]);
  assert.deepEqual(await readAllPages(page(1000, rows.slice(0, 2000)), 1000, 2).then((r) => [r.docs.length, r.truncated]), [2000, false]);
  assert.deepEqual(await readAllPages(page(1000, []), 1000, 2).then((r) => [r.docs.length, r.truncated]), [0, false]);

  // ---- 8. Kho chạy thật qua writeStock: giá trị tồn tính từ phiếu = danh mục kho = sổ cái, trước và sau khóa sổ ----
  const store: Record<string, Raw> = {
    'erp_users/kt': { id: 'kt', email: 'kt@mig.com.vn', fullName: 'kt', status: 'ACTIVE', accountKind: 'STAFF', role: 'DEPT_HEAD', departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', entity: 'MIG' }
  };
  let clock = Date.parse('2027-01-02T03:00:00.000Z');
  let seq = 0;
  const copy = (v: Raw) => JSON.parse(JSON.stringify(v)) as Raw;
  const run = async (data: Raw) => {
    const result = await planStockWrite(
      { uid: 'kt', email: 'kt@mig.com.vn', emailVerified: true, claims: { email_verified: true } }, { entity: 'MIG', ...data },
      async (path) => (store[path] ? copy(store[path]) : null),
      async (collection, equals) => Object.entries(store).filter(([p, v]) => p.startsWith(`${collection}/`) && Object.entries(equals).every(([f, x]) => v[f] === x)).map(([, v]) => copy(v)),
      new Date((clock += 1000)).toISOString(), (p) => `${p}-${(seq += 1)}`
    );
    if (result.ok) for (const w of result.writes) store[`${w.collection || 'erp_stock'}/${w.id}`] = copy(w.data);
    return result;
  };
  await run({ action: 'warehouseSave', code: 'K1', name: 'K1', ifMatch: '' });
  await run({ action: 'warehouseSave', code: 'K2', name: 'K2', ifMatch: '' });
  const goods: Array<[string, string]> = [['NVL', '152'], ['CCDC', '153'], ['TP', '155'], ['HH', '156']];
  for (const [group] of goods) await run({ action: 'itemSave', code: group, name: group, unit: 'Cái', group, ifMatch: '' });
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  let posted = 0;
  for (let i = 0; i < 260; i += 1) {
    const date = i < 130 ? `2026-11-${String(1 + Math.floor((i * 29) / 130)).padStart(2, '0')}` : `2026-12-${String(1 + Math.floor(((i - 130) * 30) / 130)).padStart(2, '0')}`;
    const [type, purpose] = ([['NHAP', 'MUA_HANG'], ['NHAP', 'MUA_HANG'], ['NHAP', 'KHAC'], ['NHAP', 'TON_DAU'], ['NHAP', 'SX_HOAN_THANH'], ['XUAT', 'BAN_HANG'], ['XUAT', 'SX_CHUNG'], ['XUAT', 'QUAN_LY'], ['XUAT', 'KHAC'], ['DIEU_CHUYEN', ''], ['KIEM_KE', '']] as const)[rnd(11)];
    const itemCode = goods[rnd(4)][0];
    const line = type === 'KIEM_KE' ? { itemCode, countedQty: rnd(30), unitCost: 1 + rnd(90_000) } : { itemCode, qty: 1 + rnd(20), ...(type === 'NHAP' ? { unitCost: 1 + rnd(90_000) } : {}) };
    const result = await run({ action: 'voucherPost', type, purpose, date, warehouseCode: rnd(3) ? 'K1' : 'K2', ...(type === 'DIEU_CHUYEN' ? { warehouseCode: 'K1', toWarehouseCode: 'K2' } : {}), partner: AN_PHAT, reason: 'số liệu thử', lines: [line] });
    if (result.ok) posted += 1;
  }
  assert.ok(posted > 150, `ghi được ${posted} phiếu`);
  const check = (label: string) => {
    const docs = Object.values(store);
    const vouchers = docs.filter((v) => v.kind === 'VOUCHER');
    const { gaps, lines, merged } = book(vouchers, [], '2027-01-31');
    for (const [code, account] of goods) {
      assert.equal(gaps[account].stock, docs.find((v) => v.kind === 'ITEM' && v.code === code)!.value, `${label} TK ${account}`);
      // Sổ cái chỉ thiếu tồn đầu và thành phẩm sản xuất xong, không thiếu gì khác.
      assert.ok(gaps[account].gaps.every((g) => g.reason === 'OPENING' || g.reason === 'FINISHED'), JSON.stringify(gaps[account].gaps));
    }
    // Mỗi dòng chứng từ ảo trỏ đúng dòng thẻ kho, cùng số tiền.
    for (const doc of merged) {
      for (const l of doc.lines as StoredJournalLine[]) {
        const move = store[`erp_stock/${l.ref}`];
        assert.deepEqual([move?.amount, move?.direction === 'IN' ? move?.account : move?.counterAccount, move?.direction === 'IN' ? move?.counterAccount : move?.account], [l.amount, l.debitAccount, l.creditAccount], `${label} ${l.ref}`);
      }
    }
    return lines.length;
  };
  const before = check('trước khóa sổ');
  assert.ok((await run({ action: 'periodClose', period: '2026-11' })).ok);
  assert.ok((await run({ action: 'periodClose', period: '2026-12' })).ok);
  assert.equal(check('sau khóa sổ'), before);
  console.log('stockLedger.test: ok');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
