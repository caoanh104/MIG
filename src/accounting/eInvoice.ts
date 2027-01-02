/**
 * Hóa đơn giá trị gia tăng điện tử: PHẦN CHUẨN BỊ (chưa gửi cơ quan thuế).
 *
 * Căn cứ: Nghị định 123/2020/NĐ-CP (sửa đổi bởi Nghị định 70/2025/NĐ-CP), Thông tư 78/2021/TT-BTC (nay là Thông tư
 * 32/2025/TT-BTC), định dạng dữ liệu theo Quyết định 1450/QĐ-TCT (thành phần dữ liệu nghiệp vụ hóa đơn điện tử).
 *
 * Luồng: Đã lập (DRAFT) → Đã xuất file XML (EXPORTED) → Đã phát hành (ISSUED, nhập tay số hóa đơn / mã CQT từ phần mềm
 * của nhà cung cấp). Chưa có hợp đồng với nhà cung cấp hóa đơn nên không ký số, không truyền dữ liệu.
 *
 * Lưu trong `erp_finance_entries` (collection sẵn có) với `kind: E_INVOICE`, id `einv-…`; không phải chứng từ ghi sổ.
 * `status` giữ PENDING cho đến khi phát hành (APPROVED): rules hiện có chỉ cho Kế toán trưởng / Ban TGĐ đổi status.
 */
import { reducedVatAllowed } from '../../functions/src/vatRate';
import { voucherAmountInWords } from './amountInWords';
import type { CompanyEntity, DateRange } from './types';

export const E_INVOICE_KIND = 'E_INVOICE';
export const E_INVOICE_CONFIG_KIND = 'E_INVOICE_CONFIG';
export const REVENUE_PURPOSE = 'INVOICE';

export type InvoiceState = 'DRAFT' | 'EXPORTED' | 'ISSUED' | 'CANCELLED';
export type TaxRate = '0%' | '5%' | '8%' | '10%' | 'KCT' | 'KKKNT';

export const TAX_RATES: readonly TaxRate[] = ['10%', '8%', '5%', '0%', 'KCT', 'KKKNT'];
export const TAX_RATE_LABELS: Record<TaxRate, string> = {
  '10%': '10%',
  '8%': '8% (giảm thuế theo nghị quyết)',
  '5%': '5%',
  '0%': '0% (xuất khẩu)',
  KCT: 'Không chịu thuế',
  KKKNT: 'Không kê khai, nộp thuế'
};
export const STATE_LABELS: Record<InvoiceState, string> = {
  DRAFT: 'Đã lập',
  EXPORTED: 'Đã xuất file',
  ISSUED: 'Đã phát hành',
  CANCELLED: 'Đã hủy bản nháp'
};

/** Tính chất dòng theo QĐ 1450: 1 hàng hóa, dịch vụ; 2 khuyến mại; 3 chiết khấu thương mại; 4 ghi chú, diễn giải. */
export type LineNature = 1 | 2 | 3 | 4;

export interface InvoiceLine {
  nature: LineNature;
  code: string;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  /** Tiền chiết khấu của dòng (VNĐ). */
  discount: number;
  taxRate: TaxRate;
}

export interface InvoiceParty {
  name: string;
  taxId: string;
  address: string;
  phone?: string;
  email?: string;
  bankAccount?: string;
  bankName?: string;
  /** Người mua: họ tên người mua hàng (khi khác tên đơn vị). */
  buyerName?: string;
  /** Người mua là cá nhân: số định danh / CCCD (Nghị định 70/2025). */
  idNumber?: string;
  customerCode?: string;
}

export interface InvoiceSettings {
  /** Ký hiệu mẫu số (KHMSHDon): 1 = hóa đơn GTGT. */
  templateCode: string;
  /** Ký hiệu hóa đơn (KHHDon), 6 ký tự, ví dụ C26TMG. */
  series: string;
  /** Phiên bản định dạng XML (PBan). Kiểm lại với nhà cung cấp trước khi nạp. */
  formatVersion: string;
  /** MST tổ chức cung cấp giải pháp hóa đơn (MSTTCGP). Trống khi chưa có hợp đồng. */
  providerTaxId: string;
  /** Mã nhà cung cấp đã cắm (xem eInvoiceProvider.ts). Trống = chưa kết nối. */
  providerId: string;
}

export interface EInvoice {
  id: string;
  code: string;
  entity: CompanyEntity;
  state: InvoiceState;
  /** YYYY-MM-DD: ngày lập. */
  issueDate: string;
  templateCode: string;
  series: string;
  /** Số dự kiến khi xuất file; số thật nhập khi phát hành. 0 = chưa đánh số. */
  number: number;
  /** Mã của cơ quan thuế (hóa đơn có mã) do nhà cung cấp trả về. */
  taxAuthorityCode: string;
  lookupCode: string;
  issuedAt: string;
  seller: InvoiceParty;
  buyer: InvoiceParty;
  paymentMethod: string;
  currency: 'VND';
  lines: InvoiceLine[];
  contractId: string;
  contractCode: string;
  paymentRequestId: string;
  note: string;
  exportedAt: string;
  revenueJournalId: string;
  /** Hóa đơn cũ (ký hiệu, số, ngày) mà hóa đơn này điều chỉnh hoặc thay thế. Trống: hóa đơn thường. */
  originalInvoice?: string;
  /**
   * YYYY-MM-DD: ngày giao hàng / hoàn thành dịch vụ, kế toán tự ghi khi khác ngày lập. Trống: theo ngày lập.
   * Thuế suất theo thời điểm phải lập hóa đơn, nên hàng giao tới hết 31/12/2026 mà lập muộn vẫn được 8%.
   */
  deliveryDate?: string;
  /**
   * Chênh lệch làm tròn cộng vào tiền thuế (-1, 0 hoặc 1 đồng) để tổng thanh toán khớp đúng đề nghị thanh toán đã gồm thuế.
   * Sửa dòng hàng thì tính lại (withLines).
   */
  taxRounding?: number;
}

