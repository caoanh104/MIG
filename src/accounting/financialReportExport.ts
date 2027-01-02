/**
 * Gom số liệu báo cáo tài chính của một pháp nhân và xuất Excel (5 sheet: B01, B02, B03, cân đối phát sinh, kiểm tra).
 */
import { effectiveChartFor } from './chartCatalogue';
import { viFromIso } from './bankCatalogue';
import {
  buildGeneralLedger,
  buildTrialBalance,
  computeBalances,
  type GeneralLedger,
  type LedgerIssue,
  type StoredJournalDoc,
  type TrialBalance
} from './generalLedger';
import {
  buildBalanceSheet,
  buildCashFlowStatement,
  buildIncomeStatement,
  comparePeriod,
  DEFAULT_REPORT_CONFIG,
  fiscalYearStart,
  reportIssues,
  type BalanceSheet,
  type ReportConfig,
  type StatementRow
} from './financialStatements';
import { depreciationIssues } from './assetChecks';
import { periodIssues, sourceIssues } from './periodEnd';
import { purchaseIssues } from './purchaseChecks';
import { FORM_CITATIONS, REGIME_NAMES, regimeOfDay, type Regime } from './regime';
import { disposalIssue, reportConfigFor, reportNotes } from './reportSetup';
import { stockLedgerIssues, type StockSource } from './stockReconcile';
import type { CompanyEntity, DateRange } from './types';
import { getCompanyProfile } from '../config/company';
import { createXlsxWorkbook } from '../utils/xlsxExport';

export interface FinancialReport {
  entity: CompanyEntity;
  period: DateRange;
  periodText: string;
  ledger: GeneralLedger;
  trial: TrialBalance;
  balanceSheet: BalanceSheet;
  income: StatementRow[];
  cashFlow: StatementRow[];
  /** Tên cột so sánh của B02, B03: "Năm trước" khi báo cáo cả năm, còn lại "Lũy kế từ đầu năm". */
  compareLabel: string;
  /** Chế độ kế toán của năm tài chính đang báo cáo. */
  regime: Regime;
  b01Title: string;
  /** Chú thích dưới từng báo cáo: số liệu đang xếp vào đâu. */
  notes: { b01: string[]; b02: string[]; b03: string[] };
  issues: LedgerIssue[];
}

export interface ReportSource {
  /** Phiếu thu (erp_payments) để báo phiếu đã xác nhận tiền mà chưa định khoản. */
  payments: Parameters<typeof sourceIssues>[0]['payments'];
  /** Số dòng tối đa tải về một lần. */
  cap: number;
  /** Phần kho đã ghép vào `entries`. Bỏ trống: không xét kho. */
  stock?: StockSource;
}

