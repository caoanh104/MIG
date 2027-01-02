/**
 * Công nợ phải trả nhà cung cấp, lấy từ sổ cái TK 331 (gồm bút toán kho tự sinh, hóa đơn đầu vào, phiếu chi, số dư đầu kỳ).
 * Số cuối kỳ luôn khớp TK 331 trên bảng cân đối số phát sinh và B01: mỗi nhà cung cấp một số dư, không bù giữa các
 * nhà cung cấp; dư Nợ là tiền trả trước cho người bán.
 * Tuổi nợ: tiền đã trả trừ vào chứng từ nợ cũ nhất trước; phần còn lại tính theo hạn trả nếu có, không thì theo ngày chứng từ.
 */
import { partnerKey, type GeneralLedger } from './generalLedger';
import { PAYABLE_ACCOUNT, type StoredInputInvoice } from './inputInvoice';
import type { DateRange } from './types';

export const PAYABLE_BUCKETS = ['NOT_DUE', 'D0_30', 'D31_60', 'D61_90', 'D90'] as const;
export type PayableBucket = (typeof PAYABLE_BUCKETS)[number];
export const PAYABLE_BUCKET_LABELS: Record<PayableBucket, string> = {
  NOT_DUE: 'Chưa đến hạn',
  D0_30: 'Đến 30 ngày',
  D31_60: '31 đến 60 ngày',
  D61_90: '61 đến 90 ngày',
  D90: 'Trên 90 ngày'
};
export const NO_SUPPLIER = '(Chưa ghi nhà cung cấp)';

export interface PayableLine {
  date: string;
  docId: string;
  voucherNo: string;
  description: string;
  contraAccount: string;
  /** Có 331: nợ thêm. */
  increase: number;
  /** Nợ 331: đã trả, trả trước, giảm nợ. */
  decrease: number;
  /** Số còn phải trả sau dòng này; âm là đã trả trước. */
  balance: number;
}

export interface OpenItem {
  docId: string;
  date: string;
  voucherNo: string;
  dueDate: string;
  amount: number;
  bucket: PayableBucket;
}

export interface SupplierPayable {
  key: string;
  name: string;
  openingPayable: number;
  openingPrepaid: number;
  increase: number;
  decrease: number;
  closingPayable: number;
  closingPrepaid: number;
  lines: PayableLine[];
  buckets: Record<PayableBucket, number>;
  /** Chứng từ nợ còn lại sau khi trừ tiền đã trả. */
  openItems: OpenItem[];
}

export type PayableTotals = Pick<SupplierPayable, 'openingPayable' | 'openingPrepaid' | 'increase' | 'decrease' | 'closingPayable' | 'closingPrepaid' | 'buckets'>;

export interface PayableReport {
  period: DateRange;
  asOf: string;
  suppliers: SupplierPayable[];
  totals: PayableTotals;
}

const emptyBuckets = (): Record<PayableBucket, number> => ({ NOT_DUE: 0, D0_30: 0, D31_60: 0, D61_90: 0, D90: 0 });

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Có hạn trả: đếm từ ngày quá hạn. Không có hạn: đếm từ ngày chứng từ. */
export function payableBucket(date: string, dueDate: string, asOf: string): PayableBucket {
  const days = daysBetween(dueDate || date, asOf);
  if (dueDate && days <= 0) return 'NOT_DUE';
  if (days <= 30) return 'D0_30';
  if (days <= 60) return 'D31_60';
  return days <= 90 ? 'D61_90' : 'D90';
}

/** Hạn trả theo id chứng từ trên sổ: chính hóa đơn, và phiếu nhập kho đã gắn hóa đơn đó. */
export function dueDatesOf(invoices: readonly StoredInputInvoice[]): Map<string, string> {
  const due = new Map<string, string>();
  for (const item of invoices) {
    if (!item.invoice.dueDate || item.status === 'REJECTED') continue;
    due.set(item.id, item.invoice.dueDate);
    for (const receipt of item.invoice.receipts) due.set(`stk-${receipt.id}`, item.invoice.dueDate);
  }
  return due;
}

