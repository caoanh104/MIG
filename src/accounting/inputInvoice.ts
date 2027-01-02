/**
 * Hóa đơn đầu vào (mua hàng, dịch vụ, tài sản, nhập khẩu).
 *
 * Mỗi hóa đơn là một chứng từ tổng hợp trong `erp_finance_entries` (GENERAL_JOURNAL, purpose INPUT_INVOICE), lập PENDING,
 * Kế toán trưởng duyệt thì vào sổ. Phần đầu hóa đơn nằm ở trường phụ `inputInvoice`. Ngày hạch toán = `entryDate`.
 *  - Hàng nhập kho: tiền hàng đã lên sổ từ phiếu nhập (chứng từ kho tự sinh, Nợ 152… Có 331), hóa đơn chỉ ghi thuế
 *    Nợ 1331 Có 331 và phần chênh lệch tiền hàng nếu kế toán chọn ghi.
 *  - Dịch vụ, chi phí: Nợ TK chi phí, Nợ 1331 / Có 331. Tài sản cố định: Nợ 211, 213, Nợ 1332 / Có 331.
 *  - Nhập khẩu: số tờ khai hải quan, chỉ ghi thuế Nợ 1331 / Có 33312.
 *  - Không được khấu trừ: thuế cộng vào chi phí, nguyên giá.
 * Hóa đơn không sinh bút toán (không có thuế, tiền hàng khớp phiếu nhập) hoặc đang chờ sửa phiếu nhập thì lưu
 * `kind: INPUT_INVOICE`, số tiền 0: không vào sổ, chỉ để theo dõi hóa đơn.
 */
import { mayUseReducedRate, TAX_RATES, type TaxRate } from './eInvoice';
import { isIsoDate, viFromIso } from './bankCatalogue';
import { entryDateIso } from './bankLedger';
import { MAX_JOURNAL_LINES, parseJournalLines, partnerKey, validateJournalLines, type StoredJournalDoc, type StoredJournalLine } from './generalLedger';
import { journalPayload } from './journalDocs';
import { asCompanyEntity, INPUT_INVOICE_KIND } from './posting';
import type { CompanyEntity } from './types';

export { INPUT_INVOICE_KIND };
export const INPUT_INVOICE_PURPOSE = 'INPUT_INVOICE';
/** Chênh lệch tiền hàng ghi sau, khi gắn phiếu nhập vào hóa đơn đã có. `sourceRef` = id hóa đơn. */
export const INPUT_INVOICE_DIFF_PURPOSE = 'INPUT_INVOICE_DIFF';
export const PAYABLE_ACCOUNT = '331';
export const IMPORT_VAT_ACCOUNT = '33312';
export const DEFAULT_DIFFERENCE_ACCOUNT = '632';
/** Tiền thuế trên hóa đơn được lệch số tính lại bấy nhiêu đồng (làm tròn từng dòng hàng). */
export const MAX_TAX_ROUNDING = 10;

export type InputInvoiceKind = 'GOODS' | 'SERVICE' | 'ASSET' | 'IMPORT';
export const INPUT_KIND_LABELS: Record<InputInvoiceKind, string> = {
  GOODS: 'Hàng nhập kho',
  SERVICE: 'Dịch vụ, chi phí',
  ASSET: 'Tài sản cố định',
  IMPORT: 'Thuế GTGT hàng nhập khẩu'
};
export const INPUT_RATE_LABELS: Record<TaxRate, string> = {
  '10%': '10%',
  '8%': '8%',
  '5%': '5%',
  '0%': '0%',
  KCT: 'Không chịu thuế',
  KKKNT: 'Không có thuế (hóa đơn bán hàng)'
};
const RATE_PERCENT: Record<TaxRate, number> = { '10%': 10, '8%': 8, '5%': 5, '0%': 0, KCT: 0, KKKNT: 0 };

export interface TaxLine {
  rate: TaxRate;
  net: number;
  tax: number;
}

export interface CostLine {
  account: string;
  amount: number;
  contractCode: string;
  note: string;
}

/** Phần tiền hàng của hóa đơn này ứng với một phiếu nhập. */
export interface ReceiptLink {
  id: string;
  code: string;
  amount: number;
}

export interface InputInvoice {
  kind: InputInvoiceKind;
  series: string;
  number: string;
  /** YYYY-MM-DD, ngày trên hóa đơn. */
  invoiceDate: string;
  /** Tên dùng trên sổ công nợ: trùng tên trên phiếu nhập kho. */
  supplier: string;
  /** Tên người bán in trên hóa đơn, chỉ ghi khi khác `supplier`. */
  sellerName: string;
  taxId: string;
  net: number;
  tax: number;
  total: number;
  /** Một hóa đơn có thể có nhiều thuế suất. */
  taxes: TaxLine[];
  deductible: boolean;
  poId: string;
  poCode: string;
  receipts: ReceiptLink[];
  /** Chênh lệch tiền hàng đã ghi sổ trên chính chứng từ này (dương: hóa đơn cao hơn phiếu nhập). */
  difference: number;
  differenceAccount: string;
  /** Hạn trả tiền, trống nếu không có. */
  dueDate: string;
  /** Ngày giao hàng, hoàn thành dịch vụ khi khác ngày hóa đơn (để xét thuế suất 8%). */
  deliveryDate: string;
  costs: CostLine[];
  /** Chưa ghi sổ, chờ sửa phiếu nhập. */
  waiting: boolean;
  cancelled: boolean;
}

