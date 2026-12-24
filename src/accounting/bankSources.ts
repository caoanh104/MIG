/**
 * Ghép hai nơi khai tài khoản ngân hàng thành một danh sách:
 *  - Danh mục ở tab Sổ tiền gửi (BANK_CATALOGUE).
 *  - Tài khoản con của 1121 (VND) và 1122 (USD) trong Hệ thống tài khoản (CHART_CATALOGUE).
 * Cùng số tài khoản và loại tiền là một tài khoản. Không ghi thêm dữ liệu: phiếu chọn dòng từ hệ thống tài khoản
 * lưu bankAccountId dạng `coa-{pháp nhân}-{mã}`.
 */
import { bankRootFor, bankSideOf, hasBankId } from './bankSide';
import { collectBankAccounts, isIsoDate } from './bankCatalogue';
import { effectiveChartFor } from './chartCatalogue';
import { openingDocId, parseOpeningLines } from './generalLedger';
import type { BankSource, ChartAccount, CompanyEntity, LedgerCurrency, LedgerEntry } from './types';

const COMPANIES: readonly CompanyEntity[] = ['MIG', 'MVN', 'MSG'];

export function chartBankId(entity: CompanyEntity, code: string): string {
  return `coa-${entity}-${code}`;
}

/**
 * Số tài khoản ghi trong tên tài khoản con, ví dụ "Ngân hàng Techcombank, Chi nhánh Đông Đô_19038705262622".
 * Ưu tiên dãy số liền; không có thì nhận dãy viết cách nhóm "1903 8705 2626 22".
 */
export function accountNumberInName(name: string): string {
  const longest = (values: string[]) => values.sort((a, b) => b.length - a.length)[0] || '';
  const plain = longest(name.match(/\d{6,30}/g) || []);
  if (plain) return plain;
  const grouped = (name.match(/\d{2,}(?:[ .-]\d{2,})+/g) || []).map((text) => text.replace(/\D/g, ''));
  return longest(grouped.filter((text) => text.length >= 8 && text.length <= 30));
}

