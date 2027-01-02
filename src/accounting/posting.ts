import { isChartAccount } from './chartOfAccounts';
import { TT99_DROPPED } from './chartTt99';
import { bankCodeIssue, findBankSource } from './bankSide';
import type {
  BankLedgerAccount,
  BankSource,
  CompanyEntity,
  LedgerCurrency,
  LedgerEntry,
  PayMethod,
  PostingDraft,
  ResolvedPosting,
  VoucherKind
} from './types';

const EXPENSE_DEBIT: Readonly<Record<string, string>> = {
  'Mua linh kiện & BOM': '331',
  'Chi phí R&D / Khuôn mẫu': '242',
  'Gia công ngoài (Sunhouse/Hòa An)': '331',
  'Lương & Phúc lợi': '334',
  'Vận hành & Triển khai': '642'
};

export function asCompanyEntity(value: string | undefined | null): CompanyEntity {
  if (value === 'MVN' || value === 'MSG' || value === 'MIG') return value;
  return 'MIG';
}

export function ledgerAccountForCurrency(currency: LedgerCurrency): BankLedgerAccount {
  return currency === 'USD' ? '1122' : '1121';
}

/** TK tiền mặt / tiền gửi bên Nợ (phiếu thu) hoặc bên Có (phiếu chi). */
export function moneyAccount(input: {
  method: PayMethod;
  currency: LedgerCurrency;
  bankLedgerAccount?: string;
}): string {
  if (input.method === 'Bù trừ công nợ') return '331';
  if (input.method === 'Tiền mặt') return input.currency === 'USD' ? '1112' : '1111';
  return input.bankLedgerAccount || ledgerAccountForCurrency(input.currency);
}

export function expenseDebitAccount(category: string | undefined): string {
  if (category && EXPENSE_DEBIT[category]) return EXPENSE_DEBIT[category];
  return '642';
}

/**
 * Định khoản mặc định.
 * Phiếu thu tiền gửi: Nợ 1121 (VND) hoặc 1122 (USD) / Có 131.
 * Phiếu chi tiền gửi: Nợ khoản phải trả hoặc chi phí / Có 1121 hoặc 1122.
 */
export function defaultAccounts(input: {
  voucherKind: VoucherKind;
  method: PayMethod;
  currency: LedgerCurrency;
  category?: string;
  bankLedgerAccount?: string;
}): { debitAccount: string; creditAccount: string } {
  if (input.voucherKind === 'PHIEU_THU') {
    if (input.method === 'Bù trừ công nợ') return { debitAccount: '331', creditAccount: '131' };
    return {
      debitAccount: moneyAccount(input),
      creditAccount: '131'
    };
  }
  if (input.method === 'Bù trừ công nợ') {
    const debitAccount = expenseDebitAccount(input.category);
    return { debitAccount, creditAccount: debitAccount === '331' ? '131' : '331' };
  }
  return {
    debitAccount: expenseDebitAccount(input.category),
    creditAccount: moneyAccount(input)
  };
}

export function draftFromEntry(
  entry: {
    currency?: string;
    exchangeRate?: number;
    originalAmount?: number;
    amount?: number;
    debitAccount?: string;
    creditAccount?: string;
    bankAccountId?: string;
    entryDate?: string;
  } | undefined,
  input: {
    voucherKind: VoucherKind;
    method: PayMethod;
    currency?: LedgerCurrency;
    category?: string;
    bankLedgerAccount?: string;
  }
): PostingDraft {
  const currency: LedgerCurrency = entry?.currency === 'USD' ? 'USD' : input.currency || 'VND';
  const defaults = defaultAccounts({ ...input, currency });
  const hasAccounts = Boolean(entry?.debitAccount && entry?.creditAccount);
  return {
    currency,
    exchangeRate: currency === 'USD' ? Number(entry?.exchangeRate) || 0 : 1,
    originalAmount: currency === 'USD' ? Number(entry?.originalAmount) || 0 : Number(entry?.amount) || 0,
    debitAccount: entry?.debitAccount || defaults.debitAccount,
    creditAccount: entry?.creditAccount || defaults.creditAccount,
    bankAccountId: entry?.bankAccountId || '',
    manualAccounts: hasAccounts,
    entryDate: entry?.entryDate || ''
  };
}

