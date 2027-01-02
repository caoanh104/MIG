/**
 * Bộ chứng từ mẫu một tháng (01/2026) của một công ty lắp ráp nhỏ, đáp án tính tay theo mã chỉ tiêu Thông tư 99
 * và cách MISA trình bày. Cùng bộ đó đặt ở năm 2025 phải ra mã Thông tư 200. Mọi số là số giả định, đơn vị đồng. Chạy: npx tsx src/accounting/sampleMonth.test.ts
 *
 * Chứng từ dựng đúng dạng phần mềm lưu: phiếu thu (ptj-… kèm phiếu thanh toán), phiếu chi, chứng từ tổng hợp, số dư đầu kỳ.
 */
import assert from 'node:assert/strict';
import { annotateReceiptJournals } from './bankLedger';
import { addSubAccount, chartCataloguePayload, chartDocId } from './chartCatalogue';
import { buildFinancialReport, buildFinancialReportXlsx, type FinancialReport } from './financialReportExport';
import { buildClosingLines, CLOSING_PURPOSE } from './financialStatements';
import { type StoredJournalDoc, type StoredJournalLine } from './generalLedger';
import { journalPayload, openingPayload, validateOpening } from './journalDocs';
import { buildRetainedLines, closingOverrun, firstNegativeCash, pendingPeriodEnd, priorYearUnclosed, RETAINED_PURPOSE, retainedOverrun, retainedToMove } from './periodEnd';
import { draftFromEntry, receiptJournalId } from './posting';
import { isChartAccount } from './chartOfAccounts';
import type { CompanyEntity } from './types';

const K = 1_000;
const M = 1_000_000;
const JAN = { from: '2026-01-01', to: '2026-01-31' };

const AN_PHAT = 'Công ty An Phát';
const BINH_MINH = 'Công ty Bình Minh';
const CUONG_THINH = 'Công ty Cường Thịnh';
const LINH_KIEN = 'NCC Linh Kiện';
const KHUON = 'NCC Khuôn Mẫu';

let seq = 0;
function journal(date: string, note: string, lines: StoredJournalLine[], purpose = 'MANUAL', entity: CompanyEntity = 'MIG'): StoredJournalDoc {
  seq += 1;
  return { ...journalPayload({ entity, date, note, lines, purpose, preparedBy: 'Kế toán', now: 1_000_000 + seq }), status: 'APPROVED' } as StoredJournalDoc;
}
function voucher(date: string, debitAccount: string, creditAccount: string, amount: number, recipient: string): StoredJournalDoc {
  seq += 1;
  return { id: `exp-${seq}`, code: `PC-${seq}`, voucherKind: 'PHIEU_CHI', status: 'APPROVED', entity: 'MIG', entryDate: date, amount, debitAccount, creditAccount, recipient, currency: 'VND', exchangeRate: 1, originalAmount: amount };
}
const payments: Array<{ code: string; accountingStatus: string; amount: number; entity: string; date: string; partnerName: string }> = [];
function receipt(date: string, debitAccount: string, creditAccount: string, amount: number, partnerName: string): StoredJournalDoc {
  seq += 1;
  const code = `PT-${seq}`;
  payments.push({ code, accountingStatus: 'CONFIRMED_BY_ACCOUNTING', amount, entity: 'MIG', date, partnerName });
  return { id: receiptJournalId(code), code, voucherKind: 'PHIEU_THU', status: 'PENDING', entity: 'MIG', entryDate: date, amount, debitAccount, creditAccount, partnerName, currency: 'VND', exchangeRate: 1, originalAmount: amount };
}
const line = (debitAccount: string, creditAccount: string, amount: number, partner = ''): StoredJournalLine => ({ debitAccount, creditAccount, amount, partner });

const openingLines = [
  { account: '1111', partner: '', debit: 50 * M, credit: 0 },
  { account: '1121', partner: '', debit: 450 * M, credit: 0 },
  { account: '131', partner: AN_PHAT, debit: 120 * M, credit: 0 },
  { account: '131', partner: BINH_MINH, debit: 0, credit: 30 * M },
  { account: '152', partner: '', debit: 80 * M, credit: 0 },
  { account: '155', partner: '', debit: 40 * M, credit: 0 },
  { account: '2112', partner: '', debit: 600 * M, credit: 0 },
  { account: '2141', partner: '', debit: 0, credit: 150 * M },
  { account: '242', partner: '', debit: 24 * M, credit: 0 },
  { account: '331', partner: LINH_KIEN, debit: 0, credit: 90 * M },
  { account: '331', partner: KHUON, debit: 15 * M, credit: 0 },
  { account: '3331', partner: '', debit: 0, credit: 10 * M },
  { account: '3334', partner: '', debit: 0, credit: 5 * M },
  { account: '334', partner: '', debit: 0, credit: 45 * M },
  { account: '3383', partner: '', debit: 0, credit: 9 * M },
  { account: '3411', partner: '', debit: 0, credit: 200 * M },
  { account: '4111', partner: '', debit: 0, credit: 800 * M },
  { account: '4211', partner: '', debit: 0, credit: 40 * M }
];
assert.equal(validateOpening(openingLines, isChartAccount), null);

