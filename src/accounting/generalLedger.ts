/**
 * Sổ cái tổng hợp (Thông tư 200/2014/TT-BTC) dựng từ chứng từ đã có trong `erp_finance_entries`.
 *
 * Nguồn dòng định khoản:
 *  - Phiếu thu / phiếu chi / quyết toán tạm ứng: một dòng Nợ / Có ở cấp chứng từ (debitAccount, creditAccount, amount VNĐ).
 *    Vào sổ khi không còn PENDING / REJECTED; phiếu thu cần đã xác nhận tiền (annotateReceiptJournals).
 *  - Chứng từ kế toán tổng hợp (`kind: GENERAL_JOURNAL`, id `gj-…`): nhiều dòng `lines[]`. Vào sổ khi APPROVED.
 *    Dùng cho bút toán không đi qua tiền: ghi nhận doanh thu, kết chuyển giá thành, kết chuyển cuối kỳ, khấu hao…
 *  - Số dư đầu kỳ (`kind: OPENING_BALANCE`, id `opening-balance-{pháp nhân}`): số dư từng TK (và từng đối tượng công nợ)
 *    tại đầu ngày `entryDate`. Vào sổ khi APPROVED. Phát sinh trước ngày này không cộng vào số dư (báo ở phần kiểm tra).
 *
 * Không thêm collection. Chỉ dữ liệu thật: thiếu thì báo ở `issues`, không tự điền số.
 */
import { entryDateIso, isPostedToBank } from './bankLedger';
import { isIsoDate, viFromIso } from './bankCatalogue';
import { chartAccount } from './chartOfAccounts';
import { asCompanyEntity, isInvoiceDocument, isStoredCatalogue } from './posting';
import type { CompanyEntity, DateRange, LedgerEntry } from './types';

export const GENERAL_JOURNAL_KIND = 'GENERAL_JOURNAL';
export const OPENING_BALANCE_KIND = 'OPENING_BALANCE';
export const MAX_JOURNAL_LINES = 200;

/** Tài khoản tiền: chỉ ghi qua phiếu thu / phiếu chi để sổ quỹ và sổ tiền gửi khớp sổ cái. */
export const CASH_PREFIXES: readonly string[] = ['111', '112', '113'];

/**
 * Tài khoản theo dõi chi tiết theo đối tượng: dư Nợ và dư Có trình bày riêng (TT200, mục hướng dẫn B01-DN).
 * Cấu hình được; mặc định theo các TK lưỡng tính thường gặp.
 */
export const PARTNER_DETAIL_PREFIXES: readonly string[] = ['131', '331', '136', '336', '138', '338', '141', '244', '344'];

/**
 * TK con của 138, 338 không theo dõi theo đối tượng: tài sản thiếu / thừa, kinh phí công đoàn, BHXH, BHYT, BHTN,
 * doanh thu chưa thực hiện. Trích bảo hiểm không ghi đối tượng, nộp bảo hiểm ghi tên cơ quan nhận tiền: tách theo
 * đối tượng thì khoản đã nộp đủ vẫn hiện ở cả phải thu lẫn phải trả.
 */
export const NOT_PARTNER_DETAIL: readonly string[] = ['1381', '1383', '3381', '3382', '3383', '3384', '3386', '3387'];

/** Cùng một đối tượng dù khác hoa thường, dấu cách thừa hay kiểu gõ dấu. */
export function partnerKey(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
}

export type JournalSource = 'VOUCHER' | 'GENERAL';

export interface JournalLine {
  date: string;
  entity: CompanyEntity;
  docId: string;
  voucherNo: string;
  description: string;
  debitAccount: string;
  creditAccount: string;
  /** VNĐ, số dương. */
  amount: number;
  /** Đối tượng công nợ (khách hàng / nhà cung cấp / nhân viên). Trống nếu chứng từ không ghi. */
  partner: string;
  contractCode: string;
  /** Tham chiếu chứng từ gốc của dòng (ví dụ id phiếu xuất kho). */
  ref: string;
  source: JournalSource;
  /** Mục đích chứng từ tổng hợp: CLOSING_911, COSTING_154, INVOICE, MANUAL… */
  purpose: string;
}