export interface RateTotal {
  rate: TaxRate;
  net: number;
  tax: number;
}

export interface InvoiceTotals {
  byRate: RateTotal[];
  net: number;
  tax: number;
  discount: number;
  total: number;
  totalInWords: string;
}

export const DEFAULT_SETTINGS = (entity: CompanyEntity, year: number): InvoiceSettings => ({
  templateCode: '1',
  // C: có mã của CQT; 2 số cuối năm; T: doanh nghiệp đăng ký với CQT; 2 chữ cuối tự đặt theo pháp nhân.
  series: `C${String(year).slice(-2)}T${entity === 'MIG' ? 'MG' : entity === 'MVN' ? 'MV' : 'MS'}`,
  formatVersion: '2.1.0',
  providerTaxId: '',
  providerId: ''
});

const RATE_VALUE: Record<TaxRate, number> = { '10%': 0.1, '8%': 0.08, '5%': 0.05, '0%': 0, KCT: 0, KKKNT: 0 };

export function lineAmount(line: Pick<InvoiceLine, 'quantity' | 'unitPrice' | 'discount' | 'nature'>): number {
  if (line.nature === 4) return 0;
  const gross = Math.round((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0));
  const value = gross - Math.round(Number(line.discount) || 0);
  // Dòng chiết khấu thương mại ghi giảm.
  return line.nature === 3 ? -Math.abs(value) : line.nature === 2 ? 0 : value;
}

function roundingOf(value: unknown): number {
  const x = Math.round(Number(value) || 0);
  return Math.abs(x) === 1 ? x : 0;
}

/** Tổng theo từng thuế suất; thuế tính trên tổng thành tiền của nhóm, làm tròn đồng. `taxRounding`: xem EInvoice. */
export function invoiceTotals(lines: readonly InvoiceLine[], taxRounding = 0): InvoiceTotals {
  const groups = new Map<TaxRate, number>();
  let discount = 0;
  for (const line of lines) {
    if (line.nature === 4) continue;
    groups.set(line.taxRate, (groups.get(line.taxRate) || 0) + lineAmount(line));
    discount += Math.round(Number(line.discount) || 0);
  }
  const byRate: RateTotal[] = TAX_RATES.filter((r) => groups.has(r)).map((rate) => {
    const net = groups.get(rate) || 0;
    return { rate, net, tax: Math.round(net * RATE_VALUE[rate]) };
  });
  const taxed = byRate.find((r) => r.tax > 0);
  if (taxed) taxed.tax += roundingOf(taxRounding);
  const net = byRate.reduce((s, r) => s + r.net, 0);
  const tax = byRate.reduce((s, r) => s + r.tax, 0);
  const total = net + tax;
  return { byRate, net, tax, discount, total, totalInWords: voucherAmountInWords(total, 'VND') };
}

/** Thuế suất theo ngày lập: 8% đã hết hiệu lực thì về 10%. */
export function taxRateOn(rate: TaxRate, issueDate: string): TaxRate {
  return rate === '8%' && !reducedVatAllowed(issueDate) ? '10%' : rate;
}

type RateBasis = Pick<EInvoice, 'issueDate' | 'originalInvoice' | 'deliveryDate'>;

/**
 * Được dùng 8%: lập hoặc giao hàng, hoàn thành tới hết 31/12/2026; hoặc điều chỉnh, thay thế cho hóa đơn cũ
 * (giữ thuế suất của hóa đơn cũ).
 */
export function mayUseReducedRate(invoice: RateBasis): boolean {
  return reducedVatAllowed(invoice.issueDate) || reducedVatAllowed(invoice.deliveryDate || '') || Boolean(invoice.originalInvoice?.trim());
}

/** Lời nhắc khi hóa đơn lập sau ngày giao hàng / hoàn thành. Chỉ nhắc, không chặn. */
export function lateInvoiceNotice(invoice: Pick<EInvoice, 'issueDate' | 'deliveryDate'>): string {
  return invoice.deliveryDate && invoice.deliveryDate < invoice.issueDate
    ? 'Hóa đơn lập muộn hơn ngày giao, hỏi kế toán trưởng trước khi phát hành.'
    : '';
}

/** Hóa đơn có dòng 8% mà ngày lập đã quá hạn áp dụng. */
export function hasExpiredRate(invoice: RateBasis & Pick<EInvoice, 'lines'>): boolean {
  return !mayUseReducedRate(invoice) && invoice.lines.some((line) => line.nature !== 4 && line.taxRate === '8%');
}

/**
 * Đổi ngày lập. Ký hiệu chứa năm lập nên sang năm khác thì ký hiệu đổi theo và số phải đánh lại,
 * nếu không hóa đơn không xuất được file mà màn hình không có chỗ sửa ký hiệu.
 */