const interest = addSubAccount([], { code: '6351', name: 'Chi phí lãi vay', parent: '635' }, { at: '2026-01-01T00:00:00Z', by: 'Kế toán trưởng' });
assert.ok(interest.ok);

const documents: StoredJournalDoc[] = [
  chartCataloguePayload('MIG', interest.rows, chartDocId('MIG')) as unknown as StoredJournalDoc,
  { ...openingPayload({ entity: 'MIG', date: '2026-01-01', lines: openingLines, preparedBy: 'Kế toán' }), status: 'APPROVED' } as StoredJournalDoc,
  receipt('2026-01-02', '1121', '4111', 300 * M, 'Cổ đông góp vốn'),
  journal('2026-01-03', 'Mua nguyên liệu, thuế 10%', [line('152', '331', 200 * M, LINH_KIEN), line('1331', '331', 20 * M, LINH_KIEN)]),
  voucher('2026-01-05', '331', '1121', 30 * M, KHUON),
  journal('2026-01-06', 'Xuất nguyên liệu cho sản xuất', [line('621', '152', 180 * M)]),
  receipt('2026-01-08', '1121', '131', 60 * M, CUONG_THINH),
  voucher('2026-01-10', '334', '1121', 45 * M, 'Trả lương tháng 12'),
  voucher('2026-01-10', '3383', '1121', 9 * M, 'Bảo hiểm xã hội Hà Nội'),
  voucher('2026-01-12', '3331', '1121', 10 * M, 'Kho bạc Nhà nước'),
  voucher('2026-01-12', '3334', '1121', 5 * M, 'Kho bạc Nhà nước'),
  voucher('2026-01-15', '331', '1121', 150 * M, LINH_KIEN),
  journal('2026-01-20', 'Bán thành phẩm, thuế 10%', [line('131', '5112', 400 * M, AN_PHAT), line('131', '3331', 40 * M, AN_PHAT), line('632', '155', 250 * M)]),
  journal('2026-01-22', 'Khách trả lại hàng', [line('5212', '131', 20 * M, AN_PHAT), line('3331', '131', 2 * M, AN_PHAT), line('155', '632', 12_500 * K)]),
  receipt('2026-01-25', '1121', '131', 300 * M, AN_PHAT),
  voucher('2026-01-26', '6417', '1111', 8 * M, 'Vận chuyển'),
  voucher('2026-01-26', '1331', '1111', 800 * K, 'Vận chuyển'),
  voucher('2026-01-27', '6427', '1111', 12 * M, 'Thuê văn phòng'),
  voucher('2026-01-27', '1331', '1111', 1_200 * K, 'Thuê văn phòng'),
  voucher('2026-01-28', '6351', '1121', 2 * M, 'Ngân hàng, lãi vay'),
  voucher('2026-01-28', '3411', '1121', 20 * M, 'Ngân hàng, gốc vay'),
  receipt('2026-01-29', '1121', '711', 5 * M, 'Thu phạt vi phạm hợp đồng'),
  receipt('2026-01-29', '1121', '515', 500 * K, 'Lãi tiền gửi'),
  voucher('2026-01-29', '811', '1111', 1 * M, 'Chi phí khác'),
  journal('2026-01-31', 'Lương tháng 1', [line('622', '334', 60 * M), line('6271', '334', 15 * M), line('6411', '334', 10 * M), line('6421', '334', 25 * M)]),
  // Công ty chịu 23,5%: BHXH 17,5; BHYT 3; BHTN 1; kinh phí công đoàn 2. Trừ lương 10,5%: 8; 1,5; 1. Thuế TNCN 1 triệu.
  journal('2026-01-31', 'Bảo hiểm công ty chịu', [
    line('622', '3383', 10_500 * K), line('622', '3384', 1_800 * K), line('622', '3386', 600 * K), line('622', '3382', 1_200 * K),
    line('6271', '3383', 2_625 * K), line('6271', '3384', 450 * K), line('6271', '3386', 150 * K), line('6271', '3382', 300 * K),
    line('6411', '3383', 1_750 * K), line('6411', '3384', 300 * K), line('6411', '3386', 100 * K), line('6411', '3382', 200 * K),
    line('6421', '3383', 4_375 * K), line('6421', '3384', 750 * K), line('6421', '3386', 250 * K), line('6421', '3382', 500 * K)
  ]),
  journal('2026-01-31', 'Bảo hiểm trừ lương, thuế TNCN', [line('334', '3383', 8_800 * K), line('334', '3384', 1_650 * K), line('334', '3386', 1_100 * K), line('334', '3335', 1 * M)]),
  journal('2026-01-31', 'Khấu hao', [line('6274', '2141', 8 * M), line('6414', '2141', 1 * M), line('6424', '2141', 3 * M)]),
  journal('2026-01-31', 'Phân bổ chi phí trả trước', [line('6273', '242', 2 * M)]),
  journal('2026-01-31', 'Tính giá thành', [
    line('154', '621', 180 * M), line('154', '622', 74_100 * K), line('154', '6271', 18_525 * K), line('154', '6274', 8 * M), line('154', '6273', 2 * M),
    line('155', '154', 250 * M)
  ], 'COSTING_154'),
  journal('2026-01-31', 'Khấu trừ thuế GTGT', [line('3331', '1331', 22 * M)]),
  journal('2026-01-31', 'Thuế TNDN tạm tính 20%', [line('8211', '3334', 15_555 * K)])
];