export interface OpeningLine {
  account: string;
  partner: string;
  debit: number;
  credit: number;
}

export interface OpeningBalance {
  docId: string;
  entity: CompanyEntity;
  /** Số dư tại đầu ngày này. */
  date: string;
  lines: OpeningLine[];
  approved: boolean;
}

export type IssueLevel = 'error' | 'warning' | 'info';

export interface LedgerIssue {
  level: IssueLevel;
  code: string;
  message: string;
  count?: number;
  amount?: number;
}

export interface GeneralLedger {
  entity: CompanyEntity;
  lines: JournalLine[];
  opening: OpeningBalance | null;
  issues: LedgerIssue[];
}

/** Dòng trong chứng từ tổng hợp như lưu trên Firestore. */
export interface StoredJournalLine {
  debitAccount?: string;
  creditAccount?: string;
  amount?: number;
  partner?: string;
  contractCode?: string;
  note?: string;
  /** Tham chiếu chứng từ gốc (id phiếu xuất kho, số hóa đơn…), để không ghi sổ hai lần. */
  ref?: string;
}

export interface StoredJournalDoc extends LedgerEntry {
  lines?: unknown;
  purpose?: string;
  sourceRef?: string;
  approvedBy?: string;
  preparedBy?: string;
}

function text(value: unknown, max = 300): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function money(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n);
}

export function isGeneralJournal(entry: { id?: string; kind?: string }): boolean {
  return entry.kind === GENERAL_JOURNAL_KIND || (entry.id || '').startsWith('gj-');
}

export function isOpeningBalance(entry: { id?: string; kind?: string }): boolean {
  return entry.kind === OPENING_BALANCE_KIND || (entry.id || '').startsWith('opening-balance-');
}

export function openingDocId(entity: CompanyEntity): string {
  return `opening-balance-${entity}`;
}

export function isCashAccount(code: string): boolean {
  return CASH_PREFIXES.some((prefix) => code.startsWith(prefix));
}

export function isPartnerDetail(code: string, prefixes: readonly string[] = PARTNER_DETAIL_PREFIXES): boolean {
  return prefixes.some((prefix) => code.startsWith(prefix)) && !NOT_PARTNER_DETAIL.some((prefix) => code.startsWith(prefix));
}

/** Đọc `lines[]` của chứng từ tổng hợp, bỏ dòng hỏng. */
export function parseJournalLines(raw: unknown): StoredJournalLine[] {
  if (!Array.isArray(raw)) return [];
  const out: StoredJournalLine[] = [];
  for (const item of raw.slice(0, MAX_JOURNAL_LINES)) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    out.push({
      debitAccount: text(row.debitAccount, 20),
      creditAccount: text(row.creditAccount, 20),
      amount: money(row.amount),
      partner: text(row.partner),
      contractCode: text(row.contractCode, 64),
      note: text(row.note, 500),
      ref: text(row.ref, 120)
    });
  }
  return out;
}

export function parseOpeningLines(raw: unknown): OpeningLine[] {
  if (!Array.isArray(raw)) return [];
  const out: OpeningLine[] = [];
  for (const item of raw.slice(0, 1000)) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const account = text(row.account, 20);
    if (!account) continue;
    out.push({ account, partner: text(row.partner), debit: Math.max(0, money(row.debit)), credit: Math.max(0, money(row.credit)) });
  }
  return out;
}