export function createPostingDraft(input: {
  voucherKind: VoucherKind;
  method: PayMethod;
  currency?: LedgerCurrency;
  category?: string;
  bankLedgerAccount?: string;
}): PostingDraft {
  const currency = input.currency || 'VND';
  return {
    currency,
    exchangeRate: currency === 'VND' ? 1 : 0,
    originalAmount: 0,
    bankAccountId: '',
    manualAccounts: false,
    ...defaultAccounts({ ...input, currency })
  };
}

export function roundMoney(value: number, currency: LedgerCurrency): number {
  if (!Number.isFinite(value)) return 0;
  if (currency === 'USD') return Math.round(value * 100) / 100;
  return Math.round(value);
}

export function vndEquivalent(originalAmount: number, exchangeRate: number): number {
  if (!Number.isFinite(originalAmount) || !Number.isFinite(exchangeRate)) return 0;
  return Math.round(originalAmount * exchangeRate);
}

/** Số nguyên tệ đã ghi trên phiếu. Sửa định khoản không được đổi số này khi số VNĐ đã khóa. */
export function moneySnapshot(
  entry: { currency?: string; originalAmount?: number; exchangeRate?: number } | undefined,
  vndAmount: number
): { currency: LedgerCurrency; originalAmount: number; exchangeRate: number } {
  if (entry?.currency === 'USD') {
    return {
      currency: 'USD',
      originalAmount: roundMoney(Number(entry.originalAmount) || 0, 'USD'),
      exchangeRate: Number(entry.exchangeRate) > 0 ? Number(entry.exchangeRate) : 0
    };
  }
  const amount = Math.round(Number(vndAmount) || 0);
  return { currency: 'VND', originalAmount: amount, exchangeRate: 1 };
}

