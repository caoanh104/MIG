/**
 * Việc cuối kỳ và đầu năm: chặn kết chuyển 911 hai lần, chuyển lợi nhuận năm trước từ 4212 sang 4211,
 * và các điều phải xem trước khi dùng báo cáo (danh sách tải thiếu, phiếu thu chưa định khoản, quỹ âm, số dư nhập giữa năm).
 * Chỉ đọc số liệu và báo; không tự ghi sổ.
 */
import { entryDateIso } from './bankLedger';
import { viFromIso } from './bankCatalogue';
import {
  computeBalances,
  isGeneralJournal,
  netOf,
  parseJournalLines,
  turnover,
  type GeneralLedger,
  type LedgerIssue,
  type StoredJournalDoc,
  type StoredJournalLine
} from './generalLedger';
import { CLOSING_PURPOSE, comparePeriod, DEFAULT_REPORT_CONFIG, fiscalYearStart, unclosedResult, type StatementCodes } from './financialStatements';
import { asCompanyEntity, receiptJournalId } from './posting';
import { isStockJournal } from './stockLedger';
import type { CompanyEntity, DateRange, LedgerEntry } from './types';
import { isConfirmedReceipt } from '../utils/financeReceipt';

export const RETAINED_PURPOSE = 'RETAINED_4211';

const fmt = (n: number) => n.toLocaleString('vi-VN');

/** Chứng từ kết chuyển cùng loại đang chờ duyệt. Còn chứng từ này thì số dư chưa đổi, lập thêm là kết chuyển hai lần. */
export function pendingPeriodEnd(entries: readonly StoredJournalDoc[], entity: CompanyEntity, purpose: string): StoredJournalDoc | undefined {
  return entries.find(
    (entry) => isGeneralJournal(entry) && asCompanyEntity(entry.entity) === entity && entry.purpose === purpose && entry.status !== 'APPROVED' && entry.status !== 'REJECTED'
  );
}

/** Lãi lỗ các năm trước còn nằm trên TK doanh thu, chi phí tại ngày đầu năm tài chính của kỳ. */
export function priorYearUnclosed(ledger: GeneralLedger, period: DateRange, startMonth = 1): number {
  const start = fiscalYearStart(period.to, startMonth);
  const balances = computeBalances(ledger, { from: start, to: start });
  return unclosedResult({
    period: balances.period,
    leaves: new Map([...balances.leaves].map(([code, n]) => [code, { ...n, closing: n.opening }]))
  });
}

/**
 * Duyệt bút toán kết chuyển này thì TK nào bị kết chuyển quá số dư còn lại? Trả mã TK đầu tiên, '' nếu không có.
 * Xảy ra khi bấm lập hai lần, hoặc chứng từ trong kỳ đã đổi sau khi lập bút toán. Xét cả các lần kết chuyển
 * đã duyệt từ ngày này trở đi, để lùi ngày bản trùng vẫn bị phát hiện.
 */
export function closingOverrun(ledger: GeneralLedger, doc: Pick<StoredJournalDoc, 'entryDate' | 'date' | 'lines'>): string {
  const date = entryDateIso(doc);
  if (!date) return '';
  const later = ledger.lines.filter((line) => line.purpose === CLOSING_PURPOSE && line.date > date).map((line) => line.date);
  const days = [...new Set([date, ...later])].map((day) => computeBalances(ledger, { from: day, to: day }));
  const effect = new Map<string, number>();
  for (const line of parseJournalLines(doc.lines)) {
    const amount = Number(line.amount) || 0;
    for (const [code, sign] of [[line.debitAccount || '', 1], [line.creditAccount || '', -1]] as const) {
      effect.set(code, (effect.get(code) || 0) + sign * amount);
    }
  }
  for (const [code, delta] of effect) {
    if (!['5', '6', '7', '8'].includes(code.charAt(0)) || !delta) continue;
    for (const balances of days) {
      const after = (balances.leaves.get(code)?.closing || 0) + delta;
      if (after && Math.sign(after) === Math.sign(delta)) return code;
    }
  }
  return '';
}

