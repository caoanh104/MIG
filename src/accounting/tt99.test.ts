/** Chuyển sang Thông tư 99 từ năm tài chính 2026. Chạy: npx tsx src/accounting/tt99.test.ts */
import assert from 'node:assert/strict';
import { cashVoucherForExpense, cashVoucherForReceipt } from './cashVoucher';
import { buildCashVoucherXlsx } from './cashVoucherExport';
import { buildCashVoucherHtml } from './cashVoucherPrint';
import { addSubAccount, applyChartImport, chartCataloguePayload, diffChartImport, effectiveChart, openAccounts, renameAccount, setAccountActive, type CompanyChartAccount } from './chartCatalogue';
import { chartAccount, standardAccounts } from './chartOfAccounts';
import { buildFinancialReport, buildFinancialReportXlsx, type FinancialReport } from './financialReportExport';
import { B01_ITEMS } from './financialStatements';
import type { StoredJournalDoc } from './generalLedger';
import { resolvePosting } from './posting';
import { FORM_CITATIONS, regimeOfDay } from './regime';
import { B01_TT99, B02_TT99, B03_TT99 } from './statementsTt99';

const M = 1_000_000;
const audit = { at: '2026-01-01T00:00:00Z', by: 'Kế toán trưởng' };
let seq = 0;
type L = [string, string, number, string?];
const gj = (day: string, lines: L[]): StoredJournalDoc => {
  seq += 1;
  return { id: `gj-${seq}`, code: `G${seq}`, kind: 'GENERAL_JOURNAL', entity: 'MIG', entryDate: day, status: 'APPROVED', lines: lines.map(([debitAccount, creditAccount, amount, partner = '']) => ({ debitAccount, creditAccount, amount, partner })) };
};
const pc = (day: string, debitAccount: string, creditAccount: string, amount: number, recipient = ''): StoredJournalDoc => {
  seq += 1;
  return { id: `exp-${seq}`, code: `P${seq}`, voucherKind: 'PHIEU_CHI', entity: 'MIG', entryDate: day, status: 'APPROVED', amount, debitAccount, creditAccount, recipient };
};
const chartDoc = (rows: CompanyChartAccount[]) => chartCataloguePayload('MIG', rows) as unknown as StoredJournalDoc;
const open = (rows: CompanyChartAccount[], code: string, name: string, parent: string): CompanyChartAccount[] => {
  const done = addSubAccount(rows, { code, name, parent }, audit);
  assert.ok(done.ok, done.ok ? '' : done.error);
  return done.rows;
};
const report = (docs: StoredJournalDoc[], year = 2026, period = { from: `${year}-01-01`, to: `${year}-12-31` }) => buildFinancialReport(docs, 'MIG', period, '');
const at = (r: FinancialReport, code: string, field: 'current' | 'compare' = 'current') => r.balanceSheet.rows.find((x) => x.code === code)![field];
const income = (r: FinancialReport, code: string) => r.income.find((x) => x.code === code)!.current;
const cash = (r: FinancialReport, code: string) => r.cashFlow.find((x) => x.code === code)!.current;
const codes = (r: FinancialReport) => r.issues.map((i) => i.code);

let rows: CompanyChartAccount[] = [];

// --- Chọn chế độ theo ngày ---
assert.deepEqual(['2025-12-31', '2026-01-01', '', null, 'sai'].map((d) => regimeOfDay(d)), ['TT200', 'TT99', 'TT99', 'TT99', 'TT99']);
assert.equal(report([], 2025).regime, 'TT200');
assert.equal(report([], 2026).regime, 'TT99');

// --- Bảng chỉ tiêu Thông tư 99: mã không trùng, mã con đều có dòng, mọi dòng đều nằm trong một tổng ---
for (const items of [B01_TT99, B01_ITEMS]) {
  const all = new Set(items.map((item) => item.code));
  assert.equal(all.size, items.length);
  const parts = items.flatMap((item) => item.sum || []);
  const memo = items.filter((item) => item.memo).map((item) => item.code);
  assert.deepEqual(memo, items === B01_TT99 ? ['411a', '411b'] : []);
  assert.deepEqual(parts.filter((code) => !all.has(code)), []);
  assert.equal(new Set(parts).size, parts.length);
  assert.deepEqual([...all].filter((code) => !parts.includes(code) && !memo.includes(code)).sort(), [items === B01_TT99 ? '280' : '270', '440']);
}
assert.equal(new Set(B02_TT99.map(([code]) => code)).size, B02_TT99.length);
assert.equal(B03_TT99.find(([code]) => code === '04')?.[1], '4. Chi phí đi vay đã trả');