/** Đáp án tính tay. Mã không liệt kê phải bằng 0. */
const B01_END: Record<string, number> = {
  '100': 1_339_625 * K, '110': 871_500 * K, '111': 871_500 * K,
  '130': 283 * M, '131': 238 * M, '132': 45 * M,
  '140': 185_125 * K, '141': 185_125 * K,
  '200': 460 * M, '220': 438 * M, '221': 438 * M, '222': 600 * M, '223': -162 * M, '270': 22 * M, '271': 22 * M,
  '280': 1_799_625 * K,
  '300': 597_405 * K, '310': 597_405 * K, '311': 160 * M, '312': 90 * M, '314': 32_555 * K, '315': 97_450 * K, '320': 37_400 * K, '321': 180 * M,
  '400': 1_202_220 * K, '411': 1_100 * M, '420': 102_220 * K, '420a': 40 * M, '420b': 62_220 * K,
  '440': 1_799_625 * K
};
const B01_START: Record<string, number> = {
  '100': 755 * M, '110': 500 * M, '111': 500 * M, '130': 135 * M, '131': 120 * M, '132': 15 * M, '140': 120 * M, '141': 120 * M,
  '200': 474 * M, '220': 450 * M, '221': 450 * M, '222': 600 * M, '223': -150 * M, '270': 24 * M, '271': 24 * M, '280': 1_229 * M,
  '300': 389 * M, '310': 389 * M, '311': 90 * M, '312': 30 * M, '314': 15 * M, '315': 45 * M, '320': 9 * M, '321': 200 * M,
  '400': 840 * M, '411': 800 * M, '420': 40 * M, '420a': 40 * M, '440': 1_229 * M
};
/** Cùng số liệu theo mã Thông tư 200. */
const B01_END_200: Record<string, number> = {
  '100': 1_339_625 * K, '110': 871_500 * K, '111': 871_500 * K,
  '130': 283 * M, '131': 238 * M, '132': 45 * M,
  '140': 185_125 * K, '141': 185_125 * K,
  '200': 460 * M, '220': 438 * M, '221': 438 * M, '222': 600 * M, '223': -162 * M, '260': 22 * M, '261': 22 * M,
  '270': 1_799_625 * K,
  '300': 597_405 * K, '310': 597_405 * K, '311': 160 * M, '312': 90 * M, '313': 32_555 * K, '314': 97_450 * K, '319': 37_400 * K, '320': 180 * M,
  '400': 1_202_220 * K, '410': 1_202_220 * K, '411': 1_100 * M, '421': 102_220 * K, '421a': 40 * M, '421b': 62_220 * K,
  '440': 1_799_625 * K
};
const B01_START_200: Record<string, number> = {
  '100': 755 * M, '110': 500 * M, '111': 500 * M, '130': 135 * M, '131': 120 * M, '132': 15 * M, '140': 120 * M, '141': 120 * M,
  '200': 474 * M, '220': 450 * M, '221': 450 * M, '222': 600 * M, '223': -150 * M, '260': 24 * M, '261': 24 * M, '270': 1_229 * M,
  '300': 389 * M, '310': 389 * M, '311': 90 * M, '312': 30 * M, '313': 15 * M, '314': 45 * M, '319': 9 * M, '320': 200 * M,
  '400': 840 * M, '410': 840 * M, '411': 800 * M, '421': 40 * M, '421a': 40 * M, '440': 1_229 * M
};
const B02: Record<string, number> = {
  '01': 400 * M, '02': 20 * M, '10': 380 * M, '11': 237_500 * K, '20': 142_500 * K, '22': 500 * K, '23': 2 * M, '24': 2 * M,
  '25': 21_350 * K, '26': 45_875 * K, '30': 73_775 * K, '31': 5 * M, '32': 1 * M, '40': 4 * M, '50': 77_775 * K, '51': 15_555 * K, '60': 62_220 * K
};
const B02_200: Record<string, number> = {
  '01': 400 * M, '02': 20 * M, '10': 380 * M, '11': 237_500 * K, '20': 142_500 * K, '21': 500 * K, '22': 2 * M, '23': 2 * M,
  '25': 21_350 * K, '26': 45_875 * K, '30': 73_775 * K, '31': 5 * M, '32': 1 * M, '40': 4 * M, '50': 77_775 * K, '51': 15_555 * K, '60': 62_220 * K
};
const B03: Record<string, number> = {
  '01': 360 * M, '02': -202 * M, '03': -45 * M, '04': -2 * M, '05': -5 * M, '06': 5 * M, '07': -20 * M, '20': 91 * M,
  '27': 500 * K, '30': 500 * K, '31': 300 * M, '34': -20 * M, '40': 280 * M, '50': 371_500 * K, '60': 500 * M, '70': 871_500 * K
};
/** Dư đầu Nợ, dư đầu Có, phát sinh Nợ, phát sinh Có, dư cuối Nợ, dư cuối Có (trước kết chuyển 911). */
const TRIAL: Record<string, [number, number, number, number, number, number]> = {
  '111': [50 * M, 0, 0, 23 * M, 27 * M, 0],
  '112': [450 * M, 0, 665_500 * K, 271 * M, 844_500 * K, 0],
  '131': [120 * M, 30 * M, 440 * M, 382 * M, 238 * M, 90 * M],
  '133': [0, 0, 22 * M, 22 * M, 0, 0],
  '152': [80 * M, 0, 200 * M, 180 * M, 100 * M, 0],
  '154': [0, 0, 282_625 * K, 250 * M, 32_625 * K, 0],
  '155': [40 * M, 0, 262_500 * K, 250 * M, 52_500 * K, 0],
  '211': [600 * M, 0, 0, 0, 600 * M, 0],
  '214': [0, 150 * M, 0, 12 * M, 0, 162 * M],
  '242': [24 * M, 0, 0, 2 * M, 22 * M, 0],
  '331': [15 * M, 90 * M, 180 * M, 220 * M, 45 * M, 160 * M],
  '333': [0, 15 * M, 39 * M, 56_555 * K, 0, 32_555 * K],
  '334': [0, 45 * M, 57_550 * K, 110 * M, 0, 97_450 * K],
  '338': [0, 9 * M, 9 * M, 37_400 * K, 0, 37_400 * K],
  '341': [0, 200 * M, 20 * M, 0, 0, 180 * M],
  '411': [0, 800 * M, 0, 300 * M, 0, 1_100 * M],
  '421': [0, 40 * M, 0, 0, 0, 40 * M],
  '511': [0, 0, 0, 400 * M, 0, 400 * M],
  '515': [0, 0, 0, 500 * K, 0, 500 * K],
  '521': [0, 0, 20 * M, 0, 20 * M, 0],
  '621': [0, 0, 180 * M, 180 * M, 0, 0],
  '622': [0, 0, 74_100 * K, 74_100 * K, 0, 0],
  '627': [0, 0, 28_525 * K, 28_525 * K, 0, 0],
  '632': [0, 0, 250 * M, 12_500 * K, 237_500 * K, 0],
  '635': [0, 0, 2 * M, 0, 2 * M, 0],
  '641': [0, 0, 21_350 * K, 0, 21_350 * K, 0],
  '642': [0, 0, 45_875 * K, 0, 45_875 * K, 0],
  '711': [0, 0, 0, 5 * M, 0, 5 * M],
  '811': [0, 0, 1 * M, 0, 1 * M, 0],
  '821': [0, 0, 15_555 * K, 0, 15_555 * K, 0]
};

