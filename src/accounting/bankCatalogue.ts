import type { BankAccountRecord, BankName, CompanyEntity, LedgerCurrency, LedgerEntry } from './types';
import { ledgerAccountForCurrency } from './posting';

/** Một chứng từ cấu hình trong `erp_finance_entries`, không phải collection mới. */
export const BANK_CATALOGUE_KIND = 'BANK_CATALOGUE';

export const BANK_OPTIONS: readonly { id: BankName; label: string }[] = [
  { id: 'MB', label: 'MB Bank' },
  { id: 'TCB', label: 'Techcombank (TCB)' }
];

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function catalogueDocId(entity: CompanyEntity): string {
  return `bank-catalogue-${entity}`;
}

export function isIsoDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function viFromIso(iso: string): string {
  if (!isIsoDate(iso)) return iso;
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

export function vietnamToday(now = new Date()): { iso: string; vi: string } {
  const iso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
  return { iso, vi: viFromIso(iso) };
}

function asBank(value: unknown): BankName | null {
  return value === 'MB' || value === 'TCB' ? value : null;
}

function asCurrency(value: unknown): LedgerCurrency | null {
  return value === 'USD' || value === 'VND' ? value : null;
}

function asEntity(value: unknown): CompanyEntity | null {
  return value === 'MIG' || value === 'MVN' || value === 'MSG' ? value : null;
}

export function parseBankAccount(raw: unknown, fallbackEntity: CompanyEntity): BankAccountRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const bank = asBank(row.bank);
  const currency = asCurrency(row.currency);
  const entity = asEntity(row.entity) || fallbackEntity;
  const id = typeof row.id === 'string' ? row.id.trim() : '';
  const accountNumber = typeof row.accountNumber === 'string' ? row.accountNumber.trim() : '';
  const openingDate = typeof row.openingDate === 'string' ? row.openingDate.trim() : '';
  const openingBalance = typeof row.openingBalance === 'number' ? row.openingBalance : Number(row.openingBalance);
  const ledger = row.ledgerAccount === '1121' || row.ledgerAccount === '1122' ? row.ledgerAccount : null;
  if (!bank || !currency || !id || !accountNumber || !isIsoDate(openingDate)) return null;
  if (!Number.isFinite(openingBalance)) return null;
  if (entity !== fallbackEntity) return null;
  const expected = ledgerAccountForCurrency(currency);
  if (ledger !== expected) return null;
  if (!/^[0-9A-Za-z]{4,30}$/.test(accountNumber)) return null;
  return {
    id,
    bank,
    accountNumber,
    currency,
    ledgerAccount: expected,
    openingBalance,
    openingDate,
    entity
  };
}

export function parseBankAccounts(raw: unknown, entity: CompanyEntity): BankAccountRecord[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const accounts: BankAccountRecord[] = [];
  for (const item of raw) {
    const account = parseBankAccount(item, entity);
    if (!account || seen.has(account.id)) continue;
    seen.add(account.id);
    accounts.push(account);
  }
  return accounts;
}

export function isCatalogueEntry(entry: { id?: string; kind?: string; voucherKind?: string }): boolean {
  return entry.kind === BANK_CATALOGUE_KIND || entry.voucherKind === BANK_CATALOGUE_KIND || (entry.id || '').startsWith('bank-catalogue-');
}

export function collectBankAccounts(entries: readonly LedgerEntry[], selected: CompanyEntity | 'ALL'): BankAccountRecord[] {
  const accounts: BankAccountRecord[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!isCatalogueEntry(entry)) continue;
    const entity = asEntity(entry.entity);
    if (!entity) continue;
    if (selected !== 'ALL' && entity !== selected) continue;
    for (const account of parseBankAccounts(entry.bankAccounts, entity)) {
      if (seen.has(account.id)) continue;
      seen.add(account.id);
      accounts.push(account);
    }
  }
  return accounts.sort((a, b) =>
    `${a.entity}${a.currency}${a.bank}${a.accountNumber}`.localeCompare(`${b.entity}${b.currency}${b.bank}${b.accountNumber}`)
  );
}

export function validateBankAccounts(accounts: readonly BankAccountRecord[]): string | null {
  if (accounts.length > 30) return 'Mỗi pháp nhân chỉ lưu tối đa 30 tài khoản ngân hàng.';
  const numbers = new Set<string>();
  const ids = new Set<string>();
  for (const account of accounts) {
    const parsed = parseBankAccount(account, account.entity);
    if (!parsed) return 'Mỗi dòng cần ngân hàng MB hoặc TCB, số tài khoản, loại tiền, số dư và ngày đầu kỳ.';
    if (ids.has(parsed.id)) return 'Danh mục có tài khoản trùng mã.';
    ids.add(parsed.id);
    const key = `${parsed.entity}|${parsed.bank}|${parsed.currency}|${parsed.accountNumber}`;
    if (numbers.has(key)) return `Số tài khoản ${parsed.accountNumber} (${parsed.bank}, ${parsed.currency}) bị trùng.`;
    numbers.add(key);
  }
  return null;
}

export function freshCatalogueId(entity: CompanyEntity): string {
  const tail = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `${catalogueDocId(entity)}-${tail}`.slice(0, 120);
}

/**
 * Dùng chứng từ đúng pháp nhân nếu đã có. Không ghi đè id nổi tiếng đang thuộc pháp nhân khác:
 * rules hiện không buộc id khớp entity, nên một phiếu entity MVN có thể chiếm bank-catalogue-MIG.
 */
export function resolveCatalogueId(entries: readonly { id?: string; entity?: string; kind?: string; voucherKind?: string }[], entity: CompanyEntity): string {
  const owned = entries.find((entry) => isCatalogueEntry(entry) && entry.entity === entity && entry.id);
  if (owned?.id) return owned.id;
  const preferred = catalogueDocId(entity);
  const taken = entries.some((entry) => entry.id === preferred);
  return taken ? freshCatalogueId(entity) : preferred;
}

/** Chứng từ ghi vào erp_finance_entries. amount = 0 và status PENDING để kế toán viên sửa được danh mục. */
export function cataloguePayload(entity: CompanyEntity, accounts: readonly BankAccountRecord[], id = catalogueDocId(entity)): {
  id: string;
  code: string;
  entryCode: string;
  amount: 0;
  status: 'PENDING';
  entity: CompanyEntity;
  kind: typeof BANK_CATALOGUE_KIND;
  voucherKind: typeof BANK_CATALOGUE_KIND;
  bankAccounts: BankAccountRecord[];
  note: string;
} {
  return {
    id,
    code: `BANK-CAT-${entity}`,
    entryCode: `BANK-CAT-${entity}`,
    amount: 0,
    status: 'PENDING',
    entity,
    kind: BANK_CATALOGUE_KIND,
    voucherKind: BANK_CATALOGUE_KIND,
    bankAccounts: accounts.map((account) => ({ ...account, entity, ledgerAccount: ledgerAccountForCurrency(account.currency) })),
    note: 'Danh mục tài khoản tiền gửi ngân hàng'
  };
}

export function bankAccountLabel(account: Pick<BankAccountRecord, 'entity' | 'bank' | 'accountNumber' | 'currency'>): string {
  return `${account.entity} · ${account.bank} · ${account.accountNumber} · ${account.currency}`;
}

export function newBankAccountId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `ba-${Date.now().toString(36)}-${rand}`;
}