/** Lỗi nhập liệu của chứng từ tổng hợp (null nếu hợp lệ). Dùng cả ở form và khi dựng sổ. */
export function validateJournalLines(
  lines: readonly StoredJournalLine[],
  knownAccount: (code: string) => boolean = (code) => Boolean(chartAccount(code))
): string | null {
  if (!lines.length) return 'Chứng từ cần ít nhất một dòng định khoản.';
  if (lines.length > MAX_JOURNAL_LINES) return `Tối đa ${MAX_JOURNAL_LINES} dòng mỗi chứng từ.`;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const n = i + 1;
    const debit = (line.debitAccount || '').trim();
    const credit = (line.creditAccount || '').trim();
    if (!debit || !credit) return `Dòng ${n}: chọn TK Nợ và TK Có.`;
    if (debit === credit) return `Dòng ${n}: TK Nợ và TK Có phải khác nhau.`;
    if (!knownAccount(debit) || !knownAccount(credit)) return `Dòng ${n}: tài khoản không có trong hệ thống tài khoản.`;
    if (isCashAccount(debit) || isCashAccount(credit)) {
      return `Dòng ${n}: tiền mặt và tiền gửi (111, 112, 113) ghi bằng phiếu thu / phiếu chi.`;
    }
    if (!(Number(line.amount) > 0) || !Number.isFinite(Number(line.amount))) return `Dòng ${n}: số tiền phải lớn hơn 0.`;
  }
  return null;
}

/** Tổng số dư đầu kỳ: Nợ phải bằng Có. */
export function openingTotals(lines: readonly OpeningLine[]): { debit: number; credit: number; balanced: boolean } {
  let debit = 0;
  let credit = 0;
  for (const line of lines) {
    debit += line.debit;
    credit += line.credit;
  }
  return { debit, credit, balanced: debit === credit };
}

function voucherPosted(entry: LedgerEntry): boolean {
  if (entry.voucherKind === 'PHIEU_THU' && entry.receiptConfirmed !== true) return false;
  return isPostedToBank(entry);
}

function entryPartner(entry: LedgerEntry & { partner?: string }): string {
  return text(entry.partner) || text(entry.partnerName) || text(entry.recipient);
}

function entryContract(entry: LedgerEntry & { contractCode?: string }): string {
  return text(entry.contractCode, 64);
}

/**
 * Dựng sổ cái một pháp nhân. `entries` nên đã qua annotateReceiptJournals để phiếu thu có trạng thái thật.
 */