// --- Mọi tài khoản dùng chung hai chế độ: số dư thường lên bảng như nhau, tổng bằng nhau ---
const dropped = new Set(standardAccounts('TT99').filter((a) => a.outside).map((a) => a.code));
const added = new Set(standardAccounts('TT200').filter((a) => a.outside).map((a) => a.code));
assert.deepEqual([...added].sort(), ['1383', '215', '2151', '21511', '21512', '2152', '2153', '2295', '2414', '332', '3433', '3525', '6275', '82111', '82112']);
assert.deepEqual([...dropped].sort(), ['1113', '1123', '1385', '161', '1611', '1612', '3385', '3433', '3524', '417', '441', '611', '631']);
for (const { code } of standardAccounts('TT99')) {
  if (dropped.has(code) || added.has(code) || code.startsWith('4111')) continue;
  for (const line of [[code, '4111', M], ['4111', code, M]] as L[]) {
    const [now, old] = [report([gj('2026-03-01', [line])]), report([gj('2025-03-01', [line])], 2025)];
    assert.equal(now.balanceSheet.difference.current, old.balanceSheet.difference.current, `TK ${code}`);
    assert.deepEqual([at(now, '280'), at(now, '440')], [at(old, '270'), at(old, '440')], `tổng TK ${code}`);
  }
}
// Tài khoản mới và trái phiếu lên đúng dòng.
for (const [code, item, side] of [['21511', '232', 1], ['21512', '234', 1], ['2152', '151', 1], ['2153', '152', 1], ['1383', '163', 1], ['332', '313', -1], ['3431', '321', -1], ['2414', '252', 1], ['3525', '322', -1]] as const) {
  const r = report([gj('2026-03-01', [side > 0 ? [code, '4111', M] : ['4111', code, M]])]);
  assert.deepEqual([at(r, item), r.balanceSheet.difference.current], [M, 0], `TK ${code}`);
}
assert.equal(at(report([gj('2026-03-01', [['632', '2295', M]])]), '153'), -M);
// Ghi 2151 mà không rõ giai đoạn: báo ghi vào tài khoản chi tiết, không tự chọn dòng.
const herd = report([gj('2026-03-01', [['2151', '4111', M]])]);
assert.deepEqual(herd.balanceSheet.unmapped, [{ code: '2151', balance: M }]);
assert.equal(at(report([gj('2026-03-01', [['21511', '4111', M], ['21512', '4111', 2 * M]])]), '230'), 3 * M);
// 411a, 411b là dòng "trong đó" của 411, không cộng thêm vào tổng.
const shares = report([gj('2026-03-01', [['131', '41111', 7 * M, 'A'], ['131', '41112', 3 * M, 'A']])]);
assert.deepEqual([...['411', '411a', '411b', '341', '400', '440'].map((code) => at(shares, code)), shares.balanceSheet.difference.current], [10 * M, 7 * M, 3 * M, 0, 10 * M, 10 * M, 0]);
// TK 343: trái phiếu thường lấy số thuần (mệnh giá - chiết khấu + phụ trội) cùng dòng vay, trái phiếu chuyển đổi dòng riêng.
const bonds: L[] = [['131', '34311', 100 * M, 'A'], ['34312', '131', 4 * M, 'A'], ['131', '34313', 1 * M, 'A'], ['131', '3432', 30 * M, 'A'], ['131', '3411', 9 * M, 'A']];
for (const [year, loan, convertible] of [[2026, '321', '340'], [2025, '320', '339']] as const) {
  const r = report([gj(`${year}-03-01`, bonds)], year);
  assert.deepEqual([at(r, loan), at(r, convertible), r.balanceSheet.difference.current], [106 * M, 30 * M, 0], `TK 343 năm ${year}`);
}
rows = open([], '34314', 'Trái phiếu thường dài hạn', '3431');
const longBond = report([chartDoc(rows), gj('2026-03-01', [['131', '34314', 60 * M, 'A'], ['131', '3431', 5 * M, 'A']])]);
assert.deepEqual([at(longBond, '339'), at(longBond, '321')], [60 * M, 5 * M]);
// Cổ tức còn ghi ở 338 thì vẫn ở phải trả khác.
assert.equal(at(report([gj('2026-03-01', [['4211', '3388', M, 'Cổ đông']])]), '320'), M);
// Tài khoản đã bỏ mà còn số dư: báo rõ, không âm thầm bỏ qua.
const old441 = report([gj('2026-03-01', [['4111', '441', M]])]);
assert.match(old441.issues.find((i) => i.code === 'UNMAPPED')?.message || '', /TK 441 .*Thông tư 99 đã bỏ/);