export interface StoredInputInvoice {
  id: string;
  code: string;
  entity: CompanyEntity;
  status: string;
  /** Ngày hạch toán YYYY-MM-DD. */
  entryDate: string;
  /** Có bút toán (chứng từ tổng hợp), khác với bản chỉ để theo dõi. */
  journal: boolean;
  note: string;
  invoice: InputInvoice;
  lines: StoredJournalLine[];
  doc: StoredJournalDoc;
}

// ---------------------------------------------------------------------------
// Chuẩn hóa
// ---------------------------------------------------------------------------

function str(value: unknown, max = 300): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : typeof value === 'number' ? String(value) : '';
}

function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function day(value: unknown): string {
  const text = str(value, 10);
  return isIsoDate(text) ? text : '';
}

const fmt = (n: number) => n.toLocaleString('vi-VN');

/** 13 số viết liền thành 0101234567-001. */
export function normalizeTaxId(raw: string): string {
  const text = raw.replace(/[\s.]/g, '');
  const digits = text.replace(/-/g, '');
  return /^\d{13}$/.test(digits) ? `${digits.slice(0, 10)}-${digits.slice(10)}` : text;
}

/** Bỏ dấu cách, viết hoa, bỏ số mẫu đứng trước (1C26TAA và C26TAA là một ký hiệu). */
export function normalizeSeries(raw: string): string {
  const text = raw.replace(/\s+/g, '').toUpperCase();
  return /^[1-9][CK]\d{2}[A-Z][A-Z0-9]{2}$/.test(text) ? text.slice(1) : text;
}

/** 00000123 và 123 là một số. */
export function normalizeNumber(raw: string): string {
  const text = raw.replace(/\s+/g, '').toUpperCase();
  return text.replace(/^0+(?=.)/, '');
}

export function invoiceKey(invoice: Pick<InputInvoice, 'kind' | 'taxId' | 'series' | 'number'>): string {
  return invoice.kind === 'IMPORT'
    ? `TKHQ|${normalizeNumber(invoice.number)}`
    : `${normalizeTaxId(invoice.taxId)}|${normalizeSeries(invoice.series)}|${normalizeNumber(invoice.number)}`;
}

/** "C26TAA số 123", hoặc "tờ khai hải quan 105…". */
export function invoiceLabel(invoice: Pick<InputInvoice, 'kind' | 'series' | 'number'>): string {
  return invoice.kind === 'IMPORT' ? `tờ khai hải quan ${invoice.number}` : `${invoice.series} số ${invoice.number}`;
}

export function computedTax(net: number, rate: TaxRate): number {
  return Math.round((num(net) * RATE_PERCENT[rate]) / 100);
}

export function taxTotals(taxes: readonly TaxLine[]): { net: number; tax: number; total: number } {
  const net = taxes.reduce((s, t) => s + num(t.net), 0);
  const tax = taxes.reduce((s, t) => s + num(t.tax), 0);
  return { net, tax, total: net + tax };
}

// ---------------------------------------------------------------------------
// Đọc bản lưu
// ---------------------------------------------------------------------------

function readHead(raw: unknown): InputInvoice | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const list = (value: unknown, max: number) =>
    (Array.isArray(value) ? value.slice(0, max) : []).filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === 'object');
  const kind = (['GOODS', 'SERVICE', 'ASSET', 'IMPORT'] as const).find((k) => k === r.kind) || 'SERVICE';
  const taxes = list(r.taxes, 10).map((t) => ({
    rate: TAX_RATES.includes(t.rate as TaxRate) ? (t.rate as TaxRate) : ('10%' as TaxRate),
    net: num(t.net),
    tax: num(t.tax)
  }));
  const totals = taxTotals(taxes);
  return {
    kind,
    series: normalizeSeries(str(r.series, 20)),
    number: normalizeNumber(str(r.number, 30)),
    invoiceDate: day(r.invoiceDate),
    supplier: str(r.supplier),
    sellerName: str(r.sellerName),
    taxId: normalizeTaxId(str(r.taxId, 20)),
    net: taxes.length ? totals.net : num(r.net),
    tax: taxes.length ? totals.tax : num(r.tax),
    total: taxes.length ? totals.total : num(r.total),
    taxes,
    deductible: r.deductible !== false,
    poId: str(r.poId, 120),
    poCode: str(r.poCode, 64),
    receipts: list(r.receipts, 100)
      .map((x) => ({ id: str(x.id, 120), code: str(x.code, 64), amount: num(x.amount) }))
      .filter((x) => x.id),
    difference: num(r.difference),
    differenceAccount: str(r.differenceAccount, 20),
    dueDate: day(r.dueDate),
    deliveryDate: day(r.deliveryDate),
    costs: list(r.costs, MAX_JOURNAL_LINES).map((c) => ({
      account: str(c.account, 20),
      amount: num(c.amount),
      contractCode: str(c.contractCode, 64),
      note: str(c.note, 500)
    })),
    waiting: r.waiting === true,
    cancelled: r.cancelled === true
  };
}

/**
 * Hóa đơn đầu vào trong sổ, mới nhất trước. Bản chờ sửa phiếu nhập mà hóa đơn đó đã được ghi sổ thì bỏ qua,
 * nên ghi sổ xong không phải xóa bản chờ.
 */