export function buildGeneralLedger(entries: readonly StoredJournalDoc[], entity: CompanyEntity): GeneralLedger {
  const lines: JournalLine[] = [];
  const issues: LedgerIssue[] = [];
  let pending = 0;
  let pendingAmount = 0;
  let unposted = 0;
  let unpostedAmount = 0;
  let undated = 0;
  let badJournal = 0;
  let opening: OpeningBalance | null = null;

  for (const entry of entries) {
    if (isStoredCatalogue(entry) || isInvoiceDocument(entry)) continue;
    if (asCompanyEntity(entry.entity) !== entity) continue;
    if (isOpeningBalance(entry)) {
      if (entry.id !== openingDocId(entity)) continue;
      const date = entry.entryDate && isIsoDate(entry.entryDate) ? entry.entryDate : '';
      if (!date) {
        issues.push({ level: 'error', code: 'OPENING_DATE', message: 'Số dư đầu kỳ chưa có ngày.' });
        continue;
      }
      opening = {
        docId: entry.id || '',
        entity,
        date,
        lines: parseOpeningLines(entry.lines),
        approved: entry.status === 'APPROVED'
      };
      continue;
    }
    if (isGeneralJournal(entry)) {
      const date = entryDateIso(entry);
      if (entry.status !== 'APPROVED') {
        if (entry.status !== 'REJECTED') {
          pending += 1;
          pendingAmount += money(entry.amount);
        }
        continue;
      }
      if (!date) {
        undated += 1;
        continue;
      }
      const parsed = parseJournalLines(entry.lines);
      if (validateJournalLines(parsed, () => true)) {
        badJournal += 1;
        continue;
      }
      for (const line of parsed) {
        lines.push({
          date,
          entity,
          docId: entry.id || '',
          voucherNo: text(entry.code, 64) || text(entry.entryCode, 64),
          description: line.note || text(entry.note, 500),
          debitAccount: line.debitAccount || '',
          creditAccount: line.creditAccount || '',
          amount: money(line.amount),
          partner: line.partner || '',
          contractCode: line.contractCode || '',
          ref: line.ref || '',
          source: 'GENERAL',
          purpose: text(entry.purpose, 40) || 'MANUAL'
        });
      }
      continue;
    }
    if (!voucherPosted(entry)) {
      if (entry.status !== 'REJECTED') {
        pending += 1;
        pendingAmount += money(entry.amount);
      }
      continue;
    }
    const debitAccount = text(entry.debitAccount, 20);
    const creditAccount = text(entry.creditAccount, 20);
    const amount = money(entry.amount);
    if (!debitAccount || !creditAccount || debitAccount === creditAccount) {
      unposted += 1;
      unpostedAmount += Math.max(0, amount);
      continue;
    }
    const date = entryDateIso(entry);
    if (!date) {
      undated += 1;
      continue;
    }
    if (!(amount > 0)) continue;
    lines.push({
      date,
      entity,
      docId: entry.id || '',
      voucherNo: text(entry.code, 64) || text(entry.entryCode, 64),
      description: text(entry.note, 500) || entryPartner(entry),
      debitAccount,
      creditAccount,
      amount,
      partner: entryPartner(entry),
      contractCode: entryContract(entry as LedgerEntry & { contractCode?: string }),
      ref: '',
      source: 'VOUCHER',
      purpose: ''
    });
  }

  lines.sort((a, b) => a.date.localeCompare(b.date) || a.voucherNo.localeCompare(b.voucherNo, 'vi'));

  if (!opening) {
    issues.push({
      level: 'warning',
      code: 'NO_OPENING',
      message: 'Chưa nhập số dư đầu kỳ. Báo cáo chỉ tính phát sinh đã ghi trên hệ thống, số dư có thể thiếu.'
    });
  } else {
    const totals = openingTotals(opening.lines);
    if (!opening.approved) {
      issues.push({ level: 'warning', code: 'OPENING_PENDING', message: 'Số dư đầu kỳ chưa được Kế toán trưởng duyệt, chưa tính vào báo cáo.' });
    }
    if (!totals.balanced) {
      issues.push({
        level: 'error',
        code: 'OPENING_UNBALANCED',
        message: `Số dư đầu kỳ lệch: Nợ ${totals.debit.toLocaleString('vi-VN')} ≠ Có ${totals.credit.toLocaleString('vi-VN')}.`,
        amount: totals.debit - totals.credit
      });
    }
    const before = lines.filter((line) => line.date < opening!.date);
    if (opening.approved && before.length) {
      issues.push({
        level: 'warning',
        code: 'BEFORE_OPENING',
        message: `Có ${before.length} dòng phát sinh trước ngày số dư đầu kỳ ${viFromIso(opening.date)}, không cộng vào số dư.`,
        count: before.length,
        amount: before.reduce((s, l) => s + l.amount, 0)
      });
    }
  }
  if (pending) {
    issues.push({
      level: 'info',
      code: 'PENDING',
      message: `${pending} chứng từ chưa duyệt hoặc chưa xác nhận tiền, chưa vào sổ.`,
      count: pending,
      amount: pendingAmount
    });
  }
  if (unposted) {
    issues.push({
      level: 'error',
      code: 'NO_POSTING',
      message: `${unposted} chứng từ đã duyệt nhưng chưa định khoản Nợ / Có, chưa vào sổ.`,
      count: unposted,
      amount: unpostedAmount
    });
  }
  if (undated) {
    issues.push({ level: 'error', code: 'NO_DATE', message: `${undated} chứng từ thiếu ngày, chưa vào sổ.`, count: undated });
  }
  if (badJournal) {
    issues.push({ level: 'error', code: 'BAD_JOURNAL', message: `${badJournal} chứng từ tổng hợp có dòng sai, chưa vào sổ.`, count: badJournal });
  }
  const needsPartner = (code: string) => code.startsWith('131') || code.startsWith('331');
  const unnamed =
    lines.filter((line) => !line.partner && (needsPartner(line.debitAccount) || needsPartner(line.creditAccount))).length +
    (opening?.approved ? opening.lines.filter((line) => !line.partner && needsPartner(line.account)).length : 0);
  if (unnamed) {
    issues.push({
      level: 'warning',
      code: 'NO_PARTNER',
      message: `${unnamed} dòng công nợ 131, 331 chưa ghi đối tượng. Phần này không bù trừ được với đúng khách hàng, nhà cung cấp nên phải thu và phải trả trên B01 có thể cùng bị đội lên.`,
      count: unnamed
    });
  }
  return { entity, lines, opening: opening && opening.approved ? opening : null, issues };
}