export function buildFinancialReport(
  entries: readonly StoredJournalDoc[],
  entity: CompanyEntity,
  period: DateRange,
  periodText: string,
  /** Bỏ trống: mẫu theo năm tài chính của kỳ. */
  baseConfig?: ReportConfig,
  source?: ReportSource
): FinancialReport {
  const ledger = buildGeneralLedger(entries, entity);
  const regime = baseConfig?.regime || regimeOfDay(fiscalYearStart(period.to, DEFAULT_REPORT_CONFIG.fiscalYearStartMonth));
  const chart = effectiveChartFor(entries, entity, regime);
  const setup = reportConfigFor(period, chart, baseConfig);
  const { config } = setup;
  const names = new Map(chart.map((a) => [a.code, a.name]));
  const trial = buildTrialBalance(computeBalances(ledger, period), (code) => names.get(code) || '');
  const balanceSheet = buildBalanceSheet(ledger, period, config);
  const income = buildIncomeStatement(ledger, period, config);
  const cash = buildCashFlowStatement(ledger, period, config);
  const issues = [
    ...(source ? sourceIssues({ entries, entity, period, openingDate: ledger.opening?.date, ...source }) : []),
    ...stockLedgerIssues({ source: source?.stock, entries, ledger, entity, period }),
    ...ledger.issues,
    ...reportIssues(balanceSheet, income, cash.current, config),
    ...periodIssues(ledger, period, config.fiscalYearStartMonth, config.codes),
    ...depreciationIssues(entries, ledger, period),
    ...purchaseIssues(entries, ledger, period)
  ];
  const disposal = disposalIssue(ledger, period, cash.current.values.get('22') || 0);
  if (disposal) issues.push(disposal);
  if (!config.interestExpensePrefixes.length && income.some((row) => row.code === config.codes.financeCost && row.current)) {
    issues.push({
      level: 'info',
      code: 'INTEREST_SPLIT',
      message: `Mã ${config.codes.interest} (chi phí lãi vay) chưa tách được vì TK 635 chưa có tài khoản con cho lãi vay. Mở tài khoản con của 635 tên "Chi phí lãi vay" ở Hệ thống tài khoản rồi định khoản lãi vay vào đó.`
    });
  }
  if (!trial.balanced.turnover) {
    issues.push({ level: 'error', code: 'TB_TURNOVER', message: 'Tổng phát sinh Nợ khác tổng phát sinh Có.' });
  }
  const t = trial.totals;
  for (const [ok, when, debit, credit] of [
    [trial.balanced.opening, 'đầu kỳ', t.openingDebit, t.openingCredit],
    [trial.balanced.closing, 'cuối kỳ', t.closingDebit, t.closingCredit]
  ] as const) {
    if (ok) continue;
    issues.push({
      level: 'error',
      code: 'TB_BALANCE',
      message: `Bảng cân đối số phát sinh: tổng dư Nợ ${when} ${debit.toLocaleString('vi-VN')} đ khác tổng dư Có ${credit.toLocaleString('vi-VN')} đ. Kiểm tra số dư đầu kỳ.`,
      amount: debit - credit
    });
  }
  const compareLabel = comparePeriod(period, config.fiscalYearStartMonth).label;
  return {
    entity,
    period,
    periodText,
    ledger,
    trial,
    balanceSheet,
    income,
    cashFlow: cash.rows,
    compareLabel,
    regime: config.regime,
    b01Title: config.b01Title,
    notes: reportNotes(ledger, period, setup),
    issues
  };
}

type Sheet = import('exceljs').Worksheet;
const MONEY = '#,##0;(#,##0);"-"';

function heading(sheet: Sheet, report: FinancialReport, form: string, title: string, columns: number, citation = FORM_CITATIONS[report.regime]) {
  const profile = getCompanyProfile(report.entity);
  sheet.addRow([`Đơn vị báo cáo: ${profile.name}`]);
  sheet.addRow([`Địa chỉ: ${profile.address}`]);
  sheet.addRow([`Mã số thuế: ${profile.taxId}`]);
  const formRow = sheet.addRow([`Mẫu số ${form}`]);
  formRow.getCell(1).font = { bold: true };
  sheet.addRow([citation]);
  const titleRow = sheet.addRow([title]);
  titleRow.font = { bold: true, size: 14 };
  sheet.addRow([`${report.periodText} (${viFromIso(report.period.from)} – ${viFromIso(report.period.to)})`]);
  sheet.addRow(['Đơn vị tính: Đồng Việt Nam']);
  sheet.addRow([]);
  for (let r = 1; r <= 8; r += 1) sheet.mergeCells(r, 1, r, columns);
}

function header(sheet: Sheet, values: string[]) {
  const row = sheet.addRow(values);
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
  row.alignment = { vertical: 'middle', wrapText: true };
}

function statement(sheet: Sheet, rows: StatementRow[], compareLabel: string, currentLabel: string) {
  sheet.columns = [{ width: 70 }, { width: 10 }, { width: 22 }, { width: 22 }];
  header(sheet, ['Chỉ tiêu', 'Mã số', currentLabel, compareLabel]);
  for (const item of rows) {
    const row = sheet.addRow([item.label, item.code, item.code ? item.current : null, item.code ? item.compare : null]);
    row.getCell(3).numFmt = MONEY;
    row.getCell(4).numFmt = MONEY;
    if (item.bold) row.font = { bold: true };
  }
}