export function withIssueDate(invoice: EInvoice, issueDate: string): EInvoice {
  const next = { ...invoice, issueDate };
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(issueDate) || !SERIES.test(invoice.series)) return next;
  const series = `${invoice.series.charAt(0)}${issueDate.slice(2, 4)}${invoice.series.slice(3)}`;
  return series === invoice.series ? next : { ...next, series, number: 0 };
}

/**
 * Sửa dòng hàng. Phần làm tròn tính lại theo số đề nghị thanh toán đã gồm thuế (`requested`): lệch đúng 1 đồng thì bù,
 * ví dụ khi kế toán chọn lại 8% cho hàng đã giao trong năm 2026; lệch hơn là số khác hẳn thì không bù.
 */
export function withLines(invoice: EInvoice, lines: InvoiceLine[], requested = 0): EInvoice {
  return { ...invoice, lines, taxRounding: requested > 0 ? roundingOf(Math.round(requested) - invoiceTotals(lines).total) : 0 };
}

export function withCurrentRates(invoice: EInvoice, requested = 0): EInvoice {
  return withLines(invoice, invoice.lines.map((line) => ({ ...line, taxRate: taxRateOn(line.taxRate, invoice.issueDate) })), requested);
}

const TAX_ID = /^\d{10}(-\d{3})?$/;
const SERIES = /^[CK]\d{2}[TDLMNBGHKCX][A-Z0-9]{2}$/;

/** Lỗi trước khi xuất file (null nếu đủ trường bắt buộc theo Điều 10 Nghị định 123/2020/NĐ-CP). */
export function validateInvoice(invoice: EInvoice): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(invoice.issueDate)) return 'Chọn ngày lập hóa đơn.';
  if (invoice.templateCode !== '1') return 'Ký hiệu mẫu số của hóa đơn GTGT là 1.';
  if (!SERIES.test(invoice.series)) return 'Ký hiệu hóa đơn gồm 6 ký tự, ví dụ C26TMG.';
  if (invoice.series.slice(1, 3) !== invoice.issueDate.slice(2, 4)) return 'Hai số trong ký hiệu phải là năm lập hóa đơn.';
  if (!invoice.seller.name.trim() || !invoice.seller.address.trim()) return 'Thiếu tên hoặc địa chỉ người bán.';
  if (!TAX_ID.test(invoice.seller.taxId.trim())) return 'Mã số thuế người bán không hợp lệ.';
  if (!invoice.buyer.name.trim() && !invoice.buyer.buyerName?.trim()) return 'Nhập tên người mua.';
  if (!invoice.buyer.address.trim()) return 'Nhập địa chỉ người mua.';
  if (invoice.buyer.taxId.trim() && !TAX_ID.test(invoice.buyer.taxId.trim())) {
    return 'Mã số thuế người mua gồm 10 số, hoặc 10 số kèm 3 số chi nhánh (0101234567-001).';
  }
  const items = invoice.lines.filter((l) => l.nature !== 4);
  if (!items.length) return 'Hóa đơn cần ít nhất một dòng hàng hóa, dịch vụ.';
  for (let i = 0; i < invoice.lines.length; i += 1) {
    const line = invoice.lines[i];
    if (!line.name.trim()) return `Dòng ${i + 1}: nhập tên hàng hóa, dịch vụ.`;
    if (line.nature === 4) continue;
    if (!line.unit.trim()) return `Dòng ${i + 1}: nhập đơn vị tính.`;
    if (!(line.quantity > 0)) return `Dòng ${i + 1}: số lượng phải lớn hơn 0.`;
    if (!(line.unitPrice >= 0) || !Number.isFinite(line.unitPrice)) return `Dòng ${i + 1}: đơn giá không hợp lệ.`;
    if (!(line.discount >= 0) || line.discount > Math.round(line.quantity * line.unitPrice)) {
      return `Dòng ${i + 1}: chiết khấu không được âm hoặc lớn hơn tiền hàng của dòng.`;
    }
    if (!TAX_RATES.includes(line.taxRate)) return `Dòng ${i + 1}: chọn thuế suất.`;
    if (line.taxRate === '8%' && !mayUseReducedRate(invoice)) {
      return `Dòng ${i + 1}: thuế suất 8% chỉ dùng cho hóa đơn lập đến hết ngày 31/12/2026. Đổi sang 10%, hoặc ghi ngày giao hàng nếu đã giao trong năm 2026, hoặc ghi hóa đơn cũ nếu đây là hóa đơn điều chỉnh, thay thế.`;
    }
  }
  if (!(invoiceTotals(invoice.lines, invoice.taxRounding).total > 0)) return 'Tổng tiền thanh toán phải lớn hơn 0.';
  return null;
}

/** Số tiếp theo của một ký hiệu (bắt đầu từ 1 mỗi năm vì ký hiệu chứa năm). Tối đa 8 chữ số. */
export function nextInvoiceNumber(invoices: readonly Pick<EInvoice, 'entity' | 'series' | 'number' | 'state'>[], entity: CompanyEntity, series: string): number {
  let max = 0;
  for (const inv of invoices) {
    if (inv.entity !== entity || inv.series !== series || inv.state === 'CANCELLED') continue;
    if (inv.number > max) max = inv.number;
  }
  return Math.min(max + 1, 99_999_999);
}