export function readInputInvoices(entries: readonly StoredJournalDoc[], entity?: CompanyEntity): StoredInputInvoice[] {
  const all: StoredInputInvoice[] = [];
  for (const entry of entries) {
    const journal = entry.kind === 'GENERAL_JOURNAL' && entry.purpose === INPUT_INVOICE_PURPOSE;
    if (!journal && entry.kind !== INPUT_INVOICE_KIND) continue;
    if (entity && asCompanyEntity(entry.entity) !== entity) continue;
    const invoice = readHead((entry as { inputInvoice?: unknown }).inputInvoice);
    if (!invoice) continue;
    all.push({
      id: entry.id || '',
      code: str(entry.code, 64) || str(entry.entryCode, 64),
      entity: asCompanyEntity(entry.entity),
      status: entry.status || '',
      entryDate: entryDateIso(entry) || '',
      journal,
      note: str(entry.note, 2000),
      invoice,
      lines: journal ? parseJournalLines(entry.lines) : [],
      doc: entry
    });
  }
  const booked = new Set(all.filter((x) => x.journal && x.status !== 'REJECTED').map((x) => invoiceKey(x.invoice)));
  return all
    .filter((x) => x.journal || !booked.has(invoiceKey(x.invoice)))
    .sort((a, b) => b.entryDate.localeCompare(a.entryDate) || b.code.localeCompare(a.code, 'vi'));
}

/** Còn hiệu lực: chưa bị từ chối, chưa bỏ. Gồm cả bản chờ duyệt và chờ sửa phiếu nhập. */
export function isLiveInvoice(item: StoredInputInvoice): boolean {
  return item.status !== 'REJECTED' && !item.invoice.cancelled;
}

/** Hóa đơn đã nhập thật (không tính bản chờ sửa phiếu nhập). */
export function isEnteredInvoice(item: StoredInputInvoice): boolean {
  return isLiveInvoice(item) && !item.invoice.waiting;
}

/** Hóa đơn còn hiệu lực trùng người bán, ký hiệu, số. Xét mọi pháp nhân: một hóa đơn chỉ bán cho một công ty. */
export function findDuplicate(
  entries: readonly StoredJournalDoc[],
  invoice: Pick<InputInvoice, 'kind' | 'taxId' | 'series' | 'number'>,
  exceptId = ''
): StoredInputInvoice | undefined {
  const key = invoiceKey(invoice);
  return readInputInvoices(entries).find((item) => item.id !== exceptId && isLiveInvoice(item) && invoiceKey(item.invoice) === key);
}

/** Mã số thuế đã dùng cho một tên khác: nhập tiếp sẽ tách công nợ của một người bán thành hai. */
export function nameUsedForTaxId(invoices: readonly StoredInputInvoice[], taxId: string, supplier: string): string {
  const id = normalizeTaxId(taxId);
  if (!id || !supplier.trim()) return '';
  const same = invoices.filter((item) => isLiveInvoice(item) && item.invoice.kind !== 'IMPORT' && item.invoice.taxId === id);
  if (!same.length || same.some((item) => partnerKey(item.invoice.supplier) === partnerKey(supplier))) return '';
  return same[0].invoice.supplier;
}

// ---------------------------------------------------------------------------
// Phiếu nhập mua và phần đã có hóa đơn
// ---------------------------------------------------------------------------

export interface PurchaseReceipt {
  id: string;
  code: string;
  date: string;
  entity: CompanyEntity;
  supplier: string;
  poId: string;
  poCode: string;
  counterAccount: string;
  refNo: string;
  /** Tiền hàng chưa thuế. */
  total: number;
}

/** Phiếu nhập mục đích mua hàng, từ tài liệu kho `kind: VOUCHER`. */
export function purchaseReceipts(docs: readonly Record<string, unknown>[]): PurchaseReceipt[] {
  return docs
    .filter((d) => d.kind === 'VOUCHER' && d.type === 'NHAP' && d.purpose === 'MUA_HANG')
    .map((d) => {
      const lines = (Array.isArray(d.lines) ? d.lines : []) as Array<Record<string, unknown>>;
      return {
        id: str(d.id, 120),
        code: str(d.code, 64),
        date: day(d.date),
        entity: asCompanyEntity(str(d.entity, 10)),
        supplier: str(d.partner),
        poId: str(d.poId, 120),
        poCode: str(d.poCode, 64),
        counterAccount: str(d.counterAccount, 20) || PAYABLE_ACCOUNT,
        refNo: str(d.refNo, 100),
        total: d.totalAmount !== undefined ? num(d.totalAmount) : lines.reduce((s, l) => s + num(l?.amount), 0)
      };
    })
    .filter((r) => r.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.code.localeCompare(a.code, 'vi'));
}

/** Phiếu nhập mua bằng tiền tạm ứng: kho ghi Có 141 nên thuế không vào công nợ nhà cung cấp. */
export function paidByAdvance(receipt: Pick<PurchaseReceipt, 'counterAccount'>): boolean {
  return receipt.counterAccount.startsWith('141');
}

/** Tiền hàng đã có hóa đơn của từng phiếu nhập. */
export function receiptCoverage(invoices: readonly StoredInputInvoice[], exceptId = ''): Map<string, number> {
  const covered = new Map<string, number>();
  for (const item of invoices) {
    if (!isEnteredInvoice(item) || item.id === exceptId) continue;
    for (const link of item.invoice.receipts) covered.set(link.id, (covered.get(link.id) || 0) + link.amount);
  }
  return covered;
}

/** Id các phiếu kho đã nằm trên sổ cái: chứng từ kho tự sinh, hoặc chứng từ thật có tham chiếu dòng thẻ kho. */
export function bookedReceiptIds(entries: readonly StoredJournalDoc[]): Set<string> {
  const ids = new Set<string>();
  for (const entry of entries) {
    if (entry.status !== 'APPROVED' || entry.kind !== 'GENERAL_JOURNAL') continue;
    if (entry.id?.startsWith('stk-')) ids.add(entry.id.slice(4));
    for (const line of parseJournalLines(entry.lines)) {
      const move = /^mv-(.+)-\d+[a-z]*$/i.exec(line.ref || '');
      if (move) ids.add(move[1]);
    }
  }
  return ids;
}