interface Movement extends Omit<PayableLine, 'balance'> {
  partner: string;
  opening: boolean;
}

/** Phát sinh TK 331 đến hết ngày `to`, bỏ chứng từ trước ngày số dư đầu kỳ như sổ cái. */
function movements(ledger: GeneralLedger, to: string): Movement[] {
  const out: Movement[] = [];
  const start = ledger.opening?.date || '';
  const on = (code: string) => code.startsWith(PAYABLE_ACCOUNT);
  if (ledger.opening && ledger.opening.date <= to) {
    for (const line of ledger.opening.lines) {
      if (!on(line.account)) continue;
      const net = line.credit - line.debit;
      if (!net) continue;
      out.push({
        date: start, docId: ledger.opening.docId, voucherNo: '', description: 'Số dư đầu kỳ', contraAccount: '', partner: line.partner, opening: true,
        increase: Math.max(0, net), decrease: Math.max(0, -net)
      });
    }
  }
  for (const line of ledger.lines) {
    if (line.date > to || (start && line.date < start)) continue;
    const base = { date: line.date, docId: line.docId, voucherNo: line.voucherNo, description: line.description, partner: line.partner, opening: false };
    if (on(line.creditAccount)) out.push({ ...base, contraAccount: line.debitAccount, increase: line.amount, decrease: 0 });
    if (on(line.debitAccount)) out.push({ ...base, contraAccount: line.creditAccount, increase: 0, decrease: line.amount });
  }
  return out;
}

function openItemsOf(rows: readonly Movement[], dueDates: ReadonlyMap<string, string>, asOf: string): OpenItem[] {
  let paid = rows.reduce((s, r) => s + r.decrease, 0);
  const items: OpenItem[] = [];
  for (const row of rows) {
    if (!row.increase) continue;
    const used = Math.min(paid, row.increase);
    paid -= used;
    const amount = row.increase - used;
    if (!amount) continue;
    const dueDate = dueDates.get(row.docId) || '';
    // Một chứng từ nhiều dòng (phiếu nhập nhiều mã, hóa đơn nhiều chi phí) hiện một lần.
    const last = items.at(-1);
    if (last && last.docId === row.docId && last.date === row.date) last.amount += amount;
    else items.push({ docId: row.docId, date: row.date, voucherNo: row.voucherNo || row.description, dueDate, amount, bucket: payableBucket(row.date, dueDate, asOf) });
  }
  return items;
}

/** `asOf`: ngày tính tuổi nợ, mặc định ngày cuối kỳ. */
export function buildPayables(ledger: GeneralLedger, period: DateRange, options: { asOf?: string; dueDates?: ReadonlyMap<string, string> } = {}): PayableReport {
  const asOf = options.asOf && options.asOf < period.to ? options.asOf : period.to;
  const groups = new Map<string, { name: string; rows: Movement[] }>();
  for (const row of movements(ledger, period.to)) {
    const key = partnerKey(row.partner);
    const group = groups.get(key) || { name: row.partner || NO_SUPPLIER, rows: [] };
    groups.set(key, group);
    group.rows.push(row);
  }
  const suppliers: SupplierPayable[] = [];
  for (const [key, group] of groups) {
    const rows = group.rows.sort((a, b) => Number(b.opening) - Number(a.opening) || a.date.localeCompare(b.date));
    const before = rows.filter((r) => r.opening || r.date < period.from);
    const during = rows.filter((r) => !r.opening && r.date >= period.from);
    const opening = before.reduce((s, r) => s + r.increase - r.decrease, 0);
    let balance = opening;
    const lines = during.map(({ partner: _partner, opening: _opening, ...line }) => {
      balance += line.increase - line.decrease;
      return { ...line, balance };
    });
    const increase = lines.reduce((s, l) => s + l.increase, 0);
    const decrease = lines.reduce((s, l) => s + l.decrease, 0);
    if (!opening && !increase && !decrease) continue;
    const openItems = balance > 0 ? openItemsOf(rows, options.dueDates || new Map(), asOf) : [];
    const buckets = emptyBuckets();
    for (const item of openItems) buckets[item.bucket] += item.amount;
    suppliers.push({
      key,
      name: group.name,
      openingPayable: Math.max(0, opening),
      openingPrepaid: Math.max(0, -opening),
      increase,
      decrease,
      closingPayable: Math.max(0, balance),
      closingPrepaid: Math.max(0, -balance),
      lines,
      buckets,
      openItems
    });
  }
  suppliers.sort((a, b) => b.closingPayable - a.closingPayable || b.closingPrepaid - a.closingPrepaid || a.name.localeCompare(b.name, 'vi'));
  const totals: PayableTotals = { openingPayable: 0, openingPrepaid: 0, increase: 0, decrease: 0, closingPayable: 0, closingPrepaid: 0, buckets: emptyBuckets() };
  for (const s of suppliers) {
    for (const field of ['openingPayable', 'openingPrepaid', 'increase', 'decrease', 'closingPayable', 'closingPrepaid'] as const) totals[field] += s[field];
    for (const bucket of PAYABLE_BUCKETS) totals.buckets[bucket] += s.buckets[bucket];
  }
  return { period, asOf, suppliers, totals };
}

