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

/** TK tiền gửi có sổ ngân hàng. 1123 (vàng) không theo dõi ở Sổ tiền gửi. */
function isBankCode(code: string): boolean {
  return code.startsWith('112') && !code.startsWith('1123');
}

/** Bên đã gắn với bankAccountId của phiếu: phiếu thu là Nợ, phiếu chi là Có; bút toán đảo thì ngược lại. */
function claimedSide(entry: LedgerEntry, bank: BankSource | undefined): BankSide {
  const usual: BankSide = entry.voucherKind === 'PHIEU_THU' ? 'debit' : 'credit';
  const other: BankSide = usual === 'debit' ? 'credit' : 'debit';
  const fits = (side: BankSide) =>
    bank ? isUnderBankRoot(codeOn(entry, side), bank.currency) : isBankCode(codeOn(entry, side));
  return !fits(usual) && fits(other) ? other : usual;
}

/**
 * Chủ của mã gốc 1121 / 1122: tài khoản duy nhất đang ghi thẳng vào mã gốc. Không có tài khoản nào ghi mã gốc thì chỉ nhận
 * khi pháp nhân có đúng một tài khoản khai ở Sổ tiền gửi cho loại tiền đó. Còn lại không đoán.
 */
function rootOwner(code: string, banks: readonly BankSource[]): BankSource | undefined {
  const sameCurrency = banks.filter((bank) => bankRootFor(bank.currency) === code);
  const onRoot = sameCurrency.filter((bank) => bank.ledgerAccount === code);
  if (onRoot.length) return onRoot.length === 1 ? onRoot[0] : undefined;
  return sameCurrency.length === 1 && sameCurrency[0].origin === 'CATALOGUE' ? sameCurrency[0] : undefined;
}

/** Mỗi bên Nợ / Có thuộc tài khoản ngân hàng nào. Một bên chỉ thuộc nhiều nhất một tài khoản nên không tính hai lần. */
function bankOwners(
  entry: LedgerEntry,
  banks: readonly BankSource[],
  allBanks: boolean
): Record<BankSide, BankSource | undefined> {
  const named = findBankSource(
    entry.entity ? banks.filter((bank) => bank.entity === entry.entity) : banks,
    entry.bankAccountId
  );
  const entity = entry.entity || named?.entity || 'MIG';
  const peers = banks.filter((bank) => bank.entity === entity);
  const claimed = entry.bankAccountId ? claimedSide(entry, named) : null;
  const ownerOf = (side: BankSide): BankSource | undefined => {
    const code = codeOn(entry, side);
    if (!isBankCode(code)) return undefined;
    if (side === claimed) return named && isUnderBankRoot(code, named.currency) ? named : undefined;
    // Phiếu không gắn ngân hàng thì không suy từ mã gốc, chỉ nhận theo mã con.
    return peers.find((bank) => ownsBankCode(bank, code)) || (allBanks && claimed ? rootOwner(code, peers) : undefined);
  };
  return { debit: ownerOf('debit'), credit: ownerOf('credit') };
}

function sameBank(left: BankSource | undefined, right: BankSource | undefined): boolean {
  return Boolean(left && right && left.id === right.id && left.entity === right.entity);
}

/**
 * Chứng từ ghi vào sổ của `source` ở bên nào. null: không thuộc sổ này, hoặc cả hai bên đều là tài khoản này
 * (chuyển từ 1121 sang mã con của chính nó) nên số dư không đổi.
 * `banks` là mọi tài khoản đã khai, cần để nhận bên ghi ở mã gốc của phiếu chuyển tiền nội bộ.
 */
export function bankSideOf(entry: LedgerEntry, source: BankSource, banks?: readonly BankSource[]): BankSide | null {
  const owners = bankOwners(entry, banks || [source], Boolean(banks));
  const debit = sameBank(owners.debit, source);
  const credit = sameBank(owners.credit, source);
  if (debit === credit) return null;
  return debit ? 'debit' : 'credit';
}

/** Các bên ghi tiền gửi nhưng không lên sổ ngân hàng nào: chưa rõ tài khoản, hoặc khác loại tiền của tài khoản. */
export function unassignedBankSides(entry: LedgerEntry, banks: readonly BankSource[]): BankSide[] {
  const owners = bankOwners(entry, banks, true);
  if (sameBank(owners.debit, owners.credit)) return [];
  return (['debit', 'credit'] as const).filter((side) => {
    if (!isBankCode(codeOn(entry, side))) return false;
    const owner = owners[side];
    return !owner || owner.currency !== entry.currency;
  });
}