/** Số trùng trong cùng ký hiệu (hai người xuất file cùng lúc). */
export function duplicateNumbers(invoices: readonly Pick<EInvoice, 'entity' | 'series' | 'number' | 'state' | 'id'>[]): string[] {
  const seen = new Map<string, string>();
  const dup: string[] = [];
  for (const inv of invoices) {
    if (!inv.number || inv.state === 'CANCELLED') continue;
    const key = `${inv.entity}|${inv.series}|${inv.number}`;
    if (seen.has(key)) dup.push(`${inv.series} số ${inv.number}`);
    else seen.set(key, inv.id);
  }
  return dup;
}

// ---------------------------------------------------------------------------
// XML theo QĐ 1450/QĐ-TCT (phần dữ liệu hóa đơn, chưa có chữ ký số)
// ---------------------------------------------------------------------------

export function escapeXml(value: unknown): string {
  return String(value ?? '')
    // Bỏ ký tự điều khiển XML 1.0 không cho phép.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function tag(name: string, value: unknown, keepEmpty = false): string {
  const text = value === undefined || value === null ? '' : String(value);
  if (!text && !keepEmpty) return '';
  return `<${name}>${escapeXml(text)}</${name}>`;
}

function num(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10000) / 10000);
}

function party(name: 'NBan' | 'NMua', p: InvoiceParty): string {
  const parts = [
    tag('Ten', p.name, true),
    tag('MST', p.taxId.trim()),
    tag('DChi', p.address, true),
    name === 'NMua' ? tag('MKHang', p.customerCode) : '',
    tag('SDThoai', p.phone),
    tag('DCTDTu', p.email),
    name === 'NMua' ? tag('HVTNMHang', p.buyerName) : '',
    tag('STKNHang', p.bankAccount),
    tag('TNHang', p.bankName),
    name === 'NMua' ? tag('CCCDan', p.idNumber) : ''
  ];
  return `<${name}>${parts.join('')}</${name}>`;
}

/** Dữ liệu hóa đơn dạng XML để nạp vào phần mềm hóa đơn. Chưa ký số, chưa có mã CQT. */
export function invoiceXml(invoice: EInvoice, settings: Pick<InvoiceSettings, 'formatVersion' | 'providerTaxId'>): string {
  const totals = invoiceTotals(invoice.lines, invoice.taxRounding);
  let stt = 0;
  const items = invoice.lines
    .map((line) => {
      stt += 1;
      const amount = lineAmount(line);
      const body = [
        tag('TChat', line.nature, true),
        tag('STT', stt, true),
        tag('MHHDVu', line.code),
        tag('THHDVu', line.name, true),
        line.nature === 4 ? '' : tag('DVTinh', line.unit),
        line.nature === 4 ? '' : tag('SLuong', num(line.quantity)),
        line.nature === 4 ? '' : tag('DGia', num(line.unitPrice)),
        line.discount ? tag('STCKhau', num(Math.round(line.discount))) : '',
        line.nature === 4 ? '' : tag('ThTien', num(Math.abs(amount)), true),
        line.nature === 4 ? '' : tag('TSuat', line.taxRate, true)
      ];
      return `<HHDVu>${body.join('')}</HHDVu>`;
    })
    .join('');
  const rates = totals.byRate
    .map((r) => `<LTSuat>${tag('TSuat', r.rate, true)}${tag('ThTien', num(r.net), true)}${tag('TThue', num(r.tax), true)}</LTSuat>`)
    .join('');
  const general = [
    tag('PBan', settings.formatVersion, true),
    tag('THDon', 'HÓA ĐƠN GIÁ TRỊ GIA TĂNG', true),
    tag('KHMSHDon', invoice.templateCode, true),
    tag('KHHDon', invoice.series, true),
    tag('SHDon', invoice.number || '', true),
    tag('NLap', invoice.issueDate, true),
    tag('DVTTe', invoice.currency, true),
    tag('TGia', '1', true),
    tag('HTTToan', invoice.paymentMethod || 'TM/CK', true),
    tag('MSTTCGP', settings.providerTaxId)
  ].join('');
  const content = [
    party('NBan', invoice.seller),
    party('NMua', invoice.buyer),
    `<DSHHDVu>${items}</DSHHDVu>`,
    '<TToan>',
    `<THTTLTSuat>${rates}</THTTLTSuat>`,
    tag('TgTCThue', num(totals.net), true),
    tag('TgTThue', num(totals.tax), true),
    totals.discount ? tag('TTCKTMai', num(totals.discount)) : '',
    tag('TgTTTBSo', num(totals.total), true),
    tag('TgTTTBChu', totals.totalInWords, true),
    '</TToan>'
  ].join('');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<HDon>',
    `<DLHDon Id="DLHDon-${escapeXml(invoice.id)}">`,
    `<TTChung>${general}</TTChung>`,
    `<NDHDon>${content}</NDHDon>`,
    '</DLHDon>',
    '<DSCKS><NBan/><NMua/><CCKSKhac/></DSCKS>',
    '</HDon>'
  ].join('');
}

