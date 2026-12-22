/**
 * Xác định bên tiền gửi (Nợ / Có) của một chứng từ đối với một tài khoản ngân hàng.
 * Dùng chung cho kiểm tra định khoản (posting.ts), sổ tiền gửi (bankLedger.ts) và bản in phiếu (cashVoucher.ts).
 */
import type { BankSource, LedgerCurrency, LedgerEntry, VoucherKind } from './types';

export type BankSide = 'debit' | 'credit';

/** TK 1121 theo dõi VND, 1122 theo dõi ngoại tệ. */
export function bankRootFor(currency: LedgerCurrency): '1121' | '1122' {
  return currency === 'USD' ? '1122' : '1121';
}

/** Đúng mã gốc 1121/1122 hoặc tài khoản con của nó. */
export function isUnderBankRoot(code: string | undefined, currency: LedgerCurrency): boolean {
  return (code || '').trim().startsWith(bankRootFor(currency));
}

export function hasBankId(source: Pick<BankSource, 'id' | 'aliasIds'>, bankAccountId: string | undefined): boolean {
  if (!bankAccountId) return false;
  return source.id === bankAccountId || Boolean(source.aliasIds?.includes(bankAccountId));
}

export function findBankSource<T extends BankSource>(banks: readonly T[], bankAccountId: string | undefined): T | undefined {
  return banks.find((bank) => bank.id === bankAccountId) || banks.find((bank) => hasBankId(bank, bankAccountId));
}

/** Mã con khai riêng cho tài khoản này trong hệ thống tài khoản. */
export function ownsBankCode(source: BankSource, code: string | undefined): boolean {
  return Boolean(code && source.chartCodes?.includes(code.trim()));
}

/** TK bên tiền của phiếu có dùng được với tài khoản ngân hàng đã chọn không. null là được. */
export function bankCodeIssue(
  code: string,
  bank: BankSource,
  banks: readonly BankSource[],
  voucherKind: VoucherKind
): string | null {
  const side = voucherKind === 'PHIEU_THU' ? 'Nợ' : 'Có';
  if (code === bank.ledgerAccount || ownsBankCode(bank, code)) return null;
  const mismatch = `TK ${side} phải là ${bank.ledgerAccount} của tài khoản ngân hàng đã chọn.`;
  if (bank.origin === 'CHART' || !isUnderBankRoot(code, bank.currency)) return mismatch;
  const other = banks.find((item) => item !== bank && item.accountNumber && ownsBankCode(item, code));
  if (other) return `TK ${side} ${code} là của tài khoản ${other.accountNumber}. Chọn đúng tài khoản ngân hàng đó.`;
  return null;
}

function codeOn(entry: LedgerEntry, side: BankSide): string {
  return ((side === 'debit' ? entry.debitAccount : entry.creditAccount) || '').trim();
}

/** Bên đã gắn với bankAccountId của phiếu: phiếu thu là Nợ, phiếu chi là Có; bút toán đảo thì ngược lại. */
function claimedSide(entry: LedgerEntry): BankSide {
  const usual: BankSide = entry.voucherKind === 'PHIEU_THU' ? 'debit' : 'credit';
  if (codeOn(entry, usual).startsWith('112')) return usual;
  return usual === 'debit' ? 'credit' : 'debit';
}

/**
 * Chứng từ ghi vào sổ của `source` ở bên nào. null: không thuộc sổ này.
 * Phiếu không gắn ngân hàng, hoặc bên còn lại của phiếu chuyển tiền nội bộ, được nhận theo mã con,
 * nên mỗi bên của chứng từ chỉ nằm trên đúng một sổ và khớp sổ cái.
 */
export function bankSideOf(entry: LedgerEntry, source: BankSource): BankSide | null {
  if (hasBankId(source, entry.bankAccountId)) {
    const inDebit = isUnderBankRoot(entry.debitAccount, source.currency);
    const inCredit = isUnderBankRoot(entry.creditAccount, source.currency);
    if (inDebit !== inCredit) return inDebit ? 'debit' : 'credit';
    return inDebit ? claimedSide(entry) : null;
  }
  const free: BankSide[] = entry.bankAccountId
    ? [claimedSide(entry) === 'debit' ? 'credit' : 'debit']
    : ['debit', 'credit'];
  const hits = free.filter((side) => ownsBankCode(source, codeOn(entry, side)));
  return hits.length === 1 ? hits[0] : null;
}