// Tài khoản đã bỏ nhưng vẫn lên được một chỉ tiêu (1113 ở Tiền, 3385 ở Phải trả khác): vẫn nhắc chuyển số dư.
const leftovers = report([gj('2026-03-01', [['131', '3385', M, 'A'], ['611', '131', M, 'A']])]);
assert.match(leftovers.issues.find((i) => i.code === 'DROPPED_BALANCE')?.message || '', /TK 3385, 611 còn số dư/);
assert.ok(!codes(report([gj('2025-03-01', [['131', '3385', M, 'A']])], 2025)).includes('DROPPED_BALANCE'));

// --- Bảng cân đối số phát sinh: 338 có cả phần theo đối tượng (3388) và phần không theo đối tượng (3383, 3387) ---
const payables = report([gj('2026-03-01', [['642', '3383', 9 * M], ['131', '3387', 4 * M, 'A'], ['3388', '711', 5 * M, 'B'], ['642', '3388', 2 * M, 'C']])]);
const row338 = payables.trial.rows.find((row) => row.code === '338')!;
assert.deepEqual([row338.closingDebit, row338.closingCredit], [5 * M, 15 * M]);
assert.deepEqual(payables.trial.balanced, { opening: true, turnover: true, closing: true });
// Số dư đầu kỳ lệch hai bên thì bảng cân đối phát sinh báo lỗi.
const crooked = report([{ id: 'opening-balance-MIG', kind: 'OPENING_BALANCE', entity: 'MIG', entryDate: '2026-01-01', status: 'APPROVED', lines: [{ account: '1121', debit: 9 * M, credit: 0 }, { account: '4111', debit: 0, credit: 8 * M }] }]);
assert.deepEqual(crooked.issues.filter((i) => i.code === 'TB_BALANCE').map((i) => [i.level, i.amount]), [['error', M], ['error', M]]);

// --- B02: chuyển qua lại giữa 511 và 521 không làm đổi doanh thu thuần ---
for (const swap of [['5211', '5112', 6 * M], ['5112', '5211', 6 * M]] as L[]) {
  const swapped = report([gj('2026-03-01', [['131', '5112', 100 * M, 'A'], ['5211', '131', 10 * M, 'A'], swap])]);
  assert.deepEqual(['01', '02', '10', '30'].map((code) => income(swapped, code)), [100 * M, 10 * M, 90 * M, 90 * M]);
}

// --- Năm đầu áp dụng: cột năm trước cũng theo chỉ tiêu mới ---
const twoYears = [gj('2025-06-01', [['131', '511', 200 * M, 'A'], ['635', '335', 3 * M]]), pc('2025-07-01', '1121', '515', 5 * M), gj('2026-06-01', [['131', '511', 50 * M, 'A']])];
const first = report(twoYears);
assert.equal(first.compareLabel, 'Năm trước');
const prior = (code: string) => first.income.find((x) => x.code === code)!.compare;
assert.deepEqual(['01', '21', '22', '23', '30'].map(prior), [200 * M, 0, 5 * M, 3 * M, 202 * M]);
assert.deepEqual([at(first, '280', 'compare'), at(first, '440', 'compare'), at(first, '420b', 'compare')], [205 * M, 205 * M, 202 * M]);
const last = report(twoYears, 2025);
assert.deepEqual(['21', '22', '30'].map((code) => income(last, code)), [5 * M, 3 * M, 202 * M]);