// ---------------------------------------------------------------------------
// Tên trên phiếu chi khác danh bạ
// ---------------------------------------------------------------------------

/** Bỏ dấu, bỏ loại hình doanh nghiệp, để so tên gần giống. */
function nameWords(name: string): string[] {
  const text = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const skip = new Set(['cong', 'ty', 'cty', 'tnhh', 'cp', 'co', 'phan', 'mtv', 'mot', 'thanh', 'vien', 'ncc', 'chi', 'nhanh', 'dntn', 'doanh', 'nghiep', 'tu', 'nhan', 'va', 'tm', 'dv', 'sx']);
  const words = text.split(' ').filter(Boolean);
  const kept = words.filter((w) => !skip.has(w));
  return kept.length ? kept : words;
}

/** Tên giống nhất trong danh bạ ('' nếu không tên nào đủ giống). */
export function similarSupplier(name: string, known: readonly string[]): string {
  const words = new Set(nameWords(name));
  let best = '';
  let score = 0;
  for (const candidate of known) {
    const other = new Set(nameWords(candidate));
    const common = [...words].filter((w) => other.has(w)).length;
    if (!common) continue;
    // Tên viết tắt thường là một phần của tên đầy đủ.
    const value = common / Math.min(words.size, other.size) - 0.1 * Math.abs(words.size - other.size) / Math.max(words.size, other.size);
    if (value > score) {
      score = value;
      best = candidate;
    }
  }
  return score >= 0.6 ? best : '';
}

export interface UnknownPayee {
  docId: string;
  voucherNo: string;
  date: string;
  amount: number;
  name: string;
  suggestion: string;
}

/** Phiếu chi trả nợ người bán (Nợ 331) mà tên người nhận không có trong danh bạ, phiếu nhập hay hóa đơn đầu vào. */
export function unknownPayees(ledger: GeneralLedger, period: DateRange, known: readonly string[]): UnknownPayee[] {
  const names = [...known, ...(ledger.opening?.lines || []).filter((l) => l.account.startsWith(PAYABLE_ACCOUNT)).map((l) => l.partner)].filter((n) => n.trim());
  const keys = new Set(names.map(partnerKey));
  const start = ledger.opening?.date || '';
  return ledger.lines
    .filter((line) => line.source === 'VOUCHER' && line.debitAccount.startsWith(PAYABLE_ACCOUNT) && line.date >= start && line.date <= period.to)
    .filter((line) => !keys.has(partnerKey(line.partner)))
    .map((line) => ({ docId: line.docId, voucherNo: line.voucherNo, date: line.date, amount: line.amount, name: line.partner, suggestion: line.partner ? similarSupplier(line.partner, names) : '' }));
}