/** Chênh lệch tiền hàng đã ghi sổ của hóa đơn: trên chính hóa đơn và ở chứng từ ghi sau. Dương: hóa đơn cao hơn phiếu nhập. */
export function postedDifference(item: StoredInputInvoice, entries: readonly StoredJournalDoc[]): number {
  let total = item.invoice.difference;
  for (const entry of entries) {
    if (entry.purpose !== INPUT_INVOICE_DIFF_PURPOSE || entry.sourceRef !== item.id || entry.status === 'REJECTED') continue;
    for (const line of parseJournalLines(entry.lines)) {
      total += (line.creditAccount?.startsWith(PAYABLE_ACCOUNT) ? 1 : -1) * num(line.amount);
    }
  }
  return total;
}

/** Tiền hàng trên hóa đơn chưa có phiếu nhập (hàng chưa về hoặc chưa gắn). Chỉ hóa đơn hàng nhập kho. */
export function openGoods(item: StoredInputInvoice, entries: readonly StoredJournalDoc[]): number {
  if (item.invoice.kind !== 'GOODS') return 0;
  return item.invoice.net - item.invoice.receipts.reduce((s, r) => s + r.amount, 0) - postedDifference(item, entries);
}

// ---------------------------------------------------------------------------
// Lập hóa đơn
// ---------------------------------------------------------------------------

/** WAIT: chưa ghi, chờ sửa phiếu nhập. POST: ghi chênh lệch. PARTIAL: phần còn lại có phiếu nhập hoặc hóa đơn khác. */
export type DifferenceChoice = '' | 'WAIT' | 'POST' | 'PARTIAL';

export interface InputInvoiceDraft {
  kind: InputInvoiceKind;
  entryDate: string;
  invoiceDate: string;
  series: string;
  number: string;
  supplier: string;
  sellerName: string;
  taxId: string;
  taxes: TaxLine[];
  costs: CostLine[];
  deductible: boolean;
  /** TK nhận phần thuế không được khấu trừ của hàng nhập kho, nhập khẩu. */
  taxCostAccount: string;
  poId: string;
  poCode: string;
  receiptIds: string[];
  difference: DifferenceChoice;
  differenceAccount: string;
  dueDate: string;
  deliveryDate: string;
  note: string;
}

export function blankDraft(todayIso: string, kind: InputInvoiceKind = 'GOODS'): InputInvoiceDraft {
  return {
    kind,
    entryDate: todayIso,
    invoiceDate: todayIso,
    series: '',
    number: '',
    supplier: '',
    sellerName: '',
    taxId: '',
    taxes: [{ rate: '10%', net: 0, tax: 0 }],
    costs: [{ account: '', amount: 0, contractCode: '', note: '' }],
    deductible: true,
    taxCostAccount: DEFAULT_DIFFERENCE_ACCOUNT,
    poId: '',
    poCode: '',
    receiptIds: [],
    difference: '',
    differenceAccount: DEFAULT_DIFFERENCE_ACCOUNT,
    dueDate: '',
    deliveryDate: '',
    note: ''
  };
}

/** Mở lại hóa đơn đang chờ sửa phiếu nhập hoặc đã bị từ chối để nhập tiếp. */
export function draftFromInvoice(item: StoredInputInvoice): InputInvoiceDraft {
  const inv = item.invoice;
  const base = blankDraft(item.entryDate, inv.kind);
  return {
    ...base,
    invoiceDate: inv.invoiceDate,
    series: inv.series,
    number: inv.number,
    supplier: inv.supplier,
    sellerName: inv.sellerName,
    taxId: inv.taxId,
    taxes: inv.taxes.length ? inv.taxes.map((t) => ({ ...t })) : base.taxes,
    costs: inv.costs.length ? inv.costs.map((c) => ({ ...c })) : base.costs,
    deductible: inv.deductible,
    poId: inv.poId,
    poCode: inv.poCode,
    receiptIds: inv.receipts.map((r) => r.id),
    differenceAccount: inv.differenceAccount || DEFAULT_DIFFERENCE_ACCOUNT,
    dueDate: inv.dueDate,
    deliveryDate: inv.deliveryDate
  };
}

/** TK được chọn cho hóa đơn dịch vụ, chi phí. Hàng nhập kho (151 đến 156) ghi bằng phiếu nhập. */
const SERVICE_PREFIXES = ['154', '241', '242', '335', '352', '353', '1388', '62', '632', '635', '64', '811'];
const ASSET_PREFIXES = ['211', '213', '217', '2411'];

export function costAccountAllowed(kind: InputInvoiceKind, code: string): boolean {
  const list = kind === 'ASSET' ? ASSET_PREFIXES : SERVICE_PREFIXES;
  return list.some((prefix) => code.startsWith(prefix));
}

/** TK nhận chênh lệch tiền hàng, thuế không khấu trừ của hàng nhập: không phải tiền, công nợ, thuế. */
export function differenceAccountAllowed(code: string): boolean {
  return ['151', '152', '153', '154', '155', '156', '242', '62', '632', '64', '711', '811'].some((prefix) => code.startsWith(prefix));
}

const TAX_ID = /^\d{10}(-\d{3})?$/;
/** Hộ, cá nhân kinh doanh dùng số định danh 12 số thay mã số thuế (từ 01/07/2025); chỉ có hóa đơn bán hàng, không có thuế. */
const PERSONAL_ID = /^\d{12}$/;

export interface PlanContext {
  entries: readonly StoredJournalDoc[];
  entity: CompanyEntity;
  todayIso: string;
  receipts: readonly PurchaseReceipt[];
  /** TK đang mở theo ngày hạch toán. */
  knownAccount: (code: string) => boolean;
  /** Đang nhập tiếp bản này thì không tính là trùng với chính nó. */
  editingId?: string;
}