// --- Mã 21: mặc định 0; chỉ nhận khi pháp nhân mở tài khoản con có tên bán, thanh lý bất động sản đầu tư ---
const sale: L[] = [['131', '5117', 90 * M, 'A'], ['632', '217', 60 * M]];
const plain = report([gj('2026-03-01', sale)]);
assert.deepEqual(['01', '11', '21', '30'].map((code) => income(plain, code)), [90 * M, 60 * M, 0, 30 * M]);
assert.match(plain.notes.b02[0], /Mã 21 đang để 0/);
rows = open([], '51172', 'Doanh thu thanh lý bất động sản đầu tư', '5117');
rows = open(rows, '6322', 'Giá vốn thanh lý bất động sản đầu tư', '632');
const named = report([chartDoc(rows), gj('2026-03-01', [['131', '51172', 90 * M, 'A'], ['6322', '217', 60 * M], ['131', '511', 10 * M, 'A']])]);
assert.deepEqual(['01', '11', '20', '21', '30', '60'].map((code) => income(named, code)), [10 * M, 0, 10 * M, 30 * M, 40 * M, 40 * M]);

// --- 242, 341: tách ngắn hạn, dài hạn theo tên tài khoản con ---
const terms: L[] = [['242', '4111', 10 * M], ['4111', '341', 70 * M]];
const whole = report([gj('2026-03-01', terms)]);
assert.deepEqual(['161', '271', '321', '339'].map((code) => at(whole, code)), [0, 10 * M, 70 * M, 0]);
assert.match(whole.notes.b01.join(' '), /242 đang xếp hết vào dài hạn \(mã 271\).*341 đang xếp hết vào ngắn hạn \(mã 321\)/);
rows = open([], '2421', 'Chi phí trả trước ngắn hạn', '242');
rows = open(rows, '2422', 'Chi phí trả trước dài hạn', '242');
rows = open(rows, '34111', 'Vay dài hạn', '3411');
rows = open(rows, '341111', 'Vay dài hạn đến hạn trả trong năm', '34111');
const termLines: L[] = [['2421', '4111', 4 * M], ['2422', '4111', 6 * M], ['4111', '3411', 20 * M], ['4111', '34111', 50 * M], ['4111', '341111', 5 * M]];
for (const [year, want] of [[2026, { '161': 4, '271': 6, '321': 25, '339': 50 }], [2025, { '151': 4, '261': 6, '320': 25, '338': 50 }]] as const) {
  const r = report([chartDoc(rows), gj(`${year}-03-01`, termLines)], year);
  for (const [code, value] of Object.entries(want)) assert.equal(at(r, code), value * M, `${year} mã ${code}`);
  assert.deepEqual([r.balanceSheet.difference.current, r.balanceSheet.reversed, r.balanceSheet.unmapped], [0, [], []]);
}

// Tên lồng nhau: con của mã "đến hạn trả" lại ghi dài hạn thì vẫn phải có chỗ trên B01.
rows = open([], '3413', 'Vay dài hạn', '341');
rows = open(rows, '34131', 'Vay dài hạn đến hạn trả trong năm', '3413');
rows = open(rows, '341311', 'Phần gia hạn thành dài hạn', '34131');
const nested = report([chartDoc(rows), gj('2026-03-01', [['4111', '3413', 50 * M], ['4111', '34131', 5 * M], ['4111', '341311', 2 * M]])]);
assert.deepEqual([at(nested, '339'), at(nested, '321'), nested.balanceSheet.difference.current, nested.balanceSheet.unmapped], [52 * M, 5 * M, 0, []]);

