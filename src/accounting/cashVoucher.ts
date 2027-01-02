import { voucherAmountInWords } from './amountInWords';
import { entryDateIso } from './bankLedger';
import { findBankSource, isUnderBankRoot } from './bankSide';
import { collectBankSources } from './bankSources';
import { accountNameInChart, effectiveChartFor } from './chartCatalogue';
import { asCompanyEntity, findReceiptJournal, roundMoney } from './posting';
import { FORM_CITATIONS, regimeOfDay, type Regime } from './regime';
import type { BankSource, ChartAccount, LedgerCurrency, LedgerEntry, VoucherKind } from './types';
import { getCompanyProfile } from '../config/company';
import { isConfirmedReceipt, isPendingAccountingReceipt } from '../utils/financeReceipt';
import { viLabel } from '../lib/viLabels';

/** Chế độ kế toán theo ngày trên phiếu. Số hiệu mẫu 01-TT, 02-TT giống nhau, chỉ khác dòng căn cứ. */
export function voucherRegime(date: string | undefined): Regime {
  const raw = String(date ?? '').trim();
  return regimeOfDay(/^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : entryDateIso({ date: raw }));
}

export interface VoucherLine {
  label: string;
  value: string;
}

export interface VoucherSignature {
  title: string;
  name: string;
}

export interface VoucherPostingRow {
  debitAccount: string;
  debitName: string;
  creditAccount: string;
  creditName: string;
  amount: number;
  currency: LedgerCurrency;
  exchangeRate: number;
  /** false khi thiếu TK Nợ hoặc TK Có. */
  ready: boolean;
}

export interface CashVoucher {
  kind: VoucherKind;
  title: 'PHIẾU THU' | 'PHIẾU CHI';
  formCode: '01-TT' | '02-TT';
  /** Dòng căn cứ dưới số hiệu mẫu, theo ngày trên phiếu. */
  citation: string;
  companyName: string;
  companyAddress: string;
  taxId: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  voucherNo: string;
  dateText: string;
  partyRole: 'Người nộp tiền' | 'Người nhận tiền';
  lines: VoucherLine[];
  posting: VoucherPostingRow;
  receivedLine: string;
  signatures: VoucherSignature[];
  postingReady: boolean;
}

export interface VoucherPosting {
  debitAccount?: string;
  creditAccount?: string;
  bankAccountId?: string;
  currency?: string;
  exchangeRate?: number;
  originalAmount?: number;
}

export interface ReceiptVoucherSource {
  code?: string;
  date?: string;
  entity?: string;
  partnerName?: string;
  note?: string;
  amount?: number;
  method?: string;
  contractCode?: string;
  contractId?: string;
  collector?: string;
  bankRef?: string;
  accountingStatus?: string;
  status?: string;
  rejectReason?: string;
}

export interface VoucherParty {
  name?: string;
  unit?: string;
  address?: string;
}

export interface ExpenseVoucherSource extends VoucherPosting {
  code?: string;
  date?: string;
  entity?: string;
  recipient?: string;
  category?: string;
  note?: string;
  amount?: number;
  method?: string;
  contractCode?: string;
  status?: string;
  rejectReason?: string;
  approvedBy?: string;
}

export interface VoucherContractHint {
  id?: string;
  code?: string;
  partnerName?: string;
  partnerRep?: string;
  partnerAddress?: string;
}

function firstText(...values: Array<string | undefined | null>): string {
  for (const value of values) {
    const text = String(value ?? '').trim();
    if (text) return text;
  }
  return '';
}