export interface GoodsMatch {
  /** Tiền hàng các phiếu nhập đã chọn chưa có hóa đơn. */
  receiptTotal: number;
  /** Tiền hàng trên hóa đơn trừ tiền hàng trên phiếu nhập. */
  difference: number;
}

export function matchGoods(net: number, chosen: readonly PurchaseReceipt[], coverage: ReadonlyMap<string, number>): GoodsMatch {
  const receiptTotal = chosen.reduce((s, r) => s + r.total - (coverage.get(r.id) || 0), 0);
  return { receiptTotal, difference: num(net) - receiptTotal };
}

/** Chia tiền hàng của hóa đơn cho từng phiếu nhập theo thứ tự ngày, không quá phần chưa có hóa đơn. */
export function allocateReceipts(net: number, chosen: readonly PurchaseReceipt[], coverage: ReadonlyMap<string, number>): ReceiptLink[] {
  let left = num(net);
  return [...chosen]
    .sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code, 'vi'))
    .map((receipt) => {
      const amount = Math.min(Math.max(0, left), Math.max(0, receipt.total - (coverage.get(receipt.id) || 0)));
      left -= amount;
      return { id: receipt.id, code: receipt.code, amount };
    });
}

function headIssue(draft: InputInvoiceDraft, ctx: PlanContext): string {
  const importing = draft.kind === 'IMPORT';
  if (!isIsoDate(draft.invoiceDate)) return importing ? 'Chọn ngày tờ khai hải quan.' : 'Chọn ngày hóa đơn.';
  if (draft.invoiceDate > ctx.todayIso) return 'Ngày hóa đơn không được sau hôm nay.';
  if (!isIsoDate(draft.entryDate)) return 'Chọn ngày hạch toán.';
  if (draft.entryDate < draft.invoiceDate) return 'Ngày hạch toán không được trước ngày hóa đơn.';
  if (!draft.supplier.trim()) return 'Nhập tên nhà cung cấp.';
  const number = normalizeNumber(draft.number);
  if (importing) {
    if (!/^\d{6,15}$/.test(number)) return 'Nhập số tờ khai hải quan (chỉ gồm chữ số).';
  } else {
    const taxId = normalizeTaxId(draft.taxId);
    const personal = PERSONAL_ID.test(taxId) && draft.taxes.every((t) => t.rate === 'KKKNT');
    if (!TAX_ID.test(taxId) && !personal) {
      return PERSONAL_ID.test(taxId)
        ? 'Số 12 chữ số là số định danh của hộ, cá nhân kinh doanh: chỉ dùng cho hóa đơn bán hàng không có thuế.'
        : 'Mã số thuế người bán gồm 10 số, hoặc 13 số với chi nhánh (0101234567-001).';
    }
    if (!/^[A-Z0-9/-]{2,20}$/.test(normalizeSeries(draft.series))) return 'Nhập ký hiệu hóa đơn, ví dụ C26TAA.';
    if (!/^[1-9]\d{0,11}$/.test(number)) return 'Số hóa đơn chỉ gồm chữ số và lớn hơn 0.';
  }
  if (draft.dueDate && !isIsoDate(draft.dueDate)) return 'Hạn trả không hợp lệ.';
  if (draft.dueDate && draft.dueDate < draft.invoiceDate) return 'Hạn trả không được trước ngày hóa đơn.';
  return '';
}

function taxIssue(draft: InputInvoiceDraft): string {
  if (!draft.taxes.length) return 'Nhập tiền hàng và thuế suất.';
  const seen = new Set<TaxRate>();
  for (const line of draft.taxes) {
    const name = INPUT_RATE_LABELS[line.rate];
    if (!name) return 'Chọn thuế suất.';
    if (seen.has(line.rate)) return `Thuế suất ${name} bị lặp. Gộp thành một dòng.`;
    seen.add(line.rate);
    if (!(num(line.net) > 0)) return `Nhập tiền hàng chưa thuế của mức ${name}.`;
    if (num(line.tax) < 0) return 'Tiền thuế không được âm.';
    if (line.rate === '8%' && !mayUseReducedRate({ issueDate: draft.invoiceDate, deliveryDate: draft.deliveryDate })) {
      return 'Hóa đơn lập từ 01/01/2027 dùng thuế suất 10%. Nếu hàng đã giao hoặc dịch vụ đã xong trong năm 2026, ghi ngày giao hàng, hoàn thành.';
    }
    const right = computedTax(line.net, line.rate);
    const gap = num(line.tax) - right;
    if (RATE_PERCENT[line.rate] === 0 ? num(line.tax) !== 0 : Math.abs(gap) > MAX_TAX_ROUNDING) {
      return RATE_PERCENT[line.rate] === 0
        ? `Mức ${name} không có tiền thuế.`
        : `Tiền thuế mức ${name} tính ra ${fmt(right)} đ, đang nhập ${fmt(num(line.tax))} đ. Chỉ sửa được phần làm tròn tối đa ${MAX_TAX_ROUNDING} đ.`;
    }
  }
  return '';
}

/** Cộng thuế không được khấu trừ vào từng dòng chi phí theo tỷ lệ, phần lẻ vào dòng cuối. */
function spreadTax(costs: readonly CostLine[], tax: number): number[] {
  const net = costs.reduce((s, c) => s + num(c.amount), 0);
  let left = tax;
  return costs.map((c, i) => {
    const share = i === costs.length - 1 ? left : Math.floor((tax * num(c.amount)) / net);
    left -= share;
    return num(c.amount) + share;
  });
}

