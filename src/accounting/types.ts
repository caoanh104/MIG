/** Types for phase-1 sổ tiền gửi. No Firestore collection of its own. */

export type LedgerCurrency = 'VND' | 'USD';
export type CompanyEntity = 'MIG' | 'MVN' | 'MSG';
export type VoucherKind = 'PHIEU_THU' | 'PHIEU_CHI';
export type PayMethod = 'Chuyển khoản Ngân hàng' | 'Tiền mặt' | 'Bù trừ công nợ';
export type BankName =
  | 'MB'
  | 'TCB'
  | 'VCB'
  | 'BIDV'
  | 'VIETINBANK'
  | 'AGRIBANK'
  | 'ACB'
  | 'VPBANK'
  | 'TPBANK'
  | 'SACOMBANK';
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
  /** TT200: danh mục của chế độ kế toán, gồm cả phần Thông tư 99 (giữ giá trị cũ). COMPANY: mã pháp nhân tự thêm. */
  origin?: 'TT200' | 'COMPANY';
  /** Tên theo chế độ kế toán khi pháp nhân đổi tên một mã có sẵn. */
  baseName?: string;
  /** Mã không thuộc chế độ kế toán của ngày đang xét: Thông tư 99 đã bỏ, hoặc chưa có ở Thông tư 200. */
  outside?: boolean;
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

/**
 * Tài khoản ngân hàng để chọn trên phiếu và dựng sổ tiền gửi, ghép từ danh mục Sổ tiền gửi
 * và tài khoản con 1121x / 1122x trong hệ thống tài khoản. Xem bankSources.ts.
 */
export interface BankSource extends Omit<BankAccountRecord, 'bank' | 'ledgerAccount'> {
  bank: string;
  /** Mã tự điền trên phiếu: 1121, 1122 hoặc mã con. */
  ledgerAccount: string;
  origin?: 'CATALOGUE' | 'CHART';
  /** false: đã ngừng theo dõi hoặc còn tài khoản con, chỉ đọc phiếu cũ. */
  selectable?: boolean;
  /** Mã con trong hệ thống tài khoản của đúng tài khoản này. */
  chartCodes?: readonly string[];
  /** Id khác của cùng tài khoản có thể đã lưu trên phiếu. */
  aliasIds?: readonly string[];
}

export interface PostingDraft {
  currency: LedgerCurrency;
  exchangeRate: number;
  originalAmount: number;
  debitAccount: string;
  creditAccount: string;
  bankAccountId: string;
  manualAccounts: boolean;
  /** Ngày hạch toán (YYYY-MM-DD): ngày tiền về hoặc ngày chi. Trống thì lấy ngày trên phiếu. */
  entryDate?: string;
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
  account: BankSource;
  period: DateRange;
  opening: number;
  lines: LedgerLine[];
  periodDebit: number;
  periodCredit: number;
  closing: number;
}

export interface BankSummaryRow {
  account: BankSource;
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

/** Một bên tiền gửi của chứng từ đã vào sổ cái nhưng chưa xác định được tài khoản ngân hàng. */
export interface UnassignedBankLine {
  date: string;
  dateLabel: string;
  entity: CompanyEntity;
  voucherNo: string;
  side: 'Nợ' | 'Có';
  code: string;
  /** VNĐ như trên sổ cái. */
  amount: number;
}

export interface BankSummary {
  period: DateRange;
  /** Tính đến cuối kỳ, vì chứng từ kỳ trước cũng làm lệch số dư. */
  unassigned: UnassignedBankLine[];
  byCurrency: BankCurrencySummary[];
}

// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