export function invoiceFileName(invoice: Pick<EInvoice, 'entity' | 'series' | 'number' | 'code'>): string {
  const number = invoice.number ? String(invoice.number).padStart(8, '0') : invoice.code;
  return `HDGTGT-${invoice.entity}-${invoice.series}-${number}.xml`.replace(/[\\/:*?"<>|]+/g, '-');
}

// ---------------------------------------------------------------------------
// Đọc / ghi bản lưu
// ---------------------------------------------------------------------------

function str(value: unknown, max = 300): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function n(value: unknown): number {
  const x = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(x) ? x : 0;
}

function readParty(raw: unknown): InvoiceParty {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const party: InvoiceParty = { name: str(r.name), taxId: str(r.taxId, 20), address: str(r.address, 500) };
  const optional: Array<[keyof InvoiceParty, number]> = [
    ['phone', 30],
    ['email', 120],
    ['bankAccount', 40],
    ['bankName', 200],
    ['buyerName', 200],
    ['idNumber', 20],
    ['customerCode', 40]
  ];
  for (const [key, max] of optional) {
    const value = str(r[key], max);
    if (value) party[key] = value;
  }
  return party;
}

export function isInvoiceEntry(entry: { id?: string; kind?: string }): boolean {
  return entry.kind === E_INVOICE_KIND || (entry.id || '').startsWith('einv-');
}

export function readInvoice(raw: Record<string, unknown>): EInvoice | null {
  if (!isInvoiceEntry(raw as { id?: string; kind?: string })) return null;
  const state = raw.invoiceState;
  const lines = Array.isArray(raw.lines)
    ? raw.lines.slice(0, 200).map((item) => {
        const r = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        const nature = [1, 2, 3, 4].includes(n(r.nature)) ? (n(r.nature) as LineNature) : 1;
        const rate = TAX_RATES.includes(r.taxRate as TaxRate) ? (r.taxRate as TaxRate) : '10%';
        return {
          nature,
          code: str(r.code, 50),
          name: str(r.name, 500),
          unit: str(r.unit, 50),
          quantity: n(r.quantity),
          unitPrice: n(r.unitPrice),
          discount: n(r.discount),
          taxRate: rate
        };
      })
    : [];
  const entity = raw.entity === 'MVN' || raw.entity === 'MSG' ? raw.entity : 'MIG';
  return {
    id: str(raw.id, 120),
    code: str(raw.code, 64),
    entity,
    state: state === 'EXPORTED' || state === 'ISSUED' || state === 'CANCELLED' ? state : 'DRAFT',
    issueDate: str(raw.entryDate, 10),
    templateCode: str(raw.templateCode, 2) || '1',
    series: str(raw.series, 8),
    number: Math.max(0, Math.round(n(raw.number))),
    taxAuthorityCode: str(raw.taxAuthorityCode, 64),
    lookupCode: str(raw.lookupCode, 64),
    issuedAt: str(raw.issuedAt, 40),
    seller: readParty(raw.seller),
    buyer: readParty(raw.buyer),
    paymentMethod: str(raw.paymentMethod, 40) || 'TM/CK',
    currency: 'VND',
    lines,
    contractId: str(raw.contractId, 120),
    contractCode: str(raw.contractCode, 64),
    paymentRequestId: str(raw.paymentRequestId, 120),
    note: str(raw.note, 2000),
    exportedAt: str(raw.exportedAt, 40),
    revenueJournalId: str(raw.revenueJournalId, 120),
    originalInvoice: str(raw.originalInvoice, 200),
    deliveryDate: /^\d{4}-\d{2}-\d{2}$/.test(str(raw.deliveryDate, 10)) ? str(raw.deliveryDate, 10) : '',
    taxRounding: roundingOf(raw.taxRounding)
  };
}

export function readInvoices(entries: readonly Record<string, unknown>[]): EInvoice[] {
  return entries
    .map((e) => readInvoice(e))
    .filter((x): x is EInvoice => Boolean(x))
    .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.number - a.number);
}

/** Bản ghi lưu vào erp_finance_entries. `amount` = 0: hóa đơn không phải chứng từ ghi sổ. */
export function invoicePayload(invoice: EInvoice, extra: { preparedBy?: string; status?: string } = {}): { id: string } & Record<string, unknown> {
  const totals = invoiceTotals(invoice.lines, invoice.taxRounding);
  return {
    id: invoice.id,
    kind: E_INVOICE_KIND,
    code: invoice.code,
    entryCode: invoice.code,
    entity: invoice.entity,
    entryDate: invoice.issueDate,
    date: invoice.issueDate ? `${invoice.issueDate.slice(8, 10)}/${invoice.issueDate.slice(5, 7)}/${invoice.issueDate.slice(0, 4)}` : '',
    status: extra.status || (invoice.state === 'ISSUED' ? 'APPROVED' : 'PENDING'),
    amount: 0,
    invoiceState: invoice.state,
    templateCode: invoice.templateCode,
    series: invoice.series,
    number: invoice.number,
    taxAuthorityCode: invoice.taxAuthorityCode,
    lookupCode: invoice.lookupCode,
    issuedAt: invoice.issuedAt,
    seller: invoice.seller,
    buyer: invoice.buyer,
    partnerName: invoice.buyer.name || invoice.buyer.buyerName || '',
    paymentMethod: invoice.paymentMethod,
    currency: invoice.currency,
    lines: invoice.lines,
    totalNet: totals.net,
    totalTax: totals.tax,
    totalAmount: totals.total,
    contractId: invoice.contractId,
    contractCode: invoice.contractCode,
    paymentRequestId: invoice.paymentRequestId,
    note: invoice.note,
    exportedAt: invoice.exportedAt,
    revenueJournalId: invoice.revenueJournalId,
    originalInvoice: (invoice.originalInvoice || '').trim(),
    deliveryDate: invoice.deliveryDate || '',
    taxRounding: roundingOf(invoice.taxRounding),
    ...(extra.preparedBy ? { preparedBy: extra.preparedBy } : {})
  };
}

// ---------------------------------------------------------------------------
// Lập từ hợp đồng / đề nghị thanh toán
// ---------------------------------------------------------------------------

export interface ContractLike {
  id: string;
  code: string;
  entity: CompanyEntity;
  partnerName: string;
  partnerTaxId: string;
  partnerAddress: string;
  partnerRep?: string;
  partnerPhone?: string;
  customerEmail?: string;
  subtotalValue?: number;
  taxAmount?: number;
  value: number;
  items?: Array<{ itemCode?: string; description?: string; unit?: string; quantity?: number; unitPrice?: number; discountAmount?: number; taxRate?: number }>;
  paymentRequests?: Array<{ id: string; code?: string; batchNumber?: number; milestoneName?: string; requestedAmount?: number; date?: string }>;
}

export function rateFromPercent(percent: number | undefined): TaxRate {
  if (percent === 0) return '0%';
  if (percent === 5) return '5%';
  if (percent === 8) return '8%';
  return '10%';
}

/** Thuế suất chung của hợp đồng: theo dòng hàng nếu cùng một mức, không thì theo tỷ lệ thuế / giá trị trước thuế. */
export function contractRate(contract: ContractLike): TaxRate {
  const rates = new Set((contract.items || []).map((i) => i.taxRate).filter((r): r is number => typeof r === 'number'));
  if (rates.size === 1) return rateFromPercent([...rates][0]);
  if (contract.subtotalValue && contract.taxAmount !== undefined) {
    const pct = Math.round((contract.taxAmount / contract.subtotalValue) * 100);
    if ([0, 5, 8, 10].includes(pct)) return rateFromPercent(pct);
  }
  return '10%';
}

/** Lời nhắc khi hợp đồng tính thuế 8% mà hóa đơn phải lập 10%. Rỗng nếu không đổi thuế suất. */
export function raisedRateNotice(contract: ContractLike, issueDate: string, paymentRequestId?: string): string {
  // Lập theo đợt thì cả đợt dùng thuế suất chung của hợp đồng; lập theo dòng hàng thì xét từng dòng.
  const reduced = contractRate(contract) === '8%' || (!paymentRequestId && (contract.items || []).some((item) => item.taxRate === 8));
  if (!reduced || reducedVatAllowed(issueDate)) return '';
  return 'Hợp đồng này tính thuế 8%. Hóa đơn lập từ 01/01/2027 phải tính 10%, nên giá chưa thuế giữ nguyên và tổng tiền cao hơn số đã báo khách. Báo lại khách trước khi phát hành. Nếu hàng đã giao hoặc nghiệm thu trong năm 2026, ghi ngày giao để chọn lại 8%.';
}

export function blankInvoice(entity: CompanyEntity, settings: InvoiceSettings, seller: InvoiceParty, issueDate: string, now = Date.now()): EInvoice {
  return {
    id: `einv-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    code: `HD-${issueDate.slice(0, 4)}-${now.toString(36).toUpperCase()}`,
    entity,
    state: 'DRAFT',
    issueDate,
    templateCode: settings.templateCode,
    series: settings.series,
    number: 0,
    taxAuthorityCode: '',
    lookupCode: '',
    issuedAt: '',
    seller,
    buyer: { name: '', taxId: '', address: '' },
    paymentMethod: 'TM/CK',
    currency: 'VND',
    lines: [],
    contractId: '',
    contractCode: '',
    paymentRequestId: '',
    note: '',
    exportedAt: '',
    revenueJournalId: '',
    originalInvoice: '',
    deliveryDate: '',
    taxRounding: 0
  };
}

/**
 * Hóa đơn nháp từ hợp đồng. Có đề nghị thanh toán: một dòng theo đợt, số đề nghị coi là ĐÃ GỒM thuế (tách ngược theo
 * thuế suất của hợp đồng). Không có: lấy các dòng hàng của hợp đồng.
 * Thuế suất trên hóa đơn theo NGÀY LẬP: hợp đồng tính 8% mà lập hóa đơn từ 01/01/2027 thì giữ giá chưa thuế, tính thuế 10%.
 */
export function invoiceFromContract(
  contract: ContractLike,
  base: EInvoice,
  paymentRequestId?: string
): EInvoice {
  const rate = contractRate(contract);
  const buyer: InvoiceParty = {
    name: contract.partnerName,
    taxId: contract.partnerTaxId || '',
    address: contract.partnerAddress || '',
    phone: contract.partnerPhone,
    email: contract.customerEmail,
    buyerName: contract.partnerRep
  };
  const request = paymentRequestId ? (contract.paymentRequests || []).find((r) => r.id === paymentRequestId) : undefined;
  let lines: InvoiceLine[];
  let taxRounding = 0;
  if (request) {
    const gross = Math.round(Number(request.requestedAmount) || 0);
    const net = Math.round(gross / (1 + RATE_VALUE[rate]));
    lines = [
      {
        nature: 1,
        code: '',
        name: `Thanh toán đợt ${request.batchNumber || ''}${request.milestoneName ? `: ${request.milestoneName}` : ''} theo hợp đồng ${contract.code}`.replace(/\s+/g, ' ').trim(),
        unit: 'Đợt',
        quantity: 1,
        unitPrice: net,
        discount: 0,
        taxRate: rate
      }
    ];
    // Tách ngược rồi làm tròn có thể lệch 1 đồng so với số khách phải trả; đổi thuế suất theo ngày lập thì tổng đã khác hẳn.
    if (taxRateOn(rate, base.issueDate) === rate) taxRounding = roundingOf(gross - invoiceTotals(lines).total);
  } else {
    lines = (contract.items || []).map((item) => ({
      nature: 1 as LineNature,
      code: item.itemCode || '',
      name: item.description || '',
      unit: item.unit || 'Cái',
      quantity: Number(item.quantity) || 1,
      unitPrice: Number(item.unitPrice) || 0,
      discount: Number(item.discountAmount) || 0,
      taxRate: typeof item.taxRate === 'number' ? rateFromPercent(item.taxRate) : rate
    }));
  }
  return {
    ...base,
    entity: contract.entity,
    buyer,
    lines: lines.map((line) => ({ ...line, taxRate: taxRateOn(line.taxRate, base.issueDate) })),
    taxRounding,
    contractId: contract.id,
    contractCode: contract.code,
    paymentRequestId: request?.id || '',
    note: request ? `Đề nghị thanh toán ${request.code || ''}`.trim() : ''
  };
}

// ---------------------------------------------------------------------------
// Bút toán doanh thu và sổ thuế GTGT đầu ra
// ---------------------------------------------------------------------------

/** Nợ 131 / Có 5111..5113 (giá chưa thuế) và Nợ 131 / Có 3331 (thuế), gắn người mua, mã hợp đồng, tham chiếu hóa đơn. */
export function revenueLines(invoice: EInvoice, revenueAccount = '511', outputVatAccount = '3331') {
  const totals = invoiceTotals(invoice.lines, invoice.taxRounding);
  const partner = invoice.buyer.name || invoice.buyer.buyerName || '';
  const ref = `HD:${invoice.series}-${invoice.number}`;
  const label = `HĐ ${invoice.series} số ${invoice.number}`;
  const lines = [];
  if (totals.net > 0) {
    lines.push({ debitAccount: '131', creditAccount: revenueAccount, amount: totals.net, partner, contractCode: invoice.contractCode, note: `Doanh thu ${label}`, ref });
  } else if (totals.net < 0) {
    lines.push({ debitAccount: revenueAccount, creditAccount: '131', amount: -totals.net, partner, contractCode: invoice.contractCode, note: `Giảm doanh thu ${label}`, ref });
  }
  if (totals.tax > 0) {
    lines.push({ debitAccount: '131', creditAccount: outputVatAccount, amount: totals.tax, partner, contractCode: invoice.contractCode, note: `Thuế GTGT đầu ra ${label}`, ref });
  }
  return lines;
}

/**
 * Hóa đơn đã có bút toán doanh thu chưa. Bút toán bị Kế toán trưởng từ chối thì coi như chưa có, để lập lại được.
 * Không thấy chứng từ trong danh sách đang tải thì coi là đã có, tránh ghi doanh thu hai lần.
 */
export function revenuePosted(
  invoice: Pick<EInvoice, 'series' | 'number' | 'revenueJournalId'>,
  entries: readonly { id?: string; status?: string }[],
  usedRefs: ReadonlySet<string>
): boolean {
  if (usedRefs.has(`HD:${invoice.series}-${invoice.number}`)) return true;
  if (!invoice.revenueJournalId) return false;
  return !entries.some((entry) => entry.id === invoice.revenueJournalId && entry.status === 'REJECTED');
}

/**
 * Các hóa đơn khác của cùng hợp đồng: tổng đã lập và có trùng đợt thanh toán không.
 * Bỏ bản đã hủy, và hóa đơn điều chỉnh / thay thế vì hóa đơn cũ đã được tính.
 */
export function contractInvoiced(
  invoices: readonly EInvoice[],
  current: Pick<EInvoice, 'id' | 'contractId' | 'paymentRequestId'>
): { total: number; net: number; sameRequest: boolean } {
  const others = current.contractId
    ? invoices.filter((inv) => inv.contractId === current.contractId && inv.id !== current.id && inv.state !== 'CANCELLED' && !inv.originalInvoice?.trim())
    : [];
  return {
    total: others.reduce((sum, inv) => sum + invoiceTotals(inv.lines, inv.taxRounding).total, 0),
    net: others.reduce((sum, inv) => sum + invoiceTotals(inv.lines).net, 0),
    sameRequest: Boolean(current.paymentRequestId) && others.some((inv) => inv.paymentRequestId === current.paymentRequestId)
  };
}

/**
 * Nhắc khi hóa đơn đang lập trùng đợt thanh toán hoặc làm tổng hóa đơn vượt giá trị hợp đồng. Chỉ nhắc, không chặn.
 * So giá chưa thuế (hợp đồng có ghi, hoặc tách được theo thuế suất của các dòng hàng), để hợp đồng 8% lập hóa đơn 10%
 * không bị báo vượt chỉ vì thuế suất đổi. Hợp đồng không ghi thuế suất thì so tổng đã gồm thuế.
 */
export function overInvoicedNotice(
  invoice: EInvoice,
  invoices: readonly EInvoice[],
  contract: Pick<ContractLike, 'value'> & Partial<Pick<ContractLike, 'code' | 'subtotalValue' | 'taxAmount' | 'items'>> | undefined
): string {
  if (!contract || invoice.originalInvoice?.trim()) return '';
  const others = contractInvoiced(invoices, invoice);
  if (others.sameRequest) return 'Đợt thanh toán này đã có hóa đơn khác. Kiểm tra danh sách hóa đơn trước khi lập thêm.';
  const own = invoiceTotals(invoice.lines, invoice.taxRounding);
  const value = Number(contract.value) || 0;
  const rated = new Set((contract.items || []).map((item) => item.taxRate).filter((rate) => typeof rate === 'number'));
  const net = Number(contract.subtotalValue) > 0
    ? Number(contract.subtotalValue)
    : rated.size === 1 ? Math.round(value / (1 + RATE_VALUE[rateFromPercent([...rated][0])])) : 0;
  const beforeTax = net > 0;
  const limit = beforeTax ? net : value;
  const before = beforeTax ? others.net : others.total;
  const total = before + (beforeTax ? own.net : own.total);
  // Cho lệch vài đồng do làm tròn từng đợt.
  if (!(limit > 0) || total <= limit + 10) return '';
  const vnd = (value: number) => `${Math.round(value).toLocaleString('vi-VN')} đ`;
  return `Hợp đồng ${contract.code || invoice.contractCode} trị giá ${vnd(limit)}${beforeTax ? ' chưa thuế' : ''}, đã lập hóa đơn ${vnd(before)}. Thêm hóa đơn này là ${vnd(total)}, vượt giá trị hợp đồng.`;
}

export interface OutputVatRow {
  invoice: EInvoice;
  rate: TaxRate;
  net: number;
  tax: number;
}

export interface OutputVatLedger {
  period: DateRange;
  rows: OutputVatRow[];
  byRate: RateTotal[];
  net: number;
  tax: number;
  /** Hóa đơn trong kỳ chưa phát hành: không vào sổ. */
  notIssued: EInvoice[];
}

/** Sổ chi tiết thuế GTGT đầu ra: hóa đơn ĐÃ PHÁT HÀNH trong kỳ, tách theo thuế suất. */
export function outputVatLedger(invoices: readonly EInvoice[], entity: CompanyEntity, period: DateRange): OutputVatLedger {
  const rows: OutputVatRow[] = [];
  const notIssued: EInvoice[] = [];
  const groups = new Map<TaxRate, RateTotal>();
  for (const invoice of invoices) {
    if (invoice.entity !== entity || invoice.issueDate < period.from || invoice.issueDate > period.to) continue;
    if (invoice.state === 'CANCELLED') continue;
    if (invoice.state !== 'ISSUED') {
      notIssued.push(invoice);
      continue;
    }
    for (const part of invoiceTotals(invoice.lines, invoice.taxRounding).byRate) {
      rows.push({ invoice, rate: part.rate, net: part.net, tax: part.tax });
      const g = groups.get(part.rate) || { rate: part.rate, net: 0, tax: 0 };
      g.net += part.net;
      g.tax += part.tax;
      groups.set(part.rate, g);
    }
  }
  rows.sort((a, b) => a.invoice.issueDate.localeCompare(b.invoice.issueDate) || a.invoice.series.localeCompare(b.invoice.series) || a.invoice.number - b.invoice.number);
  const byRate = TAX_RATES.filter((r) => groups.has(r)).map((r) => groups.get(r)!);
  return {
    period,
    rows,
    byRate,
    net: byRate.reduce((s, r) => s + r.net, 0),
    tax: byRate.reduce((s, r) => s + r.tax, 0),
    notIssued
  };
}

// ---------------------------------------------------------------------------
// Cấu hình ký hiệu theo pháp nhân (lưu kèm erp_finance_entries, id einvoice-config-{pháp nhân})
// ---------------------------------------------------------------------------

export function settingsDocId(entity: CompanyEntity): string {
  return `einvoice-config-${entity}`;
}

export function isInvoiceSettingsEntry(entry: { id?: string; kind?: string }): boolean {
  return entry.kind === E_INVOICE_CONFIG_KIND || (entry.id || '').startsWith('einvoice-config-');
}

export function readSettings(entries: readonly { id?: string; kind?: string }[], entity: CompanyEntity, year: number): InvoiceSettings {
  const base = DEFAULT_SETTINGS(entity, year);
  const doc = entries.find((e) => e.id === settingsDocId(entity)) as Record<string, unknown> | undefined;
  if (!doc) return base;
  const series = str(doc.series, 8);
  return {
    templateCode: '1',
    // Ký hiệu chứa năm: hết năm tự chuyển sang năm mới, giữ phần chữ đã cấu hình.
    series: SERIES.test(series) ? `${series.charAt(0)}${String(year).slice(-2)}${series.slice(3)}` : base.series,
    formatVersion: str(doc.formatVersion, 10) || base.formatVersion,
    providerTaxId: str(doc.providerTaxId, 14),
    providerId: str(doc.providerId, 40)
  };
}

export function settingsPayload(entity: CompanyEntity, settings: InvoiceSettings): { id: string } & Record<string, unknown> {
  return {
    id: settingsDocId(entity),
    kind: E_INVOICE_CONFIG_KIND,
    code: `EINV-CFG-${entity}`,
    entryCode: `EINV-CFG-${entity}`,
    entity,
    amount: 0,
    status: 'PENDING',
    series: settings.series,
    formatVersion: settings.formatVersion,
    providerTaxId: settings.providerTaxId,
    providerId: settings.providerId,
    note: 'Cấu hình hóa đơn điện tử'
  };
}

export function seriesValid(series: string): boolean {
  return SERIES.test(series);
}