/** So từng dòng, gom mọi dòng lệch rồi mới báo để thấy hết một lượt. */
function check(report: FinancialReport, want: { end: Record<string, number>; start: Record<string, number>; income: Record<string, number>; cash: Record<string, number> }): string[] {
  const diffs: string[] = [];
  const cmp = (label: string, got: number, right: number) => {
    if (got !== right) diffs.push(`${label}: phần mềm ${got.toLocaleString('vi-VN')}, đúng ${right.toLocaleString('vi-VN')}`);
  };
  for (const row of report.balanceSheet.rows) {
    cmp(`B01 mã ${row.code} cuối kỳ`, row.current, want.end[row.code] || 0);
    cmp(`B01 mã ${row.code} đầu năm`, row.compare, want.start[row.code] || 0);
  }
  for (const row of report.income) cmp(`B02 mã ${row.code}`, row.current, want.income[row.code] || 0);
  for (const row of report.cashFlow) if (row.code) cmp(`B03 mã ${row.code}`, row.current, want.cash[row.code] || 0);
  return diffs;
}

const entries = annotateReceiptJournals(documents, payments);
const source = { payments, cap: 500 };
const report = buildFinancialReport(entries, 'MIG', JAN, 'Tháng 1/2026', undefined, source);
assert.deepEqual(check(report, { end: B01_END, start: B01_START, income: B02, cash: B03 }), []);
assert.deepEqual([report.regime, report.b01Title], ['TT99', 'BÁO CÁO TÌNH HÌNH TÀI CHÍNH']);