export type InvoicePlan =
  | { ok: false; error: string }
  | { ok: true; invoice: InputInvoice; lines: StoredJournalLine[]; /** Lời nhắc, không chặn. */ notices: string[] };

/** Kiểm tra và dựng bút toán. Mọi chặn nằm ở đây, giao diện chỉ hiện câu báo. */
export function planInputInvoice(draft: InputInvoiceDraft, ctx: PlanContext): InvoicePlan {
  const fail = (error: string): InvoicePlan => ({ ok: false, error });
  const issue = headIssue(draft, ctx) || taxIssue(draft);
  if (issue) return fail(issue);
  const series = draft.kind === 'IMPORT' ? '' : normalizeSeries(draft.series);
  const number = normalizeNumber(draft.number);
  const taxId = draft.kind === 'IMPORT' ? '' : normalizeTaxId(draft.taxId);
  const duplicate = findDuplicate(ctx.entries, { kind: draft.kind, taxId, series, number }, ctx.editingId);
  if (duplicate) {
    const where = duplicate.entity === ctx.entity ? '' : ` ở pháp nhân ${duplicate.entity}`;
    return fail(
      duplicate.invoice.waiting
        ? `Hóa đơn ${invoiceLabel(duplicate.invoice)} đang chờ sửa phiếu nhập${where}. Mở lại từ danh sách để nhập tiếp.`
        : `Hóa đơn ${invoiceLabel(duplicate.invoice)} của người bán này đã nhập${where}, hạch toán ngày ${viFromIso(duplicate.entryDate)}. Không nhập hai lần.`
    );
  }
  const totals = taxTotals(draft.taxes);
  const taxes = draft.taxes.map((t) => ({ rate: t.rate, net: num(t.net), tax: num(t.tax) }));
  const notices: string[] = [];
  const lines: StoredJournalLine[] = [];
  let supplier = draft.supplier.trim();
  let receipts: ReceiptLink[] = [];
  let difference = 0;
  let waiting = false;
  const label = invoiceLabel({ kind: draft.kind, series, number });
  const coverage = receiptCoverage(readInputInvoices(ctx.entries, ctx.entity), ctx.editingId);
  const chosen = ctx.receipts.filter((r) => draft.receiptIds.includes(r.id));

  if (draft.kind === 'GOODS' || draft.kind === 'IMPORT') {
    if (chosen.length !== new Set(draft.receiptIds).size) return fail('Có phiếu nhập không còn trong kho. Chọn lại phiếu nhập.');
    if (chosen.some(paidByAdvance)) return fail('Phiếu nhập mua bằng tiền tạm ứng (Có 141): thuế ghi khi quyết toán tạm ứng, không ghi vào công nợ nhà cung cấp.');
    const names = new Map(chosen.filter((r) => r.supplier).map((r) => [partnerKey(r.supplier), r.supplier]));
    if (names.size > 1) return fail(`Các phiếu nhập đã chọn của nhiều nhà cung cấp: ${[...names.values()].join(', ')}.`);
    const [receiptName] = names.values();
    if (receiptName && partnerKey(receiptName) !== partnerKey(supplier)) {
      return fail(`Phiếu nhập ghi nhà cung cấp "${receiptName}". Dùng đúng tên này để công nợ không bị tách đôi; tên trên hóa đơn ghi ở ô riêng.`);
    }
    if (receiptName) supplier = receiptName;
    if (chosen.some((r) => !r.supplier)) notices.push('Phiếu nhập chưa ghi nhà cung cấp nên tiền hàng đang nằm ở công nợ chưa rõ tên.');
    const booked = chosen.length ? bookedReceiptIds(ctx.entries) : new Set<string>();
    const missing = chosen.filter((r) => !booked.has(r.id));
    if (missing.length) notices.push(`Tiền hàng của phiếu nhập ${missing.map((r) => r.code).join(', ')} chưa có trên sổ cái. Kiểm tra mục kho lên sổ.`);
  }

  if (draft.kind === 'GOODS') {
    receipts = allocateReceipts(totals.net, chosen, coverage);
    const match = matchGoods(totals.net, chosen, coverage);
    if (chosen.length && match.difference) {
      if (match.receiptTotal <= 0) return fail('Các phiếu nhập đã chọn đã có đủ hóa đơn. Bỏ chọn phiếu nhập, hoặc kiểm tra hóa đơn nhập trước đó.');
      const text = `Tiền hàng trên hóa đơn ${fmt(totals.net)} đ, trên phiếu nhập ${fmt(match.receiptTotal)} đ, lệch ${fmt(Math.abs(match.difference))} đ`;
      if (!draft.difference) return fail(`${text}. Chọn cách xử lý phần lệch.`);
      if (draft.difference === 'WAIT') waiting = true;
      if (draft.difference === 'POST') {
        const account = draft.differenceAccount.trim();
        if (!differenceAccountAllowed(account) || !ctx.knownAccount(account)) return fail('Chọn tài khoản ghi chênh lệch tiền hàng (thường là 632).');
        difference = match.difference;
        receipts = chosen.map((r) => ({ id: r.id, code: r.code, amount: r.total - (coverage.get(r.id) || 0) }));
        lines.push({
          debitAccount: difference > 0 ? account : PAYABLE_ACCOUNT,
          creditAccount: difference > 0 ? PAYABLE_ACCOUNT : account,
          amount: Math.abs(difference),
          partner: supplier,
          note: `Chênh lệch tiền hàng hóa đơn ${label} so với phiếu nhập ${chosen.map((r) => r.code).join(', ')}`
        });
      }
    }
  } else if (draft.kind === 'IMPORT') {
    receipts = chosen.map((r) => ({ id: r.id, code: r.code, amount: r.total - (coverage.get(r.id) || 0) }));
    if (!(totals.tax > 0)) return fail('Tờ khai không có thuế GTGT thì không cần ghi ở đây.');
  }

  let costs: CostLine[] = [];
  if (draft.kind === 'SERVICE' || draft.kind === 'ASSET') {
    costs = draft.costs
      .filter((c) => c.account || num(c.amount))
      .map((c) => ({ account: c.account.trim(), amount: num(c.amount), contractCode: c.contractCode.trim().slice(0, 64), note: c.note.trim().slice(0, 500) }));
    if (!costs.length) return fail(draft.kind === 'ASSET' ? 'Chọn tài khoản nguyên giá.' : 'Chọn tài khoản chi phí.');
    for (let i = 0; i < costs.length; i += 1) {
      const c = costs[i];
      if (!c.account || !ctx.knownAccount(c.account)) return fail(`Dòng ${i + 1}: chọn tài khoản có trong hệ thống tài khoản.`);
      if (!costAccountAllowed(draft.kind, c.account)) {
        return fail(
          /^15[1-6]/.test(c.account) && !c.account.startsWith('154')
            ? `Dòng ${i + 1}: hàng nhập kho ghi bằng phiếu nhập, chọn loại hóa đơn Hàng nhập kho.`
            : `Dòng ${i + 1}: tài khoản ${c.account} không dùng cho hóa đơn ${INPUT_KIND_LABELS[draft.kind].toLowerCase()}.`
        );
      }
      if (!(c.amount > 0)) return fail(`Dòng ${i + 1}: số tiền phải lớn hơn 0.`);
    }
    const sum = costs.reduce((s, c) => s + c.amount, 0);
    if (sum !== totals.net) return fail(`Tổng các dòng ${fmt(sum)} đ phải bằng tiền hàng chưa thuế ${fmt(totals.net)} đ.`);
    const amounts = draft.deductible ? costs.map((c) => c.amount) : spreadTax(costs, totals.tax);
    costs.forEach((c, i) =>
      lines.push({
        debitAccount: c.account,
        creditAccount: PAYABLE_ACCOUNT,
        amount: amounts[i],
        partner: supplier,
        contractCode: c.contractCode,
        note: `${c.note || draft.note.trim() || INPUT_KIND_LABELS[draft.kind]} theo hóa đơn ${label}${!draft.deductible && totals.tax ? ', gồm thuế GTGT không được khấu trừ' : ''}`
      })
    );
  }

  const taxOnly = draft.kind === 'GOODS' || draft.kind === 'IMPORT';
  if (totals.tax > 0 && (draft.deductible || taxOnly)) {
    const credit = draft.kind === 'IMPORT' ? IMPORT_VAT_ACCOUNT : PAYABLE_ACCOUNT;
    const debit = draft.deductible ? (draft.kind === 'ASSET' ? '1332' : '1331') : draft.taxCostAccount.trim();
    if (!ctx.knownAccount(debit) || (!draft.deductible && !differenceAccountAllowed(debit))) return fail('Chọn tài khoản nhận phần thuế không được khấu trừ.');
    if (!ctx.knownAccount(credit)) return fail(`Tài khoản ${credit} đang ngừng theo dõi. Kế toán trưởng bấm Dùng lại ở Hệ thống tài khoản.`);
    lines.push({
      debitAccount: debit,
      creditAccount: credit,
      amount: totals.tax,
      partner: supplier,
      note: `Thuế GTGT ${draft.deductible ? '' : 'không được khấu trừ '}theo ${draft.kind === 'IMPORT' ? label : `hóa đơn ${label}`}`
    });
  }

  if (!waiting && lines.length) {
    const error = validateJournalLines(lines, ctx.knownAccount);
    if (error) return fail(error);
  }
  return {
    ok: true,
    notices,
    lines: waiting ? [] : lines,
    invoice: {
      kind: draft.kind,
      series,
      number,
      invoiceDate: draft.invoiceDate,
      supplier,
      sellerName: partnerKey(draft.sellerName) === partnerKey(supplier) ? '' : draft.sellerName.trim().slice(0, 300),
      taxId,
      ...totals,
      taxes,
      deductible: draft.deductible,
      poId: taxOnly ? draft.poId : '',
      poCode: taxOnly ? draft.poCode : '',
      receipts,
      difference,
      differenceAccount: difference ? draft.differenceAccount.trim() : '',
      dueDate: draft.dueDate,
      deliveryDate: draft.deliveryDate,
      costs,
      waiting,
      cancelled: false
    }
  };
}