// --- B03: trả tiền mua tài sản cố định qua 331 ---
const start: StoredJournalDoc = { id: 'opening-balance-MIG', kind: 'OPENING_BALANCE', entity: 'MIG', entryDate: '2026-01-01', status: 'APPROVED', lines: [{ account: '1121', debit: 900 * M, credit: 0 }, { account: '331', partner: 'NCC Cũ', debit: 0, credit: 100 * M }, { account: '4111', debit: 0, credit: 800 * M }] };
const machine = (partner: string): L[] => [['2112', '331', 50 * M, partner], ['1332', '331', 5 * M, partner]];
const sure = report([start, gj('2026-02-01', machine('NCC Máy')), pc('2026-02-10', '331', '1121', 55 * M, 'ncc  máy')]);
assert.deepEqual([cash(sure, '02'), cash(sure, '21'), codes(sure).includes('CF_SUPPLIER')], [0, -55 * M, false]);
assert.equal(cash(sure, '70'), 845 * M);
// Vừa bán máy vừa bán linh kiện, hoặc còn nợ cũ: không đoán, để mã 02 và báo.
const mixed = report([start, gj('2026-02-01', [...machine('NCC Máy'), ['152', '331', 20 * M, 'NCC Máy']]), pc('2026-02-10', '331', '1121', 55 * M, 'NCC Máy')]);
assert.deepEqual([cash(mixed, '02'), cash(mixed, '21')], [-55 * M, 0]);
assert.match(mixed.issues.find((i) => i.code === 'CF_SUPPLIER')?.message || '', /55\.000\.000 đ .*NCC Máy/);
const owed = report([start, gj('2026-02-01', machine('NCC Cũ')), pc('2026-02-10', '331', '1121', 55 * M, 'NCC Cũ')]);
assert.deepEqual([cash(owed, '21'), codes(owed).includes('CF_SUPPLIER')], [0, true]);
// Trả quá giá mua: phần vượt để mã 02. Kỳ sau chỉ còn phần chưa trả.
const over = report([start, gj('2026-02-01', machine('NCC Máy')), pc('2026-02-10', '331', '1121', 40 * M, 'NCC Máy'), pc('2026-04-10', '331', '1121', 25 * M, 'NCC Máy')], 2026, { from: '2026-04-01', to: '2026-06-30' });
assert.deepEqual([cash(over, '21'), cash(over, '02')], [-15 * M, -10 * M]);
// Trả lại máy, bù trừ công nợ: giảm phần còn phải trả cho tài sản. Mua 55, trả lại 22, chi 55 thì chỉ 33 ở mã 21.
const returned = report([start, gj('2026-02-01', machine('NCC Máy')), gj('2026-02-05', [['331', '2112', 20 * M, 'NCC Máy'], ['331', '1332', 2 * M, 'NCC Máy']]), pc('2026-02-10', '331', '1121', 55 * M, 'NCC Máy')]);
assert.deepEqual([cash(returned, '21'), cash(returned, '02')], [-33 * M, -22 * M]);
// Nhà cung cấp hàng hóa bình thường thì không bị báo.
assert.ok(!codes(report([start, gj('2026-02-01', [['152', '331', 9 * M, 'NCC Vải']]), pc('2026-02-10', '331', '1121', 9 * M, 'NCC Vải')])).includes('CF_SUPPLIER'));
// Thanh lý: nhắc khi mã 22 bằng 0, lên đúng mã khi có tài khoản con của 711.
const sold = [start, gj('2026-02-01', [['214', '211', 30 * M], ['811', '211', 5 * M]])];
assert.ok(codes(report([...sold, pc('2026-02-02', '1121', '711', 8 * M)])).includes('CF_DISPOSAL'));
rows = open([], '7111', 'Thu nhượng bán, thanh lý tài sản cố định', '711');
const sold22 = report([chartDoc(rows), ...sold, pc('2026-02-02', '1121', '7111', 8 * M)]);
assert.deepEqual([cash(sold22, '22'), cash(sold22, '06'), codes(sold22).includes('CF_DISPOSAL')], [8 * M, 0, false]);