function signatures(sheet: Sheet, report: FinancialReport) {
  const profile = getCompanyProfile(report.entity);
  sheet.addRow([]);
  const titles = sheet.addRow(['Người lập biểu', '', 'Kế toán trưởng', 'Giám đốc']);
  titles.font = { bold: true };
  sheet.addRow(['(Ký, họ tên)', '', '(Ký, họ tên)', '(Ký, họ tên, đóng dấu)']);
  sheet.addRow([]);
  sheet.addRow([]);
  sheet.addRow(['', '', profile.chiefAccountant, profile.representativeName]);
}

export async function buildFinancialReportXlsx(report: FinancialReport): Promise<Uint8Array> {
  const book = await createXlsxWorkbook();
  book.creator = 'MIG Enterprise Platform';

  const b01 = book.addWorksheet('B01-DN');
  heading(b01, report, 'B01 - DN', report.b01Title, 4);
  statement(b01, report.balanceSheet.rows, 'Số đầu năm', 'Số cuối kỳ');
  signatures(b01, report);

  const b02 = book.addWorksheet('B02-DN');
  heading(b02, report, 'B02 - DN', 'BÁO CÁO KẾT QUẢ HOẠT ĐỘNG KINH DOANH', 4);
  statement(b02, report.income, report.compareLabel, 'Kỳ này');
  signatures(b02, report);

  const b03 = book.addWorksheet('B03-DN');
  heading(b03, report, 'B03 - DN', 'BÁO CÁO LƯU CHUYỂN TIỀN TỆ (Theo phương pháp trực tiếp)', 4);
  statement(b03, report.cashFlow, report.compareLabel, 'Kỳ này');
  signatures(b03, report);

  const tb = book.addWorksheet('Cân đối phát sinh');
  // Chưa có nguồn nói Thông tư 99 giữ số hiệu S06-DN, nên từ 2026 không ghi căn cứ trên bảng dùng nội bộ này.
  heading(tb, report, 'S06 - DN', 'BẢNG CÂN ĐỐI SỐ PHÁT SINH', 8, report.regime === 'TT200' ? FORM_CITATIONS.TT200 : '');
  tb.columns = [{ width: 10 }, { width: 44 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }];
  header(tb, ['Số hiệu TK', 'Tên tài khoản', 'Dư Nợ đầu kỳ', 'Dư Có đầu kỳ', 'Phát sinh Nợ', 'Phát sinh Có', 'Dư Nợ cuối kỳ', 'Dư Có cuối kỳ']);
  const money = (row: import('exceljs').Row) => {
    for (let c = 3; c <= 8; c += 1) row.getCell(c).numFmt = MONEY;
  };
  for (const item of report.trial.rows) {
    const row = tb.addRow([item.code, item.name, item.openingDebit, item.openingCredit, item.debit, item.credit, item.closingDebit, item.closingCredit]);
    money(row);
    if (item.level === 1) row.font = { bold: true };
  }
  const t = report.trial.totals;
  const total = tb.addRow(['', 'Tổng cộng', t.openingDebit, t.openingCredit, t.debit, t.credit, t.closingDebit, t.closingCredit]);
  money(total);
  total.font = { bold: true };

  const check = book.addWorksheet('Kiểm tra số liệu');
  check.columns = [{ width: 12 }, { width: 100 }, { width: 18 }];
  header(check, ['Mức', 'Nội dung', 'Số tiền']);
  const level = { error: 'Lỗi', warning: 'Cần xem', info: 'Ghi chú' } as const;
  check.addRow(['Ghi chú', `Mẫu biểu theo ${REGIME_NAMES[report.regime]}.`, null]);
  for (const note of [...report.notes.b01, ...report.notes.b02, ...report.notes.b03]) check.addRow(['Ghi chú', note, null]);
  if (!report.issues.length) check.addRow(['', 'Không có cảnh báo.', null]);
  for (const issue of report.issues) {
    const row = check.addRow([level[issue.level], issue.message, issue.amount ?? null]);
    row.getCell(3).numFmt = MONEY;
  }

  const raw = await book.xlsx.writeBuffer();
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  const view = raw as Uint8Array;
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
}

export function financialReportFileName(report: Pick<FinancialReport, 'entity' | 'period'>): string {
  return `BCTC-${report.entity}-${report.period.from}_${report.period.to}.xlsx`;
}
