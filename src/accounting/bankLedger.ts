import { chartLabel } from './chartOfAccounts';
import { effectiveChartFor } from './chartCatalogue';
import { isIsoDate, viFromIso } from './bankCatalogue';
import { isConfirmedReceipt } from '../utils/financeReceipt';
import { parseViDate } from '../utils/viDate';
import { bankSideOf, unassignedBankSides } from './bankSide';
import type {
  BankCurrencySummary,
  BankDetailLedger,
  BankSource,
  BankSummary,
  BankSummaryRow,
  CompanyEntity,
  DateRange,
  LedgerCurrency,
  LedgerEntry,
  LedgerLine,
  PeriodMode,
  UnassignedBankLine
} from './types';
import { asCompanyEntity, isStoredCatalogue, receiptJournalId, roundMoney } from './posting';
import { regimeOfDay } from './regime';

export function isoDate(year: number, month: number, day: number): string {
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function periodBounds(input: {
  mode: PeriodMode;
  year: number;
  month: number;
  quarter: number;
  customFrom: string;
  customTo: string;
}): DateRange | null {
  const year = input.year;
  if (!Number.isInteger(year) || year < 1990 || year > 2200) return null;
  if (input.mode === 'year') return { from: isoDate(year, 1, 1), to: isoDate(year, 12, 31) };
  if (input.mode === 'month') {
    if (!Number.isInteger(input.month) || input.month < 1 || input.month > 12) return null;
    return { from: isoDate(year, input.month, 1), to: isoDate(year, input.month, lastDayOfMonth(year, input.month)) };
  }
  if (input.mode === 'quarter') {
    if (!Number.isInteger(input.quarter) || input.quarter < 1 || input.quarter > 4) return null;
    const startMonth = (input.quarter - 1) * 3 + 1;
    const endMonth = startMonth + 2;
    return { from: isoDate(year, startMonth, 1), to: isoDate(year, endMonth, lastDayOfMonth(year, endMonth)) };
  }
  let from = input.customFrom.trim();
  let to = input.customTo.trim();
  if (!isIsoDate(from) || !isIsoDate(to)) return null;
  if (from > to) {
    const swap = from;
    from = to;
    to = swap;
  }
  return { from, to };
}

export function periodLabel(mode: PeriodMode, range: DateRange, month: number, quarter: number): string {
  const year = range.from.slice(0, 4);
  if (mode === 'month') return `Tháng ${month}/${year}`;
  if (mode === 'quarter') return `Quý ${quarter}/${year}`;
  if (mode === 'year') return `Năm ${year}`;
  return `${viFromIso(range.from)} – ${viFromIso(range.to)}`;
}

export function entryDateIso(entry: Pick<LedgerEntry, 'entryDate' | 'date'>): string | null {
  if (entry.entryDate && isIsoDate(entry.entryDate)) return entry.entryDate;
  if (!entry.date) return null;
  const parsed = parseViDate(entry.date);
  if (!parsed) return null;
  return isoDate(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
}

function descriptionOf(entry: LedgerEntry): string {
  const note = (entry.note || '').trim();
  if (note) return note;
  const recipient = (entry.recipient || '').trim();
  if (recipient) return recipient;
  return (entry.partnerName || '').trim();
}

function movementAmount(entry: LedgerEntry, currency: LedgerCurrency): number {
  if (currency === 'USD') {
    const original = typeof entry.originalAmount === 'number' ? entry.originalAmount : Number.NaN;
    return roundMoney(original, 'USD');
  }
  const original = typeof entry.originalAmount === 'number' ? entry.originalAmount : entry.amount;
  const amount = typeof original === 'number' ? original : Number.NaN;
  return roundMoney(amount, 'VND');
}

interface Movement {
  date: string;
  voucherNo: string;
  description: string;
  contraAccount: string;
  debit: number;
  credit: number;
  /** Số dư danh mục đưa vào giữa kỳ, không cộng vào phát sinh chứng từ. */
  bringForward?: boolean;
}

/**
 * Thứ tự dòng trên sổ: theo ngày; cùng ngày thì số dư đầu kỳ, rồi tiền vào, rồi tiền ra, cuối cùng theo số chứng từ.
 * Phiếu không ghi giờ, nên xếp tiền ra trước (PC đứng trước PT theo chữ cái) làm số dư âm giả trong ngày.
 */
function byLedgerOrder(a: Movement, b: Movement): number {
  return (
    a.date.localeCompare(b.date) ||
    Number(Boolean(b.bringForward)) - Number(Boolean(a.bringForward)) ||
    Number(b.debit > 0) - Number(a.debit > 0) ||
    a.voucherNo.localeCompare(b.voucherNo, 'vi')
  );
}

/** Phiếu chờ hoặc bị từ chối chưa vào sổ tiền gửi. Phiếu cũ không có trạng thái vẫn được tính. */
export function isPostedToBank(entry: { status?: string }): boolean {
  return entry.status !== 'PENDING' && entry.status !== 'REJECTED';
}

/** Phiếu thu hoàn tạm ứng thừa do Kế toán trưởng / Ban TGĐ ghi khi quyết toán (Nợ 1111 / Có 141). */
export function isAdvanceRefundEntry(entry: { id?: string; kind?: string; voucherKind?: string }): boolean {
  return entry.voucherKind === 'PHIEU_THU' && entry.kind === 'ADVANCE_REFUND' && (entry.id || '').startsWith('exp-advht-');
}

/**
 * Phiếu thu trên sổ lấy trạng thái từ phiếu thanh toán, không chỉ từ dòng định khoản.
 * Dòng có thể còn PENDING khi tiền đã được xác nhận, hoặc khi người xác nhận chỉ có claim
 * và rules không cho đổi status của erp_finance_entries.
 */
export function annotateReceiptJournals<T extends LedgerEntry>(
  entries: readonly T[],
  payments: readonly { code?: string; accountingStatus?: string; status?: string }[]
): T[] {
  const byCode = new Map<string, { accountingStatus?: string; status?: string }>();
  for (const payment of payments) {
    if (payment.code) byCode.set(payment.code, payment);
  }
  return entries.map((entry) => {
    if (entry.voucherKind !== 'PHIEU_THU') return entry;
    // Phiếu thu hoàn tạm ứng (advances.ts) nằm ngay trong erp_finance_entries, không có phiếu erp_payments đi kèm:
    // vào sổ theo trạng thái duyệt của chính nó. Rules chỉ cho người được xác nhận tiền ghi APPROVED / PAID.
    if (isAdvanceRefundEntry(entry)) {
      return { ...entry, receiptConfirmed: entry.status === 'APPROVED' || entry.status === 'PAID' };
    }
    const code = entry.code || entry.entryCode || '';
    // Chỉ dòng ptj-{mã phiếu} được vào sổ. Dòng trùng mã do setDoc thêm không được kế thừa trạng thái đã thu.
    if (!code || entry.id !== receiptJournalId(code)) {
      return { ...entry, status: 'PENDING', receiptConfirmed: false };
    }
    const payment = byCode.get(entry.code || '') || byCode.get(entry.entryCode || '');
    if (!payment) return { ...entry, receiptConfirmed: false };
    if (payment.accountingStatus === 'REJECTED' || (!payment.accountingStatus && payment.status === 'REJECTED')) {
      return { ...entry, status: 'REJECTED', receiptConfirmed: false };
    }
    if (isConfirmedReceipt(payment)) return { ...entry, status: 'APPROVED', receiptConfirmed: true };
    return { ...entry, status: 'PENDING', receiptConfirmed: false };
  });
}

export function movementForAccount(
  entry: LedgerEntry,
  account: BankSource,
  chart?: readonly { code: string; name: string }[],
  banks?: readonly BankSource[]
): Movement | null {
  if (entry.voucherKind === 'PHIEU_THU' && entry.receiptConfirmed !== true) return null;
  if (!isPostedToBank(entry)) return null;
  if (isStoredCatalogue(entry)) return null;
  const side = bankSideOf(entry, account, banks);
  if (!side) return null;
  if (entry.entity ? entry.entity !== account.entity : !entry.bankAccountId && account.entity !== 'MIG') return null;
  const currency = entry.currency === 'USD' ? 'USD' : entry.currency === 'VND' ? 'VND' : '';
  if (currency !== account.currency) return null;
  const date = entryDateIso(entry);
  if (!date || date < account.openingDate) return null;
  const amount = movementAmount(entry, account.currency);
  if (!(amount > 0)) return null;
  const debitHit = side === 'debit';
  return {
    date,
    voucherNo: (entry.code || entry.entryCode || '').trim(),
    description: descriptionOf(entry),
    contraAccount: chartLabel(debitHit ? entry.creditAccount : entry.debitAccount, chart),
    debit: debitHit ? amount : 0,
    credit: debitHit ? 0 : amount
  };
}

export function buildBankDetail(
  account: BankSource,
  entries: readonly LedgerEntry[],
  period: DateRange,
  /** Mọi tài khoản đã khai, để nhận bên nhận của phiếu chuyển tiền nội bộ ghi ở 1121 / 1122. */
  banks?: readonly BankSource[]
): BankDetailLedger {
  const currency = account.currency;
  if (period.to < account.openingDate) {
    return { account, period, opening: 0, lines: [], periodDebit: 0, periodCredit: 0, closing: 0 };
  }
  const chart = effectiveChartFor(entries, account.entity, regimeOfDay(period.to));
  const movements = entries
    .map((entry) => movementForAccount(entry, account, chart, banks))
    .filter((item): item is Movement => item !== null)
    .sort(byLedgerOrder);

  const openedDuringPeriod = period.from < account.openingDate;
  let priorNet = 0;
  const inPeriod: Movement[] = [];
  for (const movement of movements) {
    if (movement.date < period.from) {
      priorNet = roundMoney(priorNet + movement.debit - movement.credit, currency);
      continue;
    }
    if (movement.date > period.to) continue;
    inPeriod.push(movement);
  }
  if (openedDuringPeriod && account.openingBalance !== 0) {
    const openingAmount = roundMoney(account.openingBalance, currency);
    inPeriod.unshift({
      date: account.openingDate,
      voucherNo: '',
      description: 'Số dư đầu kỳ tài khoản',
      contraAccount: '',
      debit: openingAmount > 0 ? openingAmount : 0,
      credit: openingAmount < 0 ? roundMoney(Math.abs(openingAmount), currency) : 0,
      bringForward: true
    });
    inPeriod.sort(byLedgerOrder);
  }
  const opening = openedDuringPeriod ? 0 : roundMoney(account.openingBalance + priorNet, currency);
  let balance = opening;
  let periodDebit = 0;
  let periodCredit = 0;
  const lines: LedgerLine[] = inPeriod.map((movement) => {
    if (!movement.bringForward) {
      periodDebit = roundMoney(periodDebit + movement.debit, currency);
      periodCredit = roundMoney(periodCredit + movement.credit, currency);
    }
    balance = roundMoney(balance + movement.debit - movement.credit, currency);
    return {
      date: movement.date,
      dateLabel: viFromIso(movement.date),
      voucherNo: movement.voucherNo,
      description: movement.description,
      contraAccount: movement.contraAccount,
      debit: movement.debit,
      credit: movement.credit,
      balance
    };
  });
  return {
    account,
    period,
    opening,
    lines,
    periodDebit,
    periodCredit,
    closing: balance
  };
}

/** Chỗ đầu tiên trong kỳ số dư tiền gửi bị âm. null: không âm lúc nào. */
export function firstNegativeBalance(detail: BankDetailLedger): { dateLabel: string; voucherNo: string; balance: number } | null {
  if (detail.opening < 0) return { dateLabel: viFromIso(detail.period.from), voucherNo: '', balance: detail.opening };
  const line = detail.lines.find((item) => item.balance < 0);
  return line ? { dateLabel: line.dateLabel, voucherNo: line.voucherNo, balance: line.balance } : null;
}

/** Chứng từ đã vào sổ cái, có TK 1121 / 1122, mà không lên sổ của tài khoản ngân hàng nào. */
export function unassignedBankLines(
  accounts: readonly BankSource[],
  entries: readonly LedgerEntry[],
  period: DateRange,
  entity: CompanyEntity | 'ALL'
): UnassignedBankLine[] {
  const lines: UnassignedBankLine[] = [];
  for (const entry of entries) {
    if (entry.voucherKind === 'PHIEU_THU' && entry.receiptConfirmed !== true) continue;
    if (!isPostedToBank(entry) || isStoredCatalogue(entry)) continue;
    const company = asCompanyEntity(entry.entity);
    if (entity !== 'ALL' && company !== entity) continue;
    const date = entryDateIso(entry);
    const amount = Math.round(Number(entry.amount) || 0);
    if (!date || date > period.to || !(amount > 0)) continue;
    for (const side of unassignedBankSides(entry, accounts)) {
      lines.push({
        date,
        dateLabel: viFromIso(date),
        entity: company,
        voucherNo: (entry.code || entry.entryCode || '').trim(),
        side: side === 'debit' ? 'Nợ' : 'Có',
        code: ((side === 'debit' ? entry.debitAccount : entry.creditAccount) || '').trim(),
        amount
      });
    }
  }
  return lines.sort((a, b) => a.date.localeCompare(b.date) || a.voucherNo.localeCompare(b.voucherNo, 'vi'));
}

export function buildBankSummary(
  accounts: readonly BankSource[],
  entries: readonly LedgerEntry[],
  period: DateRange,
  entity: CompanyEntity | 'ALL',
  /** Mọi tài khoản đã khai, kể cả đã ngừng và không hiện ở bảng, để xác định đúng chủ của 1121 / 1122. */
  banks: readonly BankSource[] = accounts
): BankSummary {
  const scoped = accounts.filter((account) => entity === 'ALL' || account.entity === entity);
  const rows = scoped.map((account) => {
    const detail = buildBankDetail(account, entries, period, banks);
    const row: BankSummaryRow = {
      account,
      opening: detail.opening,
      debit: detail.periodDebit,
      credit: detail.periodCredit,
      closing: detail.closing
    };
    return row;
  });
  const byCurrency: BankCurrencySummary[] = (['VND', 'USD'] as const)
    .map((currency) => {
      const group = rows.filter((row) => row.account.currency === currency);
      const sum = (pick: (row: BankSummaryRow) => number) =>
        roundMoney(group.reduce((total, row) => total + pick(row), 0), currency);
      return {
        currency,
        rows: group,
        opening: sum((row) => row.opening),
        debit: sum((row) => row.debit),
        credit: sum((row) => row.credit),
        closing: sum((row) => row.closing)
      };
    })
    .filter((group) => group.rows.length > 0);
  return { period, unassigned: unassignedBankLines(banks, entries, period, entity), byCurrency };
}

export function formatMoney(value: number, currency: LedgerCurrency): string {
  const rounded = roundMoney(value, currency);
  if (currency === 'USD') {
    return `${rounded.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;
  }
  return `${rounded.toLocaleString('vi-VN')} đ`;
}

export function formatBalance(value: number, currency: LedgerCurrency): string {
  if (value > 0) return `${formatMoney(value, currency)} Nợ`;
  if (value < 0) return `${formatMoney(Math.abs(value), currency)} Có`;
  return formatMoney(0, currency);
}

export function balanceSide(value: number): 'Nợ' | 'Có' | '' {
  if (value > 0) return 'Nợ';
  if (value < 0) return 'Có';
  return '';
}

// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