// --- Cùng bộ chứng từ đặt ở năm 2025: mẫu và mã Thông tư 200, mọi tổng giữ nguyên ---
const to2025 = <T extends { entryDate?: string; date?: string }>(doc: T): T => ({ ...doc, entryDate: doc.entryDate?.replace('2026', '2025'), date: doc.date?.replace('2026', '2025') });
const JAN_25 = { from: '2025-01-01', to: '2025-01-31' };
const report25 = buildFinancialReport(annotateReceiptJournals(documents.map(to2025), payments.map(to2025)), 'MIG', JAN_25, 'Tháng 1/2025', undefined, source);
assert.deepEqual(check(report25, { end: B01_END_200, start: B01_START_200, income: B02_200, cash: B03 }), []);
assert.deepEqual([report25.regime, report25.b01Title], ['TT200', 'BẢNG CÂN ĐỐI KẾ TOÁN']);
const total = (r: FinancialReport, code: string) => r.balanceSheet.rows.find((row) => row.code === code)!;
for (const [now, old] of [['280', '270'], ['100', '100'], ['200', '200'], ['300', '300'], ['400', '400'], ['440', '440']]) {
  assert.deepEqual([total(report, now).current, total(report, now).compare], [total(report25, old).current, total(report25, old).compare], `tổng ${now}`);
}
assert.deepEqual([report.balanceSheet.difference, report25.balanceSheet.difference], [{ current: 0, compare: 0 }, { current: 0, compare: 0 }]);
// Tên tài khoản trên bảng cân đối phát sinh theo năm.
assert.equal(report.trial.rows.find((r) => r.code === '242')?.name, 'Chi phí chờ phân bổ');
assert.equal(report25.trial.rows.find((r) => r.code === '242')?.name, 'Chi phí trả trước');

// --- Bảng cân đối số phát sinh ---
const top = report.trial.rows.filter((r) => r.level === 1);
assert.deepEqual(
  Object.fromEntries(top.map((r) => [r.code, [r.openingDebit, r.openingCredit, r.debit, r.credit, r.closingDebit, r.closingCredit]])),
  TRIAL
);
assert.deepEqual(report.trial.balanced, { opening: true, turnover: true, closing: true });
assert.equal(report.trial.totals.openingDebit, 1_379 * M);
// Sổ mẫu có TK 211 mà chưa lập thẻ tài sản: thêm một ghi chú nhắc lập thẻ.
assert.deepEqual(report.issues.map((i) => i.code).sort(), ['CF_DEFAULT', 'NOT_CLOSED', 'NO_ASSET_CARDS'].sort());

// --- Sổ cái vài tài khoản: số dư lũy kế sau từng chứng từ ---
function running(code: string, opening: number, partner = ''): number[] {
  let balance = opening;
  return report.ledger.lines
    .filter((l) => (l.debitAccount.startsWith(code) || l.creditAccount.startsWith(code)) && (!partner || l.partner === partner))
    .map((l) => (balance += (l.debitAccount.startsWith(code) ? 1 : -1) * l.amount));
}
assert.deepEqual(running('1111', 50 * M), [42 * M, 41_200 * K, 29_200 * K, 28 * M, 27 * M]);
assert.deepEqual(running('131', 120 * M, AN_PHAT), [520 * M, 560 * M, 540 * M, 538 * M, 238 * M]);
assert.deepEqual(running('152', 80 * M), [280 * M, 100 * M]);
assert.deepEqual(running('3331', -10 * M), [0, -40 * M, -38 * M, -16 * M]);

// --- File Excel đúng bằng số trên màn hình ---
const ExcelJS = await import('exceljs');
const Book = (ExcelJS as unknown as { default?: { Workbook: new () => import('exceljs').Workbook } }).default?.Workbook || ExcelJS.Workbook;
async function excelRows(from: FinancialReport, sheet: string): Promise<unknown[][]> {
  const book = new Book();
  await book.xlsx.load((await buildFinancialReportXlsx(from)) as unknown as ArrayBuffer);
  const out: unknown[][] = [];
  book.getWorksheet(sheet)!.eachRow((row) => out.push((row.values as unknown[]).slice(1)));
  return out;
}
for (const [sheet, rows] of [['B01-DN', report.balanceSheet.rows], ['B02-DN', report.income], ['B03-DN', report.cashFlow]] as const) {
  const byCode = new Map((await excelRows(report, sheet)).map((r) => [r[1], r]));
  for (const row of rows) if (row.code) assert.deepEqual(byCode.get(row.code)?.slice(0, 4), [row.label, row.code, row.current, row.compare], `${sheet} ${row.code}`);
}
const trialRows = new Map((await excelRows(report, 'Cân đối phát sinh')).map((r) => [r[0], r]));
for (const r of report.trial.rows) {
  assert.deepEqual(trialRows.get(r.code)?.slice(2), [r.openingDebit, r.openingCredit, r.debit, r.credit, r.closingDebit, r.closingCredit]);
}

// --- Kết chuyển lãi lỗ: B01, B02 không đổi, TK 5 đến 9 hết số dư, TK 4212 nhận 62,22 triệu ---
const closing = buildClosingLines(report.ledger, JAN);
assert.equal(closing.result, 62_220 * K);
assert.deepEqual(closing.skippedProduction, []);
const closingDoc = journal('2026-01-31', 'Kết chuyển tháng 1', closing.lines, CLOSING_PURPOSE);
const closed = buildFinancialReport([...entries, closingDoc], 'MIG', JAN, 'Tháng 1/2026', undefined, source);
assert.deepEqual(check(closed, { end: B01_END, start: B01_START, income: B02, cash: B03 }), []);
assert.deepEqual(closed.trial.rows.filter((r) => '56789'.includes(r.code[0]) && (r.closingDebit || r.closingCredit)), []);
assert.equal(closed.trial.rows.find((r) => r.code === '4212')?.closingCredit, 62_220 * K);