// ---------------------------------------------------------------------------
// Số dư và số phát sinh
// ---------------------------------------------------------------------------

/** Số dư có dấu: dương = dư Nợ, âm = dư Có. */
export interface NodeTotals {
  code: string;
  opening: number;
  debit: number;
  credit: number;
  closing: number;
  /** Chỉ tài khoản theo dõi đối tượng: số dư theo từng đối tượng. */
  partnerOpening?: Map<string, number>;
  partnerClosing?: Map<string, number>;
}

export interface Balances {
  period: DateRange;
  /** Theo mã tài khoản như đã ghi (chi tiết nhất). */
  leaves: Map<string, NodeTotals>;
}

function node(map: Map<string, NodeTotals>, code: string, detail: boolean): NodeTotals {
  let found = map.get(code);
  if (!found) {
    found = { code, opening: 0, debit: 0, credit: 0, closing: 0 };
    if (detail) {
      found.partnerOpening = new Map();
      found.partnerClosing = new Map();
    }
    map.set(code, found);
  }
  return found;
}

function bump(target: Map<string, number> | undefined, key: string, delta: number) {
  if (!target) return;
  target.set(key, (target.get(key) || 0) + delta);
}

/**
 * Số dư đầu kỳ, phát sinh trong kỳ, số dư cuối kỳ của từng TK đã ghi (mã chi tiết nhất).
 * Dòng có `excludePurpose` (ví dụ bút toán kết chuyển 911) được bỏ khi cần.
 */
export function computeBalances(
  ledger: GeneralLedger,
  period: DateRange,
  options: { partnerPrefixes?: readonly string[]; excludePurpose?: readonly string[] } = {}
): Balances {
  const prefixes = options.partnerPrefixes || PARTNER_DETAIL_PREFIXES;
  const leaves = new Map<string, NodeTotals>();
  const start = ledger.opening?.date || '';
  const skip = new Set(options.excludePurpose || []);
  if (ledger.opening && ledger.opening.date <= period.to) {
    for (const line of ledger.opening.lines) {
      const detail = isPartnerDetail(line.account, prefixes);
      const n = node(leaves, line.account, detail);
      const delta = line.debit - line.credit;
      n.opening += delta;
      bump(n.partnerOpening, partnerKey(line.partner), delta);
    }
  }
  for (const line of ledger.lines) {
    if (start && line.date < start) continue;
    if (line.date > period.to) continue;
    if (skip.has(line.purpose)) continue;
    const before = line.date < period.from;
    for (const [code, sign] of [
      [line.debitAccount, 1],
      [line.creditAccount, -1]
    ] as const) {
      const detail = isPartnerDetail(code, prefixes);
      const n = node(leaves, code, detail);
      const delta = sign * line.amount;
      if (before) {
        n.opening += delta;
        bump(n.partnerOpening, partnerKey(line.partner), delta);
      } else if (sign > 0) n.debit += line.amount;
      else n.credit += line.amount;
      if (!before) bump(n.partnerClosing, partnerKey(line.partner), delta);
    }
  }
  for (const n of leaves.values()) {
    n.closing = n.opening + n.debit - n.credit;
    if (n.partnerOpening && n.partnerClosing) {
      // partnerClosing đang chứa phát sinh trong kỳ; cộng số dư đầu kỳ của từng đối tượng.
      const closing = new Map<string, number>();
      for (const [key, value] of n.partnerOpening) closing.set(key, value);
      for (const [key, value] of n.partnerClosing) closing.set(key, (closing.get(key) || 0) + value);
      n.partnerClosing = closing;
    }
  }
  return { period, leaves };
}