/** Cả năm tài chính chứa ngày `day`. */
function fiscalYear(day: string, startMonth: number): DateRange {
  const from = fiscalYearStart(day, startMonth);
  const next = `${Number(from.slice(0, 4)) + 1}${from.slice(4)}`;
  return { from, to: new Date(Date.parse(`${next}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10) };
}

/**
 * Lợi nhuận các năm trước còn nằm ở 4212 (dương = lãi), tính đến cuối kỳ báo cáo.
 * Số dư đầu kỳ nhập giữa năm thì 4212 là lãi lỗ của chính năm đó, không phải năm trước.
 */
export function retainedToMove(ledger: GeneralLedger, period: DateRange, startMonth = 1): number {
  if (ledger.opening && ledger.opening.date > fiscalYearStart(period.to, startMonth)) return 0;
  const range = { from: fiscalYearStart(period.to, startMonth), to: period.to };
  const opening = -netOf(computeBalances(ledger, range), ['4212'], 'opening');
  const moved = turnover(ledger, range, ['4212'], { excludeContra: ['911'] });
  return opening - moved.debit + moved.credit || 0;
}

export function buildRetainedLines(ledger: GeneralLedger, period: DateRange, startMonth = 1): { date: string; amount: number; lines: StoredJournalLine[] } {
  // Xét cả năm: bút toán đã duyệt ở tháng sau cũng tính là đã chuyển.
  const amount = retainedToMove(ledger, fiscalYear(period.to, startMonth), startMonth);
  const note = 'Kết chuyển lợi nhuận chưa phân phối năm trước';
  const lines: StoredJournalLine[] = [];
  if (amount > 0) lines.push({ debitAccount: '4212', creditAccount: '4211', amount, note });
  else if (amount < 0) lines.push({ debitAccount: '4211', creditAccount: '4212', amount: -amount, note });
  return { date: fiscalYearStart(period.to, startMonth), amount, lines };
}

/** Duyệt bút toán 4212 sang 4211 này có chuyển quá số lợi nhuận năm trước còn lại không. */
export function retainedOverrun(ledger: GeneralLedger, doc: Pick<StoredJournalDoc, 'entryDate' | 'date' | 'lines'>, startMonth = 1): boolean {
  const date = entryDateIso(doc);
  if (!date) return false;
  const left = retainedToMove(ledger, fiscalYear(date, startMonth), startMonth);
  const moving = parseJournalLines(doc.lines).reduce(
    (sum, line) => sum + (line.debitAccount?.startsWith('4212') ? line.amount || 0 : 0) - (line.creditAccount?.startsWith('4212') ? line.amount || 0 : 0),
    0
  );
  return Boolean(moving) && (Math.sign(moving) !== Math.sign(left) || Math.abs(moving) > Math.abs(left));
}

/** Ngày đầu tiên trong kỳ mà quỹ tiền mặt hoặc tiền gửi âm trên sổ. Chỉ xét khi đã có số dư đầu kỳ. */
export function firstNegativeCash(ledger: GeneralLedger, period: DateRange): Array<{ code: string; date: string; balance: number }> {
  if (!ledger.opening || ledger.opening.date > period.to) return [];
  const out: Array<{ code: string; date: string; balance: number }> = [];
  const from = ledger.opening.date > period.from ? ledger.opening.date : period.from;
  const start = computeBalances(ledger, { from, to: period.to });
  for (const code of ['111', '112']) {
    let balance = netOf(start, [code], 'opening');
    if (balance < 0) {
      out.push({ code, date: from, balance });
      continue;
    }
    const days = new Map<string, number>();
    for (const line of ledger.lines) {
      if (line.date < from || line.date > period.to) continue;
      const delta = (line.debitAccount.startsWith(code) ? line.amount : 0) - (line.creditAccount.startsWith(code) ? line.amount : 0);
      if (delta) days.set(line.date, (days.get(line.date) || 0) + delta);
    }
    for (const day of [...days.keys()].sort()) {
      balance += days.get(day) || 0;
      if (balance < 0) {
        out.push({ code, date: day, balance });
        break;
      }
    }
  }
  return out;
}

/** Cảnh báo theo kỳ, ghép vào danh sách kiểm tra của báo cáo. */
export function periodIssues(
  ledger: GeneralLedger,
  period: DateRange,
  startMonth = 1,
  codes: Pick<StatementCodes, 'retainedPrior' | 'retainedCurrent'> = DEFAULT_REPORT_CONFIG.codes
): LedgerIssue[] {
  const issues: LedgerIssue[] = [];
  const yearStart = fiscalYearStart(period.to, startMonth);
  const unclosed = priorYearUnclosed(ledger, period, startMonth);
  if (unclosed) {
    issues.push({
      level: 'warning',
      code: 'PRIOR_YEAR_OPEN',
      message: `Năm trước còn ${fmt(unclosed)} đ lãi lỗ chưa kết chuyển, đang tính gộp vào mã ${codes.retainedCurrent} (lợi nhuận kỳ này). Lập bút toán kết chuyển cuối kỳ cho năm trước.`,
      amount: unclosed
    });
  }
  const retained = retainedToMove(ledger, period, startMonth);
  if (retained) {
    issues.push({
      level: 'warning',
      code: 'RETAINED_OPEN',
      message: `Lợi nhuận năm trước ${fmt(retained)} đ còn ở TK 4212 nên đang hiện ở mã ${codes.retainedCurrent} thay vì ${codes.retainedPrior}. Vào Chứng từ tổng hợp, bấm Kết chuyển lợi nhuận năm trước.`,
      amount: retained
    });
  }
  for (const item of firstNegativeCash(ledger, period)) {
    issues.push({
      level: 'warning',
      code: 'CASH_NEGATIVE',
      message: `${item.code === '111' ? 'Quỹ tiền mặt (TK 111)' : 'Tiền gửi (TK 112)'} âm ${fmt(-item.balance)} đ trên sổ từ ngày ${viFromIso(item.date)}. Kiểm tra phiếu thu còn thiếu hoặc sai ngày.`,
      amount: item.balance
    });
  }
  const opened = ledger.opening?.date || '';
  if (opened && opened > yearStart && opened <= period.to) {
    issues.push({
      level: 'warning',
      code: 'OPENING_MID_YEAR',
      message: `Số dư đầu kỳ nhập tại ngày ${viFromIso(opened)}, sau ngày đầu năm: cột Số đầu năm của B01 bằng 0, cột lũy kế chỉ tính từ ngày này.`
    });
  }
  const compare = comparePeriod(period, startMonth);
  if (compare.label === 'Năm trước' && (!opened || opened > compare.range.from)) {
    issues.push({
      level: 'info',
      code: 'NO_PRIOR_YEAR',
      message: opened
        ? `Cột Năm trước chỉ gồm chứng từ từ ngày ${viFromIso(opened)}. Nhập tay số liệu năm trước theo báo cáo đã nộp nếu cần.`
        : 'Cột Năm trước chỉ gồm chứng từ có trên hệ thống. Đối chiếu với báo cáo năm trước đã nộp.'
    });
  }
  return issues;
}

interface ReceiptLike extends Pick<LedgerEntry, 'code' | 'date' | 'amount' | 'entity' | 'status'> {
  accountingStatus?: string;
}

/**
 * Nguồn số liệu chưa đủ: danh sách chạm mức tải một lần, và phiếu thu đã xác nhận tiền nhưng chưa có dòng định khoản
 * (phiếu lập từ đề nghị thanh toán không tự ghi sổ kế toán) nên tiền và công nợ trên báo cáo bị thiếu.
 */
export function sourceIssues(input: {
  entries: readonly LedgerEntry[];
  payments: readonly ReceiptLike[];
  entity: CompanyEntity;
  period: DateRange;
  cap: number;
  /** Phiếu trước ngày này đã nằm trong số dư đầu kỳ. */
  openingDate?: string;
}): LedgerIssue[] {
  const issues: LedgerIssue[] = [];
  const capped = [
    // Chứng từ kho tự sinh không nằm trong danh sách tải về.
    input.entries.filter((entry) => !isStockJournal(entry)).length >= input.cap ? 'sổ chứng từ kế toán' : '',
    input.payments.length >= input.cap ? 'sổ phiếu thu' : ''
  ].filter(Boolean);
  if (capped.length) {
    issues.push({
      level: 'error',
      code: 'LIST_CAP',
      message: `Phần mềm chỉ tải ${fmt(input.cap)} dòng đầu của ${capped.join(' và ')}. Báo cáo này có thể thiếu chứng từ, kể cả số dư đầu kỳ. Không dùng để nộp hoặc ký.`
    });
  }
  const booked = new Set(input.entries.map((entry) => entry.id || ''));
  const missing = input.payments.filter((payment) => {
    if (asCompanyEntity(payment.entity) !== input.entity || !isConfirmedReceipt(payment)) return false;
    if (booked.has(receiptJournalId(payment.code || ''))) return false;
    const date = entryDateIso(payment);
    return !date || (date <= input.period.to && date >= (input.openingDate || ''));
  });
  if (missing.length) {
    const amount = missing.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
    issues.push({
      level: 'error',
      code: 'RECEIPT_NOT_BOOKED',
      message: `${missing.length} phiếu thu đã xác nhận tiền (${fmt(amount)} đ) chưa định khoản nên chưa vào sổ: tiền và công nợ 131 trên báo cáo đang thiếu. Vào tab Phiếu Thu & Phiếu Chi, bấm Định khoản từng phiếu: ${missing
        .slice(0, 5)
        .map((payment) => payment.code)
        .join(', ')}${missing.length > 5 ? '…' : ''}.`,
      count: missing.length,
      amount
    });
  }
  return issues;
}