// ---------------------------------------------------------------------------
// Bản ghi lưu
// ---------------------------------------------------------------------------

/** Id cố định theo hóa đơn: hai người cùng lưu thì ghi vào một chứng từ. Bản trước bị từ chối thì thêm số thứ tự. */
export function freeDocId(entries: readonly { id?: string }[], base: string): string {
  const used = new Set(entries.map((entry) => entry.id || ''));
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

function docBase(entity: CompanyEntity, invoice: InputInvoice): string {
  const safe = (text: string) => text.replace(/[^A-Za-z0-9]/g, '');
  return invoice.kind === 'IMPORT'
    ? `${entity}-TKHQ-${safe(invoice.number)}`
    : `${entity}-${safe(invoice.taxId)}-${safe(invoice.series)}-${safe(invoice.number)}`;
}

export function inputInvoicePayload(input: {
  entries: readonly StoredJournalDoc[];
  entity: CompanyEntity;
  entryDate: string;
  note: string;
  invoice: InputInvoice;
  lines: readonly StoredJournalLine[];
  preparedBy: string;
  editingId?: string;
}): { id: string } & Record<string, unknown> {
  const { invoice, entity, entries } = input;
  const seller = invoice.sellerName || invoice.supplier;
  const note = input.note.trim() || `${INPUT_KIND_LABELS[invoice.kind]} theo ${invoice.kind === 'IMPORT' ? '' : 'hóa đơn '}${invoiceLabel(invoice)} ngày ${viFromIso(invoice.invoiceDate)}, ${seller}`;
  const base = journalPayload({
    entity,
    date: input.entryDate,
    note,
    lines: input.lines,
    purpose: INPUT_INVOICE_PURPOSE,
    sourceRef: invoice.receipts.map((r) => r.code || r.id).join(', ') || invoice.poCode,
    preparedBy: input.preparedBy
  });
  const code = `HDV-${invoice.kind === 'IMPORT' ? 'TKHQ' : invoice.series}-${invoice.number}`.slice(0, 64);
  const journal = input.lines.length > 0;
  // Bản đang theo dõi (chưa có bút toán) sửa tiếp thì giữ nguyên id.
  const editing = entries.find((entry) => entry.id === input.editingId && entry.kind === INPUT_INVOICE_KIND && entry.status !== 'REJECTED');
  const id = !journal && editing?.id ? editing.id : freeDocId(entries, `${journal ? 'gj-hdv' : 'hdv'}-${docBase(entity, invoice)}`);
  return {
    ...base,
    id,
    code,
    entryCode: code,
    ...(journal ? {} : { kind: INPUT_INVOICE_KIND }),
    inputInvoice: invoice
  };
}

/**
 * Gắn phiếu nhập về sau vào hóa đơn đã nhập. Phần lệch: để chờ phiếu, hóa đơn khác (PARTIAL) hoặc ghi sổ (POST).
 * Không chọn thêm phiếu nhập (`update` null): chỉ ghi phần còn lệch của hóa đơn đã có phiếu nhập, khi chứng từ chênh lệch
 * trước bị từ chối hoặc phần hàng còn lại không về nữa.
 */
export function planAttach(input: {
  item: StoredInputInvoice;
  entries: readonly StoredJournalDoc[];
  receipts: readonly PurchaseReceipt[];
  difference: DifferenceChoice;
  differenceAccount: string;
  entryDate: string;
  knownAccount: (code: string) => boolean;
  preparedBy: string;
}): { ok: false; error: string } | { ok: true; update: ({ id: string } & Record<string, unknown>) | null; journal: ({ id: string } & Record<string, unknown>) | null } {
  const { item, entries, receipts: chosen } = input;
  const fail = (error: string) => ({ ok: false as const, error });
  const remainderOnly = !chosen.length && item.invoice.receipts.length > 0 && input.difference === 'POST';
  if (!chosen.length && !remainderOnly) return fail('Chọn phiếu nhập.');
  if (chosen.some(paidByAdvance)) return fail('Phiếu nhập mua bằng tiền tạm ứng không thuộc công nợ nhà cung cấp.');
  const wrong = chosen.find((r) => r.supplier && partnerKey(r.supplier) !== partnerKey(item.invoice.supplier));
  if (wrong) return fail(`Phiếu nhập ${wrong.code} của "${wrong.supplier}", hóa đơn của "${item.invoice.supplier}".`);
  const open = openGoods(item, entries);
  const coverage = receiptCoverage(readInputInvoices(entries, item.entity));
  const match = matchGoods(open, chosen, coverage);
  let journal: ({ id: string } & Record<string, unknown>) | null = null;
  let links = allocateReceipts(open, chosen, coverage);
  if (match.difference) {
    if (input.difference === 'POST') {
      const account = input.differenceAccount.trim();
      if (!differenceAccountAllowed(account) || !input.knownAccount(account)) return fail('Chọn tài khoản ghi chênh lệch tiền hàng (thường là 632).');
      if (!isIsoDate(input.entryDate)) return fail('Chọn ngày hạch toán.');
      const up = match.difference > 0;
      links = chosen.map((r) => ({ id: r.id, code: r.code, amount: r.total - (coverage.get(r.id) || 0) }));
      const codes = [...item.invoice.receipts.map((r) => r.code || r.id), ...chosen.map((r) => r.code)];
      const note = `Chênh lệch tiền hàng hóa đơn ${invoiceLabel(item.invoice)} so với phiếu nhập ${[...new Set(codes)].join(', ')}`;
      journal = {
        ...journalPayload({
          entity: item.entity,
          date: input.entryDate,
          note,
          purpose: INPUT_INVOICE_DIFF_PURPOSE,
          sourceRef: item.id,
          preparedBy: input.preparedBy,
          lines: [{ debitAccount: up ? account : PAYABLE_ACCOUNT, creditAccount: up ? PAYABLE_ACCOUNT : account, amount: Math.abs(match.difference), partner: item.invoice.supplier, note }]
        }),
        id: freeDocId(entries, `${item.id.startsWith('gj-') ? '' : 'gj-'}${item.id}-cl`)
      };
    } else if (input.difference !== 'PARTIAL') {
      return fail(`Tiền hàng lệch ${fmt(Math.abs(match.difference))} đ. Chọn cách xử lý phần lệch.`);
    }
  }
  if (remainderOnly) return journal ? { ok: true, journal, update: null } : fail('Hóa đơn này không còn lệch tiền hàng.');
  const merged = new Map(item.invoice.receipts.map((r) => [r.id, { ...r }]));
  for (const link of links) merged.set(link.id, { ...link, amount: link.amount + (merged.get(link.id)?.amount || 0) });
  return {
    ok: true,
    journal,
    update: { ...(item.doc as Record<string, unknown>), id: item.id, inputInvoice: { ...item.invoice, receipts: [...merged.values()] } }
  };
}