export function resolvePosting(input: {
  draft: PostingDraft;
  method: PayMethod;
  /** Số tiền VNĐ đang có trên phiếu. Khi khóa số, kết quả giữ nguyên số này. */
  vndAmount: number;
  amountLocked: boolean;
  /** Khi khóa số tiền, giữ loại tiền và số nguyên tệ đã lưu, không lấy từ form. */
  lockedMoney?: { currency: LedgerCurrency; originalAmount: number; exchangeRate: number };
  banks: readonly BankSource[];
  voucherKind: VoucherKind;
  /** Hệ thống tài khoản hiệu lực của pháp nhân theo ngày hạch toán. Bỏ trống thì chỉ nhận danh mục chế độ kế toán. */
  accounts?: readonly { code: string; active?: boolean; outside?: boolean }[];
}): { ok: true; posting: ResolvedPosting } | { ok: false; error: string } {
  const frozen = input.amountLocked && input.lockedMoney ? input.lockedMoney : null;
  const currency = frozen ? frozen.currency : input.draft.currency === 'USD' ? 'USD' : 'VND';
  const debitAccount = input.draft.debitAccount.trim();
  const creditAccount = input.draft.creditAccount.trim();
  const debitState = postingAccountState(debitAccount, input.accounts);
  const creditState = postingAccountState(creditAccount, input.accounts);
  if (debitState === 'inactive' || creditState === 'inactive') {
    const code = debitState === 'inactive' ? debitAccount : creditAccount;
    const outside = input.accounts?.find((account) => account.code === code)?.outside;
    return { ok: false, error: outside ? outsideAccountMessage(code) : `Tài khoản ${code} đã ngừng theo dõi.` };
  }
  if (debitState !== 'ok' || creditState !== 'ok') {
    return {
      ok: false,
      error: input.accounts
        ? 'Chọn TK Nợ và TK Có trong hệ thống tài khoản của pháp nhân.'
        : 'Chọn TK Nợ và TK Có trong hệ thống tài khoản.'
    };
  }
  if (debitAccount === creditAccount) {
    return { ok: false, error: 'TK Nợ và TK Có phải khác nhau.' };
  }

  let exchangeRate = 1;
  let originalAmount = 0;
  let amountVnd = input.vndAmount;
  if (currency === 'VND') {
    if (!(amountVnd > 0) || !Number.isFinite(amountVnd)) {
      return { ok: false, error: 'Số tiền phải lớn hơn 0.' };
    }
    amountVnd = Math.round(amountVnd);
    originalAmount = amountVnd;
  } else {
    exchangeRate = frozen ? frozen.exchangeRate : input.draft.exchangeRate;
    originalAmount = frozen ? frozen.originalAmount : input.draft.originalAmount;
    if (!Number.isFinite(exchangeRate) || !(exchangeRate > 0)) {
      return { ok: false, error: 'Nhập tỷ giá USD (số VND cho 1 USD).' };
    }
    if (!Number.isFinite(originalAmount) || !(originalAmount > 0)) {
      return { ok: false, error: 'Nhập số tiền USD lớn hơn 0.' };
    }
    originalAmount = roundMoney(originalAmount, 'USD');
    if (!input.amountLocked) amountVnd = vndEquivalent(originalAmount, exchangeRate);
    else if (!frozen && vndEquivalent(originalAmount, exchangeRate) !== Math.round(input.vndAmount)) {
      return { ok: false, error: 'Số USD nhân tỷ giá phải đúng số tiền VNĐ trên phiếu.' };
    }
    if (!(amountVnd >= 0) || !Number.isFinite(amountVnd)) {
      return { ok: false, error: 'Số tiền quy đổi không hợp lệ.' };
    }
    amountVnd = Math.round(amountVnd);
  }

  let bankAccountId = input.method === 'Chuyển khoản Ngân hàng' ? input.draft.bankAccountId.trim() : '';
  if (input.method === 'Chuyển khoản Ngân hàng') {
    const bank = findBankSource(input.banks, bankAccountId);
    if (!bank) return { ok: false, error: 'Chọn tài khoản ngân hàng.' };
    if (bank.currency !== currency) {
      return { ok: false, error: 'Loại tiền của phiếu không khớp tài khoản ngân hàng.' };
    }
    const bankSide = input.voucherKind === 'PHIEU_THU' ? debitAccount : creditAccount;
    const issue = bankCodeIssue(bankSide, bank, input.banks, input.voucherKind);
    if (issue) return { ok: false, error: issue };
    bankAccountId = bank.id;
  }

  return {
    ok: true,
    posting: {
      debitAccount,
      creditAccount,
      bankAccountId,
      currency,
      exchangeRate,
      originalAmount,
      amountVnd
    }
  };
}

export function receiptJournalId(code: string): string {
  const safe = String(code || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 60);
  return `ptj-${safe || 'pt'}`;
}

export function findReceiptJournal<T extends LedgerEntry>(entries: readonly T[], code: string): T | undefined {
  const id = receiptJournalId(code);
  return entries.find((entry) => entry.voucherKind === 'PHIEU_THU' && entry.id === id);
}

/** Phiếu đã vào sổ chỉ Kế toán trưởng / Ban Giám đốc sửa định khoản. Rules không khóa các trường này. */
export function canRevisePostedLines(posted: boolean, cashier: boolean): boolean {
  return !posted || cashier;
}

const STORED_CATALOGUE_KINDS = new Set(['BANK_CATALOGUE', 'CHART_CATALOGUE', 'FIXED_ASSET']);