// --- Hệ thống tài khoản ---
const name = (list: ReturnType<typeof effectiveChart>, code: string) => list.find((a) => a.code === code)?.name;
const [now, old] = [effectiveChart([]), effectiveChart([], 'TT200')];
assert.deepEqual(['112', '155', '242', '419'].map((c) => name(now, c)), ['Tiền gửi không kỳ hạn', 'Sản phẩm', 'Chi phí chờ phân bổ', 'Cổ phiếu mua lại của chính mình']);
assert.deepEqual(['112', '155', '242', '419'].map((c) => name(old, c)), ['Tiền gửi Ngân hàng', 'Thành phẩm', 'Chi phí trả trước', 'Cổ phiếu quỹ']);
assert.deepEqual(['1383', '2151', '2414', '3525', '6275', '6415', '82112'].map((c) => name(now, c)), ['Thuế tiêu thụ đặc biệt của hàng nhập khẩu', 'Súc vật nuôi cho sản phẩm định kỳ', 'Nâng cấp, cải tạo tài sản cố định', 'Dự phòng phải trả khác', 'Thuế, phí, lệ phí', 'Thuế, phí, lệ phí', 'Chi phí thuế thu nhập doanh nghiệp bổ sung theo quy định về thuế tối thiểu toàn cầu']);
assert.equal(name(old, '6415'), 'Chi phí bảo hành');
assert.ok(![...now, ...old].some((a) => /chờ đối chiếu/.test(a.name)) && !B01_TT99.some((item) => /TK \d/.test(item.label)));
assert.deepEqual([chartAccount('82111')?.parent, chartAccount('82111')?.level], ['8211', 3]);
const selectable = (list: ReturnType<typeof effectiveChart>, code: string) => openAccounts(list).some((a) => a.code === code);
// Tài khoản đã bỏ: đọc được tên, không chọn được từ 2026; năm 2025 vẫn chọn được. Tài khoản mới thì ngược lại.
assert.deepEqual([name(now, '441') !== undefined, selectable(now, '441'), selectable(old, '441')], [true, false, true]);
assert.deepEqual([selectable(now, '332'), selectable(old, '332')], [true, false]);
// 3433 không thuộc thông tư nào: đọc được, không chọn mới ở cả hai năm.
assert.deepEqual([name(now, '3433'), selectable(now, '3433'), selectable(old, '3433'), selectable(now, '34313'), selectable(old, '34313')], ['Phụ trội trái phiếu', false, false, true, true]);
// Pháp nhân tự mở lại thì chọn được, và đổi tên không làm mất trạng thái đó.
const reopened = setAccountActive([], '441', true, audit);
assert.ok(reopened.ok && selectable(effectiveChart(reopened.rows), '441'));
const again = reopened.ok && renameAccount(reopened.rows, { code: '441', name: chartAccount('441')!.name }, audit);
assert.ok(again && again.ok && selectable(effectiveChart(again.rows), '441'));
const renamedOnly = renameAccount([], { code: '441', name: 'Tên khác' }, audit);
assert.ok(renamedOnly.ok && !selectable(effectiveChart(renamedOnly.rows), '441'));
// Danh mục riêng đã lưu trước khi đổi chế độ: giữ nguyên mã, tên, trạng thái, kể cả mã nay trùng Thông tư 99.
const saved: CompanyChartAccount[] = [
  ['332', 'Cổ tức phải trả cổ đông', '', 1, true], ['3321', 'Cổ tức năm 2024', '332', 2, true], ['461', 'Nguồn kinh phí sự nghiệp', '', 1, true],
  ['6111', 'Mua nguyên liệu', '611', 2, true], ['242', 'Chi phí trả trước của công ty', '', 1, true], ['11211', 'MB Bank 0001', '1121', 3, false], ['82111', 'Thuế TNDN trong năm', '8211', 3, true]
].map(([code, label, parent, level, active]) => ({ code, name: label, nameEn: '', nature: '', parent, level, active, createdAt: '', createdBy: '', updatedAt: '', updatedBy: '' }) as CompanyChartAccount);
for (const list of [effectiveChart(saved), effectiveChart(saved, 'TT200')]) {
  for (const row of saved) {
    const found = list.find((a) => a.code === row.code);
    assert.deepEqual([found?.name, found?.active, found?.parent || ''], [row.name, row.active, row.parent], `giữ TK ${row.code}`);
  }
}
const imported = applyChartImport(saved, diffChartImport([['Số tài khoản', 'Tên tài khoản'], ['332', 'Cổ tức phải trả cổ đông'], ['441', 'Nguồn vốn đầu tư xây dựng cơ bản']], saved), new Set(), audit);
assert.deepEqual(imported.map((r) => [r.code, r.name, r.active]).sort(), saved.map((r) => [r.code, r.name, r.active]).sort());