// Lập kết chuyển lần hai: còn chứng từ chờ duyệt thì báo; đã duyệt bản đầu thì bản trùng bị chặn khi duyệt.
assert.equal(pendingPeriodEnd([...entries, { ...closingDoc, status: 'PENDING' }], 'MIG', CLOSING_PURPOSE)?.id, closingDoc.id);
assert.equal(pendingPeriodEnd([...entries, closingDoc], 'MIG', CLOSING_PURPOSE), undefined);
assert.equal(pendingPeriodEnd([{ ...closingDoc, status: 'PENDING', entity: 'MVN' }], 'MIG', CLOSING_PURPOSE), undefined);
assert.equal(closingOverrun(report.ledger, closingDoc), '');
assert.notEqual(closingOverrun(closed.ledger, closingDoc), '');
// Lùi ngày bản trùng về trước bản đã duyệt vẫn bị chặn.
assert.notEqual(closingOverrun(closed.ledger, { ...closingDoc, entryDate: '2026-01-30' }), '');

// --- Sang năm 2027: 4212 năm trước phải chuyển sang 4211 ---
const Q1_27 = { from: '2027-01-01', to: '2027-03-31' };
const sale27 = journal('2027-02-10', 'Dịch vụ', [line('131', '5113', 50 * M, AN_PHAT)]);
const at = (r: FinancialReport, code: string, field: 'current' | 'compare' = 'current') => r.balanceSheet.rows.find((x) => x.code === code)![field];
const notClosed = buildFinancialReport([...entries, sale27], 'MIG', Q1_27, 'Quý 1/2027');
assert.equal(priorYearUnclosed(notClosed.ledger, Q1_27), 62_220 * K);
assert.ok(notClosed.issues.some((i) => i.code === 'PRIOR_YEAR_OPEN'));
const next = [...entries, closingDoc, sale27];
const before = buildFinancialReport(next, 'MIG', Q1_27, 'Quý 1/2027');
assert.equal(before.issues.find((i) => i.code === 'RETAINED_OPEN')?.amount, 62_220 * K);
assert.equal(at(before, '420b'), 112_220 * K);
const retained = buildRetainedLines(before.ledger, Q1_27);
assert.deepEqual(retained, { date: '2027-01-01', amount: 62_220 * K, lines: [{ debitAccount: '4212', creditAccount: '4211', amount: 62_220 * K, note: 'Kết chuyển lợi nhuận chưa phân phối năm trước' }] });
const after = buildFinancialReport([...next, journal(retained.date, 'Đầu năm', retained.lines, RETAINED_PURPOSE)], 'MIG', Q1_27, 'Quý 1/2027');
assert.equal(at(after, '420a'), 102_220 * K);
assert.equal(at(after, '420b'), 50 * M);
assert.equal(after.balanceSheet.difference.current, 0);
assert.ok(!after.issues.some((i) => i.code === 'RETAINED_OPEN'));
assert.deepEqual(buildRetainedLines(after.ledger, Q1_27).lines, []);
const retainedDoc = journal(retained.date, '', retained.lines, RETAINED_PURPOSE);
assert.equal(retainedOverrun(before.ledger, retainedDoc), false);
assert.equal(retainedOverrun(after.ledger, retainedDoc), true);
// Đã chuyển ở tháng 3 thì đứng ở tháng 1 bấm lại cũng không đề nghị chuyển nữa.
const movedInMarch = buildFinancialReport([...next, { ...retainedDoc, entryDate: '2027-03-01' }], 'MIG', Q1_27, '').ledger;
assert.deepEqual(buildRetainedLines(movedInMarch, { from: '2027-01-01', to: '2027-01-31' }).lines, []);

// Báo cáo năm: cột so sánh là năm trước, không lặp lại số năm nay.
const year27 = buildFinancialReport(next, 'MIG', { from: '2027-01-01', to: '2027-12-31' }, 'Năm 2027');
assert.equal(year27.compareLabel, 'Năm trước');
assert.deepEqual([year27.income[0].current, year27.income[0].compare], [50 * M, 400 * M]);
assert.equal(year27.cashFlow.find((r) => r.code === '70')?.compare, 871_500 * K);
assert.equal(year27.cashFlow.find((r) => r.code === '60')?.current, 871_500 * K);
assert.equal(before.compareLabel, 'Lũy kế từ đầu năm');