/** Danh mục ngân hàng, hệ thống tài khoản và thẻ kế toán của tài sản (depreciation.ts) không phải chứng từ phát sinh. */
export function isStoredCatalogue(entry: { id?: string; kind?: string; voucherKind?: string }): boolean {
  if ((entry.kind && STORED_CATALOGUE_KINDS.has(entry.kind)) || (entry.voucherKind && STORED_CATALOGUE_KINDS.has(entry.voucherKind))) {
    return true;
  }
  const id = entry.id || '';
  return id.startsWith('bank-catalogue-') || id.startsWith('chart-catalogue-') || id.startsWith('fa-');
}

/** Câu báo khi chọn mã không thuộc chế độ kế toán của ngày chứng từ (Thông tư 99 áp dụng từ 01/01/2026). */
export function outsideAccountMessage(code: string): string {
  if (code === '3433') return 'Tài khoản 3433 không có trong chế độ kế toán. Phụ trội trái phiếu ghi vào 34313.';
  if (!TT99_DROPPED.has(code)) return `Tài khoản ${code} chỉ có từ Thông tư 99, áp dụng cho chứng từ từ 01/01/2026.`;
  return `Tài khoản ${code} đã bỏ theo Thông tư 99, không dùng cho chứng từ từ 01/01/2026. Nếu cần ghi để chuyển số dư cũ, Kế toán trưởng bấm Dùng lại ở Hệ thống tài khoản.`;
}

function postingAccountState(
  code: string,
  accounts: readonly { code: string; active?: boolean }[] | undefined
): 'ok' | 'inactive' | 'missing' {
  if (!accounts) return isChartAccount(code) ? 'ok' : 'missing';
  const found = accounts.find((account) => account.code === code);
  if (!found) return 'missing';
  return found.active === false ? 'inactive' : 'ok';
}

/** Chứng từ kế toán tổng hợp và số dư đầu kỳ (sổ cái), không phải phiếu chi. Xem generalLedger.ts. */
export function isLedgerOnlyEntry(entry: { id?: string; kind?: string }): boolean {
  if (entry.kind === 'GENERAL_JOURNAL' || entry.kind === 'OPENING_BALANCE') return true;
  if (isInvoiceDocument(entry)) return true;
  const id = entry.id || '';
  return id.startsWith('gj-') || id.startsWith('opening-balance-');
}

/** Hóa đơn đầu vào chỉ để theo dõi, không có bút toán (xem inputInvoice.ts). */
export const INPUT_INVOICE_KIND = 'INPUT_INVOICE';

/** Hóa đơn GTGT điện tử, cấu hình ký hiệu và hóa đơn đầu vào không có bút toán: không phải chứng từ ghi sổ. */
export function isInvoiceDocument(entry: { id?: string; kind?: string }): boolean {
  if (entry.kind === 'E_INVOICE' || entry.kind === 'E_INVOICE_CONFIG' || entry.kind === INPUT_INVOICE_KIND) return true;
  const id = entry.id || '';
  return id.startsWith('einv-') || id.startsWith('einvoice-config-');
}

export function isOperatingExpense(entry: { id?: string; kind?: string; voucherKind?: string }): boolean {
  if (isStoredCatalogue(entry)) return false;
  if (isLedgerOnlyEntry(entry)) return false;
  if (entry.voucherKind === 'PHIEU_THU') return false;
  const id = entry.id || '';
  if (id.startsWith('ptj-')) return false;
  return true;
}

export function postingFields(posting: ResolvedPosting, entryDate: string): {
  debitAccount: string;
  creditAccount: string;
  bankAccountId: string;
  currency: LedgerCurrency;
  exchangeRate: number;
  originalAmount: number;
  entryDate: string;
} {
  return {
    debitAccount: posting.debitAccount,
    creditAccount: posting.creditAccount,
    bankAccountId: posting.bankAccountId,
    currency: posting.currency,
    exchangeRate: posting.exchangeRate,
    originalAmount: posting.originalAmount,
    entryDate
  };
}

// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