// --- Lập phiếu: mã đã bỏ bị chặn từ 2026, năm 2025 vẫn ghi được ---
const post = (accounts: ReturnType<typeof effectiveChart>) =>
  resolvePosting({ draft: { currency: 'VND', exchangeRate: 1, originalAmount: 0, debitAccount: '611', creditAccount: '1111', bankAccountId: '', manualAccounts: true }, method: 'Tiền mặt', vndAmount: 5, amountLocked: false, banks: [], voucherKind: 'PHIEU_CHI', accounts });
const blocked = post(now);
assert.match(blocked.ok ? '' : blocked.error, /611 đã bỏ theo Thông tư 99/);
assert.equal(post(old).ok, true);

// --- Phiếu thu, phiếu chi: số hiệu mẫu không đổi, căn cứ theo ngày trên phiếu ---
const receipt = (date: string) => cashVoucherForReceipt({ code: 'PT-1', date, entity: 'MIG', amount: 5 * M, method: 'Tiền mặt' }, []);
assert.deepEqual([receipt('31/12/2025').formCode, receipt('31/12/2025').citation], ['01-TT', FORM_CITATIONS.TT200]);
assert.deepEqual([receipt('01/01/2026').formCode, receipt('01/01/2026').citation], ['01-TT', FORM_CITATIONS.TT99]);
assert.equal(receipt('2025-12-31').citation, FORM_CITATIONS.TT200);
const expense = cashVoucherForExpense({ code: 'PC-1', date: '05/02/2026', entity: 'MIG', amount: 5 * M, method: 'Tiền mặt', debitAccount: '242', creditAccount: '1111' }, []);
assert.deepEqual([expense.formCode, expense.citation, expense.posting.debitName], ['02-TT', FORM_CITATIONS.TT99, 'Chi phí chờ phân bổ']);
assert.ok(buildCashVoucherHtml(receipt('01/01/2026')).includes(FORM_CITATIONS.TT99));
assert.ok(buildCashVoucherHtml(receipt('31/12/2025')).includes(FORM_CITATIONS.TT200));

// --- File Excel phiếu thu ---
const ExcelJS = await import('exceljs');
const Book = (ExcelJS as unknown as { default?: { Workbook: new () => import('exceljs').Workbook } }).default?.Workbook || ExcelJS.Workbook;
const voucherBook = new Book();
await voucherBook.xlsx.load((await buildCashVoucherXlsx(receipt('01/01/2026'))) as unknown as ArrayBuffer);
const voucherCells: unknown[] = [];
voucherBook.worksheets[0].eachRow((row) => voucherCells.push(...(row.values as unknown[])));
assert.ok(voucherCells.includes(FORM_CITATIONS.TT99) && !voucherCells.includes(FORM_CITATIONS.TT200));

// --- File Excel: tên báo cáo, căn cứ, mã tổng theo năm ---
for (const [r, title, citation, totalCode] of [[first, 'BÁO CÁO TÌNH HÌNH TÀI CHÍNH', FORM_CITATIONS.TT99, '280'], [last, 'BẢNG CÂN ĐỐI KẾ TOÁN', FORM_CITATIONS.TT200, '270']] as const) {
  const book = new Book();
  await book.xlsx.load((await buildFinancialReportXlsx(r)) as unknown as ArrayBuffer);
  const sheet = book.getWorksheet('B01-DN')!;
  assert.deepEqual([sheet.getCell('A4').value, sheet.getCell('A5').value, sheet.getCell('A6').value], ['Mẫu số B01 - DN', citation, title]);
  const found: unknown[][] = [];
  sheet.eachRow((row) => found.push((row.values as unknown[]).slice(1)));
  assert.equal(found.find((row) => row[1] === totalCode)?.[2], at(r, totalCode));
  assert.equal(book.getWorksheet('B02-DN')!.getCell('A5').value, citation);
}

console.log('tt99.test: ok');