function validDate(day: number, month: number, year: number): boolean {
  if (month < 1 || month > 12 || day < 1 || year < 1900 || year > 2100) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Ngày trên phiếu: "Ngày 15 tháng 12 năm 2026". Nhận dd/mm/yyyy hoặc yyyy-mm-dd. */
export function formatVoucherDate(raw: string | undefined): string {
  const value = String(raw ?? '').trim();
  const vi = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (vi) {
    const day = Number(vi[1]);
    const month = Number(vi[2]);
    const year = Number(vi[3]);
    if (validDate(day, month, year)) return `Ngày ${day} tháng ${month} năm ${year}`;
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    if (validDate(day, month, year)) return `Ngày ${day} tháng ${month} năm ${year}`;
  }
  if (!value) return 'Ngày ...... tháng ...... năm ......';
  return value;
}

export function formatVoucherAmount(amount: number, currency: LedgerCurrency): string {
  if (!Number.isFinite(amount)) return '0';
  if (currency === 'USD') {
    return roundMoney(amount, 'USD').toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return Math.round(amount).toLocaleString('vi-VN');
}

export function formatExchangeRate(rate: number): string {
  if (!Number.isFinite(rate) || !(rate > 0)) return 'Chưa có tỷ giá';
  return rate.toLocaleString('vi-VN', { maximumFractionDigits: 6 });
}

export function cashVoucherFileName(voucher: Pick<CashVoucher, 'kind' | 'voucherNo'>): string {
  const prefix = voucher.kind === 'PHIEU_THU' ? 'Phieu-thu' : 'Phieu-chi';
  const code = (voucher.voucherNo || 'phieu').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim() || 'phieu';
  return `${prefix}-${code}.xlsx`;
}

export function voucherLine(voucher: CashVoucher, label: string): string {
  return voucher.lines.find((line) => line.label === label)?.value ?? '';
}

function accountParts(code: string | undefined, accounts?: readonly ChartAccount[]): { code: string; name: string } {
  const trimmed = String(code ?? '').trim();
  if (!trimmed) return { code: '', name: '' };
  return { code: trimmed, name: accountNameInChart(trimmed, accounts) };
}

function bankText(
  method: string,
  bankAccountId: string,
  banks: readonly BankSource[],
  currency: LedgerCurrency,
  postedCode: string
): string {
  if (method !== 'Chuyển khoản Ngân hàng') return 'Không áp dụng';
  if (!bankAccountId) return 'Chưa chọn tài khoản ngân hàng';
  const bank = findBankSource(banks, bankAccountId);
  if (!bank) return 'Không thấy trong danh mục ngân hàng';
  const mismatch = bank.currency !== currency ? ' · lệch loại tiền với phiếu' : '';
  // In đúng TK đã ghi trên phiếu: phiếu cũ có thể ghi 1121 trước khi mở tài khoản con.
  const code = isUnderBankRoot(postedCode, bank.currency) ? postedCode : bank.ledgerAccount;
  return `${[bank.bank, bank.accountNumber, bank.currency].filter(Boolean).join(' · ')} · TK ${code}${mismatch}`;
}

/** Trạng thái phiếu thu bằng chữ, dùng trên phiếu in và trên sổ phiếu thu. */
export function receiptStatusText(payment: ReceiptVoucherSource): string {
  const reason = firstText(payment.rejectReason);
  if (payment.accountingStatus === 'REJECTED' || payment.status === 'REJECTED') {
    return reason ? `Đã từ chối — ${reason}` : 'Đã từ chối';
  }
  if (isPendingAccountingReceipt(payment)) return 'Chờ kế toán xác nhận';
  if (isConfirmedReceipt(payment)) return 'Đã xác nhận tiền về';
  return 'Đã ghi nhận';
}

function expenseStatusText(expense: ExpenseVoucherSource): string {
  const label = viLabel(expense.status) || 'Chưa rõ trạng thái';
  const reason = firstText(expense.rejectReason);
  if (expense.status === 'REJECTED' && reason) return `${label} — ${reason}`;
  return label;
}

interface VoucherDraft {
  kind: VoucherKind;
  entity?: string;
  date?: string;
  code?: string;
  partyName: string;
  partyUnit: string;
  partyAddress: string;
  reason: string;
  category: string;
  method: string;
  contractCode: string;
  reference: string;
  statusLabel: string;
  preparerName: string;
  approverName: string;
  amountVnd: number;
  posting?: VoucherPosting;
  banks: readonly BankSource[];
  accounts?: readonly ChartAccount[];
}

function toVoucher(draft: VoucherDraft): CashVoucher {
  const entity = asCompanyEntity(draft.entity);
  const profile = getCompanyProfile(entity);
  const amountVnd = Math.round(Number(draft.amountVnd) || 0);
  const currency: LedgerCurrency = draft.posting?.currency === 'USD' ? 'USD' : 'VND';
  const originalAmount =
    currency === 'USD' ? roundMoney(Number(draft.posting?.originalAmount) || 0, 'USD') : amountVnd;
  const exchangeRate =
    currency === 'USD' ? (Number(draft.posting?.exchangeRate) > 0 ? Number(draft.posting?.exchangeRate) : 0) : 1;
  const amountInWords =
    currency === 'USD' ? voucherAmountInWords(originalAmount, 'USD') : voucherAmountInWords(amountVnd, 'VND');
  const amountVndInWords = voucherAmountInWords(amountVnd, 'VND');
  const debit = accountParts(draft.posting?.debitAccount, draft.accounts);
  const credit = accountParts(draft.posting?.creditAccount, draft.accounts);
  const method = firstText(draft.method) || 'Chưa ghi hình thức';
  const bankAccountId = String(draft.posting?.bankAccountId ?? '').trim();
  const partyRole = draft.kind === 'PHIEU_THU' ? 'Người nộp tiền' : 'Người nhận tiền';
  const reasonLabel = draft.kind === 'PHIEU_THU' ? 'Lý do nộp' : 'Diễn giải';
  const methodLabel = draft.kind === 'PHIEU_THU' ? 'Hình thức thu' : 'Hình thức chi';
  const notes: string[] = [];
  if (currency === 'USD' && !(originalAmount > 0) && amountVnd > 0) notes.push('Chưa lưu số tiền nguyên tệ.');
  if (currency === 'USD' && !(exchangeRate > 0)) notes.push('Chưa có tỷ giá.');

  const lines: VoucherLine[] = [
    { label: partyRole, value: draft.partyName || '......' },
    { label: 'Đơn vị', value: draft.partyUnit || '......' }
  ];
  if (draft.partyAddress) lines.push({ label: 'Địa chỉ', value: draft.partyAddress });
  if (draft.category) lines.push({ label: 'Hạng mục', value: draft.category });
  lines.push(
    { label: reasonLabel, value: draft.reason || '......' },
    { label: 'Số tiền', value: `${formatVoucherAmount(currency === 'USD' ? originalAmount : amountVnd, currency)} ${currency}` },
    { label: 'Số tiền bằng chữ', value: amountInWords },
    { label: 'Loại tiền', value: currency },
    { label: 'Tỷ giá', value: formatExchangeRate(exchangeRate) }
  );
  if (currency === 'USD') {
    lines.push(
      { label: 'Quy đổi VND', value: `${formatVoucherAmount(amountVnd, 'VND')} VND` },
      { label: 'Bằng chữ (VND)', value: amountVndInWords }
    );
  }
  lines.push(
    { label: methodLabel, value: method },
    { label: 'Tài khoản ngân hàng', value: bankText(method, bankAccountId, draft.banks, currency, draft.kind === 'PHIEU_THU' ? debit.code : credit.code) },
    { label: 'Hợp đồng liên quan', value: draft.contractCode || 'Không gắn hợp đồng' }
  );
  if (draft.reference) lines.push({ label: 'Tham chiếu ngân hàng', value: draft.reference });
  if (draft.approverName) lines.push({ label: 'Người duyệt', value: draft.approverName });
  lines.push({ label: 'Trạng thái', value: draft.statusLabel });
  if (notes.length) lines.push({ label: 'Ghi chú', value: notes.join(' ') });

  const posting: VoucherPostingRow = {
    debitAccount: debit.code,
    debitName: debit.name,
    creditAccount: credit.code,
    creditName: credit.name,
    amount: currency === 'USD' ? originalAmount : amountVnd,
    currency,
    exchangeRate,
    ready: Boolean(debit.code && credit.code)
  };

  return {
    kind: draft.kind,
    title: draft.kind === 'PHIEU_THU' ? 'PHIẾU THU' : 'PHIẾU CHI',
    formCode: draft.kind === 'PHIEU_THU' ? '01-TT' : '02-TT',
    citation: FORM_CITATIONS[voucherRegime(draft.date)],
    companyName: profile.upperName,
    companyAddress: profile.address,
    taxId: profile.taxId,
    entity,
    voucherNo: firstText(draft.code) || '......',
    dateText: formatVoucherDate(draft.date),
    partyRole,
    lines,
    posting,
    receivedLine: `Đã nhận đủ số tiền (viết bằng chữ): ${amountInWords}`,
    signatures: [
      { title: 'Giám đốc', name: profile.representativeName },
      { title: 'Kế toán trưởng', name: profile.chiefAccountant },
      { title: 'Người lập phiếu', name: draft.preparerName },
      { title: partyRole, name: draft.partyName },
      { title: 'Thủ quỹ', name: '' }
    ],
    postingReady: posting.ready
  };
}

export function buildReceiptVoucher(
  payment: ReceiptVoucherSource,
  journal: VoucherPosting | undefined,
  banks: readonly BankSource[],
  party?: VoucherParty,
  accounts?: readonly ChartAccount[]
): CashVoucher {
  const contractCode = firstText(payment.contractCode);
  return toVoucher({
    kind: 'PHIEU_THU',
    entity: payment.entity,
    date: payment.date,
    code: payment.code,
    partyName: firstText(party?.name, payment.partnerName),
    partyUnit: firstText(party?.unit, payment.partnerName),
    partyAddress: firstText(party?.address),
    reason: firstText(payment.note, contractCode ? `Thu tiền theo hợp đồng ${contractCode}` : 'Thu tiền'),
    category: '',
    method: firstText(payment.method),
    contractCode,
    reference: firstText(payment.bankRef),
    statusLabel: receiptStatusText(payment),
    preparerName: firstText(payment.collector),
    approverName: '',
    amountVnd: Number(payment.amount) || 0,
    posting: journal,
    banks,
    accounts
  });
}

export function buildExpenseVoucher(
  expense: ExpenseVoucherSource,
  banks: readonly BankSource[],
  accounts?: readonly ChartAccount[]
): CashVoucher {
  const contractCode = firstText(expense.contractCode);
  return toVoucher({
    kind: 'PHIEU_CHI',
    entity: expense.entity,
    date: expense.date,
    code: expense.code,
    partyName: firstText(expense.recipient),
    partyUnit: firstText(expense.recipient),
    partyAddress: '',
    reason: firstText(expense.note, expense.category, 'Chi tiền'),
    category: firstText(expense.category),
    method: firstText(expense.method),
    contractCode,
    reference: '',
    statusLabel: expenseStatusText(expense),
    preparerName: '',
    approverName: firstText(expense.approvedBy),
    amountVnd: Number(expense.amount) || 0,
    posting: expense,
    banks,
    accounts
  });
}

export function cashVoucherForReceipt(
  payment: ReceiptVoucherSource,
  entries: readonly LedgerEntry[],
  contracts: readonly VoucherContractHint[] = []
): CashVoucher {
  const contract =
    contracts.find((item) => payment.contractId && item.id === payment.contractId) ||
    contracts.find((item) => payment.contractCode && item.code === payment.contractCode);
  const entity = asCompanyEntity(payment.entity);
  return buildReceiptVoucher(
    payment,
    findReceiptJournal(entries, payment.code || ''),
    collectBankSources(entries, entity),
    {
      name: contract?.partnerRep,
      unit: firstText(payment.partnerName, contract?.partnerName),
      address: contract?.partnerAddress
    },
    effectiveChartFor(entries, entity, voucherRegime(payment.date))
  );
}

export function cashVoucherForExpense(expense: ExpenseVoucherSource, entries: readonly LedgerEntry[]): CashVoucher {
  const entity = asCompanyEntity(expense.entity);
  return buildExpenseVoucher(expense, collectBankSources(entries, entity), effectiveChartFor(entries, entity, voucherRegime(expense.date)));
}

// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
