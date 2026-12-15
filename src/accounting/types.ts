/** Types for phase-1 sổ tiền gửi. No Firestore collection of its own. */

export type LedgerCurrency = 'VND' | 'USD';
export type CompanyEntity = 'MIG' | 'MVN' | 'MSG';
export type VoucherKind = 'PHIEU_THU' | 'PHIEU_CHI';
export type PayMethod = 'Chuyển khoản Ngân hàng' | 'Tiền mặt' | 'Bù trừ công nợ';
export type BankName = 'MB' | 'TCB';
export type BankLedgerAccount = '1121' | '1122';
export type PeriodMode = 'month' | 'quarter' | 'year' | 'custom';

export interface ChartAccount {
  code: string;
  name: string;
  level: 1 | 2 | 3 | 4;
  parent?: string;
  nameEn?: string;
  /** Tính chất: Dư Nợ, Dư Có, Lưỡng tính, ... */
  nature?: string;
  /** false: ẩn khỏi ô chọn, chứng từ cũ vẫn đọc được tên. */
  active?: boolean;
  /** TT200 là danh mục cố định. COMPANY là mã pháp nhân tự thêm. */
  origin?: 'TT200' | 'COMPANY';
  /** Tên Thông tư 200 khi pháp nhân đổi tên một mã có sẵn. */
  baseName?: string;
}

export interface BankAccountRecord {
  id: string;
  bank: BankName;
  accountNumber: string;
  currency: LedgerCurrency;
  ledgerAccount: BankLedgerAccount;
  openingBalance: number;
  /** YYYY-MM-DD. Số dư đầu kỳ là số dư đầu ngày này, trước phát sinh trong ngày. */
  openingDate: string;
  entity: CompanyEntity;
}

export interface PostingDraft {
  currency: LedgerCurrency;
  exchangeRate: number;
  originalAmount: number;
  debitAccount: string;
  creditAccount: string;
  bankAccountId: string;
  manualAccounts: boolean;
}

export interface ResolvedPosting {
  debitAccount: string;
  creditAccount: string;
  bankAccountId: string;
  currency: LedgerCurrency;
  exchangeRate: number;
  originalAmount: number;
  amountVnd: number;
}

export interface DateRange {
  from: string;
  to: string;
}

/** Loose shape of an `erp_finance_entries` document the ledger can read. */
export interface LedgerEntry {
  id?: string;
  code?: string;
  entryCode?: string;
  date?: string;
  entryDate?: string;
  amount?: number;
  originalAmount?: number;
  currency?: string;
  exchangeRate?: number;
  debitAccount?: string;
  creditAccount?: string;
  bankAccountId?: string;
  note?: string;
  recipient?: string;
  partnerName?: string;
  method?: string;
  entity?: string;
  kind?: string;
  voucherKind?: string;
  status?: string;
  category?: string;
  bankAccounts?: unknown;
  /** Danh mục tài khoản thêm/đổi của một pháp nhân. Chỉ chứng từ CHART_CATALOGUE. */
  chartAccounts?: unknown;
  /** Chỉ phiếu thu: true khi phiếu thanh toán đã tải và đã xác nhận tiền. */
  receiptConfirmed?: boolean;
}

export interface LedgerLine {
  date: string;
  dateLabel: string;
  voucherNo: string;
  description: string;
  contraAccount: string;
  debit: number;
  credit: number;
  balance: number;
}

export interface BankDetailLedger {
  account: BankAccountRecord;
  period: DateRange;
  opening: number;
  lines: LedgerLine[];
  periodDebit: number;
  periodCredit: number;
  closing: number;
}

export interface BankSummaryRow {
  account: BankAccountRecord;
  opening: number;
  debit: number;
  credit: number;
  closing: number;
}

export interface BankCurrencySummary {
  currency: LedgerCurrency;
  rows: BankSummaryRow[];
  opening: number;
  debit: number;
  credit: number;
  closing: number;
}

export interface BankSummary {
  period: DateRange;
  byCurrency: BankCurrencySummary[];
}

// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