/** TK có số dư hai bên theo từng TK cấp 2 (từng loại thuế, từng khoản phải thu, phải trả): không bù trừ giữa các TK cấp 2. */
export const SPLIT_BY_LEVEL_2: readonly string[] = ['333', '334', '136', '336', '138', '338'];

/**
 * Nhóm các mã của cùng một tài khoản: số dư đầu kỳ ghi ở 152 mà xuất ở 1521, đầu kỳ ghi 3331 mà nộp ở 33311
 * thì phải bù nhau trước khi xét dư Nợ hay dư Có.
 */
export function accountGroup(code: string, prefix: string): string {
  const length = SPLIT_BY_LEVEL_2.includes(code.slice(0, 3)) ? Math.max(4, prefix.length) : prefix.length;
  return code.slice(0, length);
}

/**
 * Phần ghi thẳng vào TK cấp 1 (333, 338…) chưa rõ TK cấp 2: bù với TK con ngược dấu của cùng đối tượng,
 * hoặc TK con không theo dõi đối tượng (3383…). Không bù với 3387 vì doanh thu chưa thực hiện có chỉ tiêu riêng.
 */
function offsetParent(groups: Map<string, Map<string, number>>) {
  for (const head of SPLIT_BY_LEVEL_2) {
    const parent = groups.get(head);
    if (!parent) continue;
    const children = [...groups].filter(([key]) => key !== head && key.startsWith(head) && !key.startsWith('3387')).sort(([a], [b]) => a.localeCompare(b));
    // Cùng tên đối tượng bù trước, phần không ghi tên bù sau; xếp theo mã để kết quả không phụ thuộc thứ tự ghi sổ.
    for (const named of [true, false]) {
      for (const [, group] of children) {
        for (const partner of [...group.keys()].filter((name) => Boolean(name) === named).sort()) {
          for (const from of named ? [partner] : [...parent.keys()].sort()) {
            const value = group.get(partner) || 0;
            const rest = parent.get(from) || 0;
            if (rest * value >= 0) continue;
            const moved = Math.sign(rest) * Math.min(Math.abs(rest), Math.abs(value));
            parent.set(from, rest - moved);
            group.set(partner, value + moved);
          }
        }
      }
    }
  }
}

/** Số dư của một TK đã ghi, kèm nhóm mà nó được bù trừ bên trong. */
export interface SidePart {
  group: string;
  net: number;
  partners?: Map<string, number>;
}

/**
 * Tổng dư Nợ và tổng dư Có. Chỉ bù trừ trong cùng nhóm và cùng đối tượng; TK không theo dõi đối tượng là một phần riêng
 * của nhóm. B01 và bảng cân đối số phát sinh cùng dùng hàm này nên hai bảng luôn tách hai bên như nhau.
 */
export function splitSides(parts: Iterable<SidePart>): { debit: number; credit: number } {
  const groups = new Map<string, Map<string, number>>();
  for (const part of parts) {
    const group = groups.get(part.group) || new Map<string, number>();
    groups.set(part.group, group);
    // Phần số dư không gắn đối tượng nằm trong khóa ''.
    for (const [partner, value] of part.partners && part.partners.size ? part.partners : new Map([['', part.net]])) {
      group.set(partner, (group.get(partner) || 0) + value);
    }
  }
  offsetParent(groups);
  let debit = 0;
  let credit = 0;
  for (const group of groups.values()) {
    for (const value of group.values()) {
      if (value > 0) debit += value;
      else credit -= value;
    }
  }
  return { debit, credit };
}

export interface TrialRow {
  code: string;
  name: string;
  level: number;
  openingDebit: number;
  openingCredit: number;
  debit: number;
  credit: number;
  closingDebit: number;
  closingCredit: number;
}

export interface TrialBalance {
  period: DateRange;
  rows: TrialRow[];
  totals: Omit<TrialRow, 'code' | 'name' | 'level'>;
  balanced: { opening: boolean; turnover: boolean; closing: boolean };
}

/**
 * Bảng cân đối số phát sinh (mẫu S06-DN): TK cấp 1 và các TK chi tiết đã có phát sinh.
 * TK theo dõi đối tượng trình bày dư Nợ và dư Có theo tổng từng đối tượng; 333, 334, 136, 138, 336, 338 theo từng TK cấp 2.
 */