// --- Các bẫy nhỏ ---
const small = (docs: StoredJournalDoc[], period = JAN) => buildFinancialReport(docs, 'MIG', period, '');
const codes = (r: FinancialReport) => r.issues.map((i) => i.code);
// Một khách ghi hai kiểu chữ vẫn là một đối tượng; thiếu đối tượng thì phải cảnh báo.
const sameName = small([journal('2026-01-05', '', [line('131', '511', 100 * M, 'Công ty An Phát')]), voucher('2026-01-09', '1121', '131', 100 * M, 'CÔNG TY  AN PHÁT')]);
assert.deepEqual([at(sameName, '131'), at(sameName, '312')], [0, 0]);
assert.ok(codes(small([journal('2026-01-05', '', [line('131', '511', 100 * M)])])).includes('NO_PARTNER'));
// Chi phí sản xuất chưa chuyển sang 154: là dở dang, không phải lỗ. B01 và B02 cùng lợi nhuận.
const openCost = small([journal('2026-01-05', '', [line('152', '331', 100 * M, LINH_KIEN), line('621', '152', 60 * M)])]);
assert.deepEqual([at(openCost, '141'), at(openCost, '420b'), openCost.income.at(-1)?.current], [100 * M, 0, 0]);
assert.equal(openCost.balanceSheet.difference.current, 0);
assert.ok(codes(openCost).includes('PRODUCTION_OPEN'));
// Khấu hao ghi vào TK cấp 1 (214) vẫn lên mã 223.
const plain214 = small([journal('2026-01-05', '', [line('642', '214', 12 * M)])]);
assert.deepEqual([at(plain214, '223'), plain214.balanceSheet.difference.current], [-12 * M, 0]);
// Đầu kỳ ghi 152, 3331; phát sinh ghi TK con: bù nhau, không tách hai bên.
const subAccount = small([
  { ...openingPayload({ entity: 'MIG', date: '2026-01-01', preparedBy: '', lines: [{ account: '152', partner: '', debit: 80 * M, credit: 0 }, { account: '3331', partner: '', debit: 0, credit: 10 * M }, { account: '4111', partner: '', debit: 0, credit: 70 * M }] }), status: 'APPROVED' } as StoredJournalDoc,
  journal('2026-01-05', '', [line('632', '1521', 60 * M), line('33311', '711', 10 * M)])
]);
assert.deepEqual([at(subAccount, '141'), at(subAccount, '163'), at(subAccount, '314'), subAccount.balanceSheet.difference.current], [20 * M, 0, 0, 0]);
// Đầu kỳ ghi thẳng 333, 334, 338 mà nộp, trả ở TK con: cũng bù nhau.
const level1 = small([journal('2026-01-05', '', [line('642', '333', 10 * M), line('3331', '711', 10 * M), line('642', '334', 45 * M), line('3341', '711', 45 * M), line('642', '338', 9 * M), line('3383', '711', 9 * M)])]);
assert.deepEqual(['163', '135', '314', '315', '320'].map((code) => at(level1, code)), [0, 0, 0, 0, 0]);
assert.deepEqual([level1.balanceSheet.difference.current, level1.balanceSheet.reversed], [0, []]);
// Nộp bảo hiểm ghi TK 338 kèm tên cơ quan nhận: vẫn bù với 3383. Không bù với 3387, không bù 3341 với 3348.
const paid338 = small([journal('2026-01-05', '', [line('642', '3383', 9 * M)]), voucher('2026-01-10', '338', '1121', 9 * M, 'Bảo hiểm xã hội Hà Nội')]);
assert.deepEqual([at(paid338, '135'), at(paid338, '320')], [0, 0]);
const deferred = small([journal('2026-01-05', '', [line('338', '711', 10 * M), line('131', '3387', 10 * M, AN_PHAT), line('3341', '711', 2 * M), line('642', '3348', 7 * M)])]);
assert.deepEqual(['135', '319', '315'].map((code) => at(deferred, code)), [12 * M, 10 * M, 7 * M]);
assert.equal(deferred.balanceSheet.difference.current, 0);
// Đối tượng trùng tên bù trước, kết quả như nhau dù ghi sổ theo thứ tự nào.
const mixed = [line('642', '3388', 5 * M), line('642', '3388', 5 * M, 'B'), line('338', '711', 5 * M, 'B')];
for (const lines of [mixed, [...mixed].reverse()]) {
  const r = small([journal('2026-01-05', '', lines)]);
  assert.deepEqual([at(r, '135'), at(r, '320')], [0, 5 * M]);
}
// Hai loại thuế khác nhau thì không bù: nộp thừa TNDN là phải thu, còn nợ GTGT là phải trả.
const twoTaxes = small([journal('2026-01-05', '', [line('131', '3331', 10 * M, AN_PHAT), line('3334', '711', 3 * M)])]);
assert.deepEqual([at(twoTaxes, '163'), at(twoTaxes, '314')], [3 * M, 10 * M]);
// Xuất kho mà chưa ghi nhập kho: nói rõ tài khoản nào dư ngược.
const reversed = small([journal('2026-01-05', '', [line('632', '152', 60 * M)])]);
assert.deepEqual(reversed.balanceSheet.reversed, [{ code: '152', balance: -60 * M }]);
assert.match(reversed.issues.find((i) => i.code === 'REVERSED')?.message || '', /TK 152 dư Có 60\.000\.000/);
// Chi vượt tạm ứng: công ty còn nợ người ứng, nằm ở phải trả khác.
const overspent = small([journal('2026-01-05', '', [line('642', '141', 3 * M, 'Nguyễn Văn A')])]);
assert.deepEqual([at(overspent, '320'), overspent.balanceSheet.difference.current], [3 * M, 0]);
// Chứng từ nháp, bị từ chối, của công ty khác, phiếu thu chưa xác nhận: không lên báo cáo.
const noise: StoredJournalDoc[] = [
  { ...voucher('2026-01-15', '642', '1111', 7 * M, 'X'), status: 'PENDING' },
  { ...voucher('2026-01-15', '642', '1111', 7 * M, 'X'), status: 'REJECTED' },
  { ...voucher('2026-01-15', '642', '1111', 7 * M, 'X'), entity: 'MVN' },
  { ...journal('2026-01-15', '', [line('642', '331', 7 * M, 'X')]), status: 'PENDING' },
  journal('2026-01-15', '', [line('642', '331', 7 * M, 'X')], 'MANUAL', 'MSG'),
  { id: receiptJournalId('PT-CHO'), code: 'PT-CHO', voucherKind: 'PHIEU_THU', status: 'APPROVED', entity: 'MIG', entryDate: '2026-01-15', amount: 7 * M, debitAccount: '1121', creditAccount: '131', partnerName: AN_PHAT }
];
const noisy = buildFinancialReport(annotateReceiptJournals([...documents, ...noise], [...payments, { code: 'PT-CHO', accountingStatus: 'PENDING_ACCOUNTING', amount: 7 * M, entity: 'MIG', date: '2026-01-15', partnerName: AN_PHAT }]), 'MIG', JAN, '');
assert.deepEqual(check(noisy, { end: B01_END, start: B01_START, income: B02, cash: B03 }), []);
assert.equal(noisy.issues.find((i) => i.code === 'PENDING')?.count, 3);
// Ngày hạch toán quyết định kỳ báo cáo, không phải ngày trên phiếu.
const dated: StoredJournalDoc = { ...voucher('2026-01-31', '642', '1111', 4 * M, 'X'), date: '03/02/2026' };
assert.equal(small([dated]).income.find((r) => r.code === '26')?.current, 4 * M);
assert.equal(draftFromEntry(dated, { voucherKind: 'PHIEU_CHI', method: 'Tiền mặt' }).entryDate, '2026-01-31');
// Phiếu thu đã xác nhận tiền mà chưa định khoản, và danh sách chạm mức tải: phải báo lỗi ngay trên báo cáo.
const late = { code: 'PT-KD08', accountingStatus: 'CONFIRMED_BY_ACCOUNTING', amount: 55 * M, entity: 'MIG', date: '20/01/2026', partnerName: AN_PHAT };
const missing = buildFinancialReport(entries, 'MIG', JAN, '', undefined, { payments: [...payments, late, { ...late, code: 'PT-MVN', entity: 'MVN' }, { ...late, code: 'PT-T2', date: '20/02/2026' }], cap: 500 });
assert.deepEqual([missing.issues[0].code, missing.issues[0].count, missing.issues[0].amount], ['RECEIPT_NOT_BOOKED', 1, 55 * M]);
assert.equal(buildFinancialReport(entries, 'MIG', JAN, '', undefined, { payments, cap: entries.length }).issues[0].code, 'LIST_CAP');
// Quỹ tiền mặt âm giữa tháng dù cuối tháng dương.
const dip = small([
  { ...openingPayload({ entity: 'MIG', date: '2026-01-01', preparedBy: '', lines: [{ account: '1111', partner: '', debit: 5 * M, credit: 0 }, { account: '4111', partner: '', debit: 0, credit: 5 * M }] }), status: 'APPROVED' } as StoredJournalDoc,
  voucher('2026-01-10', '642', '1111', 8 * M, 'X'),
  voucher('2026-01-20', '1111', '1121', 20 * M, 'Rút tiền gửi')
]);
assert.match(dip.issues.find((i) => i.code === 'CASH_NEGATIVE')?.message || '', /TK 111\) âm 3\.000\.000 đ trên sổ từ ngày 10\/01\/2026/);
// Đã âm từ đầu kỳ thì báo ngay, dù trong kỳ không có phát sinh.
assert.deepEqual(firstNegativeCash({ ...dip.ledger, lines: dip.ledger.lines.slice(0, 1) }, { from: '2026-02-01', to: '2026-02-28' }), [{ code: '111', date: '2026-02-01', balance: -3 * M }]);
// Số dư đầu kỳ nhập giữa năm: 4212 là lãi của chính năm đó, không đề nghị chuyển.
const midYear = small([{ ...openingPayload({ entity: 'MIG', date: '2026-07-01', preparedBy: '', lines: [{ account: '1121', partner: '', debit: 9 * M, credit: 0 }, { account: '4212', partner: '', debit: 0, credit: 9 * M }] }), status: 'APPROVED' } as StoredJournalDoc], { from: '2026-07-01', to: '2026-09-30' });
assert.equal(retainedToMove(midYear.ledger, midYear.period), 0);
assert.ok(codes(midYear).includes('OPENING_MID_YEAR'));

console.log('sampleMonth.test: ok');