/** Tên ngân hàng để hiện: bỏ phần số tài khoản và dấu nối thừa. */
function bankNameOf(account: ChartAccount, number: string): string {
  if (!number) return account.name;
  const digits = number.split('').join('[ .-]?');
  const name = account.name
    .replace(new RegExp(digits), ' ')
    .replace(/(?:^|[\s_,:;–-])(?:số tài khoản|số tk|stk|tk)[\s:.]*$/iu, ' ')
    .replace(/[(\[]\s*[)\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s_,:;–-]+|[\s_,:;–-]+$/g, '');
  return name || account.name;
}

/** Số trong danh mục có thể có chữ cái; so theo số đã tách hoặc theo từng cụm trong tên. */
function nameHasNumber(name: string, number: string): boolean {
  const wanted = number.trim().toUpperCase();
  if (!wanted) return false;
  if (accountNumberInName(name).toUpperCase() === wanted) return true;
  return wanted.length >= 6 && name.toUpperCase().split(/[^0-9A-Z]+/).includes(wanted);
}

interface ChartBank {
  account: ChartAccount;
  currency: LedgerCurrency;
  number: string;
  /** Đang theo dõi và không có tài khoản con đang theo dõi. */
  open: boolean;
}

function chartBanks(chart: readonly ChartAccount[]): ChartBank[] {
  const children = chart.filter((account) => account.code.length > 4 && /^112[12]/.test(account.code));
  return children.map((account) => ({
    account,
    currency: account.code.startsWith(bankRootFor('USD')) ? 'USD' : 'VND',
    number: accountNumberInName(account.name),
    open:
      account.active !== false &&
      !children.some((item) => item !== account && item.active !== false && item.code.startsWith(account.code))
  }));
}

/** Số dư đầu kỳ của mã con lấy từ Số dư đầu kỳ đã duyệt ở báo cáo tài chính. Chỉ VND: chứng từ đó ghi bằng VND. */
function openingOf(
  entries: readonly LedgerEntry[],
  entity: CompanyEntity,
  codes: readonly string[],
  currency: LedgerCurrency
): { openingBalance: number; openingDate: string } {
  const doc = entries.find((entry) => entry.id === openingDocId(entity) && entry.status === 'APPROVED') as
    | (LedgerEntry & { lines?: unknown })
    | undefined;
  const date = doc?.entryDate || '';
  if (!doc || currency !== 'VND' || !isIsoDate(date)) return { openingBalance: 0, openingDate: '' };
  const openingBalance = parseOpeningLines(doc.lines)
    .filter((line) => codes.includes(line.account))
    .reduce((total, line) => total + line.debit - line.credit, 0);
  return { openingBalance, openingDate: date };
}

function sourcesFor(entries: readonly LedgerEntry[], entity: CompanyEntity): BankSource[] {
  let rest = chartBanks(effectiveChartFor(entries, entity));
  const sources: BankSource[] = [];
  for (const record of collectBankAccounts(entries, entity)) {
    const same = rest.filter((item) => item.currency === record.currency && nameHasNumber(item.account.name, record.accountNumber));
    rest = rest.filter((item) => !same.includes(item));
    sources.push({
      ...record,
      origin: 'CATALOGUE',
      ledgerAccount: same.find((item) => item.open)?.account.code || record.ledgerAccount,
      chartCodes: same.map((item) => item.account.code),
      aliasIds: same.map((item) => chartBankId(entity, item.account.code))
    });
  }
  while (rest.length) {
    const first = rest[0];
    const same = first.number
      ? rest.filter((item) => item.currency === first.currency && item.number === first.number)
      : [first];
    rest = rest.filter((item) => !same.includes(item));
    const main = same.find((item) => item.open) || first;
    const codes = same.map((item) => item.account.code);
    sources.push({
      id: chartBankId(entity, main.account.code),
      bank: bankNameOf(main.account, main.number),
      accountNumber: main.number,
      currency: main.currency,
      ledgerAccount: main.account.code,
      ...openingOf(entries, entity, codes, main.currency),
      entity,
      origin: 'CHART',
      selectable: main.open,
      chartCodes: codes,
      aliasIds: codes.filter((code) => code !== main.account.code).map((code) => chartBankId(entity, code))
    });
  }
  return sources;
}

/**
 * Mọi tài khoản ngân hàng đã khai, kể cả mã con đã ngừng theo dõi (selectable = false) để phiếu cũ vẫn đọc được.
 * Ô chọn trên phiếu dùng `selectableBanks`.
 */
export function collectBankSources(entries: readonly LedgerEntry[], selected: CompanyEntity | 'ALL'): BankSource[] {
  return (selected === 'ALL' ? COMPANIES : [selected]).flatMap((entity) => sourcesFor(entries, entity));
}

/** Dòng được chọn cho phiếu; giữ dòng đang gắn trên phiếu dù đã ngừng theo dõi. */
export function selectableBanks(banks: readonly BankSource[], currency: LedgerCurrency, bankAccountId = ''): BankSource[] {
  return banks.filter(
    (bank) => bank.currency === currency && (bank.selectable !== false || hasBankId(bank, bankAccountId))
  );
}

/** Tài khoản có sổ ở tab Sổ tiền gửi: đang dùng, hoặc đã ngừng nhưng còn số dư đầu kỳ hay chứng từ. */
export function bankBookSources(entries: readonly LedgerEntry[], selected: CompanyEntity | 'ALL'): BankSource[] {
  const banks = collectBankSources(entries, selected);
  return banks.filter(
    (bank) =>
      bank.selectable !== false ||
      bank.openingBalance !== 0 ||
      entries.some((entry) => (entry.entity || 'MIG') === bank.entity && bankSideOf(entry, bank, banks) !== null)
  );
}