export function buildTrialBalance(
  balances: Balances,
  nameOf: (code: string) => string = (code) => chartAccount(code)?.name || ''
): TrialBalance {
  const groups = new Map<string, NodeTotals[]>();
  for (const n of balances.leaves.values()) {
    for (let len = 3; len <= n.code.length; len += 1) {
      const code = n.code.slice(0, len);
      groups.set(code, [...(groups.get(code) || []), n]);
    }
  }
  const rows: TrialRow[] = [];
  for (const code of [...groups.keys()].sort((a, b) => a.localeCompare(b))) {
    const leaves = groups.get(code)!;
    const debit = leaves.reduce((s, n) => s + n.debit, 0);
    const credit = leaves.reduce((s, n) => s + n.credit, 0);
    const open = splitSides(leaves.map((n) => ({ group: accountGroup(n.code, code), net: n.opening, partners: n.partnerOpening })));
    const close = splitSides(leaves.map((n) => ({ group: accountGroup(n.code, code), net: n.closing, partners: n.partnerClosing })));
    if (![open.debit, open.credit, debit, credit, close.debit, close.credit].some(Boolean)) continue;
    rows.push({
      code,
      name: nameOf(code),
      level: code.length === 3 ? 1 : code.length - 2,
      openingDebit: open.debit,
      openingCredit: open.credit,
      debit,
      credit,
      closingDebit: close.debit,
      closingCredit: close.credit
    });
  }
  const top = rows.filter((row) => row.level === 1);
  const sum = (pick: (row: TrialRow) => number) => top.reduce((s, row) => s + pick(row), 0);
  const totals = {
    openingDebit: sum((r) => r.openingDebit),
    openingCredit: sum((r) => r.openingCredit),
    debit: sum((r) => r.debit),
    credit: sum((r) => r.credit),
    closingDebit: sum((r) => r.closingDebit),
    closingCredit: sum((r) => r.closingCredit)
  };
  return {
    period: balances.period,
    rows,
    totals,
    balanced: {
      opening: totals.openingDebit === totals.openingCredit,
      turnover: totals.debit === totals.credit,
      closing: totals.closingDebit === totals.closingCredit
    }
  };
}

/** Tổng số dư có dấu của mọi TK có mã bắt đầu bằng một trong các tiền tố. */
export function netOf(balances: Balances, prefixes: readonly string[], field: 'opening' | 'closing' = 'closing'): number {
  let total = 0;
  for (const n of balances.leaves.values()) {
    if (prefixes.some((p) => n.code.startsWith(p))) total += n[field];
  }
  return total;
}

/** Phát sinh Nợ / Có của các TK theo tiền tố trong kỳ, có thể bỏ dòng đối ứng với một số TK. */
export function turnover(
  ledger: GeneralLedger,
  period: DateRange,
  prefixes: readonly string[],
  options: { excludeContra?: readonly string[]; onlyContra?: readonly string[] } = {}
): { debit: number; credit: number } {
  const start = ledger.opening?.date || '';
  const hit = (code: string, list: readonly string[]) => list.some((p) => code.startsWith(p));
  let debit = 0;
  let credit = 0;
  for (const line of ledger.lines) {
    if (line.date < period.from || line.date > period.to) continue;
    if (start && line.date < start) continue;
    if (hit(line.debitAccount, prefixes) && !hit(line.creditAccount, prefixes)) {
      const contra = line.creditAccount;
      if (options.excludeContra && hit(contra, options.excludeContra)) continue;
      if (options.onlyContra && !hit(contra, options.onlyContra)) continue;
      debit += line.amount;
    } else if (hit(line.creditAccount, prefixes) && !hit(line.debitAccount, prefixes)) {
      const contra = line.debitAccount;
      if (options.excludeContra && hit(contra, options.excludeContra)) continue;
      if (options.onlyContra && !hit(contra, options.onlyContra)) continue;
      credit += line.amount;
    }
  }
  return { debit, credit };
}
