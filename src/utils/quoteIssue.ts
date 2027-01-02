/**
 * Lưu đồ đơn hàng, bước II–III: Kinh doanh chỉ gửi báo giá cho khách sau khi
 * Phòng Tài chính - Kế toán xác nhận giá bán và phiếu giá đã được duyệt.
 * Áp cho cả ba pháp nhân MIG, MVN, MSG (chủ repo chốt Ban TGĐ duyệt mọi đơn).
 * Khách đề nghị chỉnh giá (NEGOTIATING): không gửi được cho tới khi sửa giá và trình lại,
 * hoặc khách đồng ý giữ giá cũ.
 *
 * Dưới ngưỡng duyệt, tuyến phiếu giá vẫn là Trưởng phòng KD (miễn hiện có).
 * Từ ngưỡng trở lên, tuyến là Ban TGĐ. Đổi giá bán thì xóa xác nhận và mở lại phiếu.
 */
import type { ERPApprovalRequest, ERPQuote, PriceCostLine } from '../types/erp';
import { priceSheetTotals, resubmitSalesApproval } from './salesProcess';
import { vatPercentOn, vietnamIsoDay } from '../../functions/src/vatRate';

export type QuoteIssueStep =
  | 'UNGOVERNED'
  | 'GRANDFATHERED'
  | 'WAIT_TCKT'
  | 'WAIT_BGD'
  | 'WAIT_DEPT'
  | 'RETURNED'
  | 'STALE'
  | 'NEGOTIATING'
  | 'READY';

type IssueQuote = {
  id: string;
  entity?: string;
  status?: string;
  totalAmount?: number;
  subtotal?: number;
  vatRate?: number;
  vatAmount?: number;
  items?: Array<{ id: string; description?: string; quantity?: number; unitPrice?: number; itemCode?: string; category?: string; unit?: string; warrantyMonths?: number; amount?: number }>;
  costLines?: Array<{ id: string; quantity?: number; costUnit?: number; sellUnit?: number }>;
};

const RELEASED = new Set(['SENT', 'ACCEPTED', 'CONVERTED']);

/**
 * Mọi pháp nhân đều qua cổng duyệt giá trước khi gửi khách (firestore.rules không còn ngoại lệ MVN/MSG).
 * Giữ tên cũ để các màn hình đang gọi không phải đổi.
 */
export function quoteUsesMigPriceGate(_quote: { entity?: string | null }): boolean {
  return true;
}

export function priceSheetIdForQuote(quoteId: string): string {
  return `apr-quote-${quoteId}`;
}

export function priceSheetForQuote(
  quoteId: string,
  approvals: Array<Pick<ERPApprovalRequest, 'id' | 'kind' | 'sourceType' | 'sourceId'>>
): ERPApprovalRequest | undefined {
  const direct = approvals.find((item) => item.id === priceSheetIdForQuote(quoteId));
  if (direct) return direct as ERPApprovalRequest;
  return approvals.find(
    (item) => item.kind === 'PRICE_SHEET' && item.sourceType === 'erp_quotes' && item.sourceId === quoteId
  ) as ERPApprovalRequest | undefined;
}

/** Khớp đúng số rules so sánh: amountVnd trên phiếu và totalAmount trên báo giá. */
export function pricesMatchSheet(
  sheet: Pick<ERPApprovalRequest, 'amountVnd'> | null | undefined,
  quote: { totalAmount?: number }
): boolean {
  if (!sheet || quote.totalAmount == null || sheet.amountVnd == null) return false;
  return Number(sheet.amountVnd) === Number(quote.totalAmount);
}

export function sellingFingerprint(quote: IssueQuote): string {
  const items = [...(quote.items || [])]
    .map((item) => `${item.id}:${item.description || ''}:${Number(item.quantity) || 0}:${Number(item.unitPrice) || 0}`)
    .sort()
    .join('|');
  const costs = [...(quote.costLines || [])]
    .map((line) => `${line.id}:${Number(line.quantity) || 0}:${Number(line.costUnit) || 0}:${Number(line.sellUnit) || 0}`)
    .sort()
    .join('|');
  return `${Math.round(Number(quote.subtotal) || 0)}:${Math.round(Number(quote.totalAmount) || 0)}:${items}:${costs}`;
}

export function quoteIssueStep(
  quote: IssueQuote,
  sheet: Pick<ERPApprovalRequest, 'kind' | 'status' | 'financeConfirm' | 'routeTo' | 'amountVnd'> | null | undefined
): QuoteIssueStep {
  if (!quoteUsesMigPriceGate(quote)) return 'UNGOVERNED';
  if (quote.status === 'NEGOTIATING') return 'NEGOTIATING';
  if (RELEASED.has(quote.status || '')) return 'GRANDFATHERED';
  if (quote.status === 'EXPIRED') {
    if (!sheet || sheet.kind !== 'PRICE_SHEET') return 'GRANDFATHERED';
    if (sheet.status === 'Đã phê duyệt' && sheet.financeConfirm && pricesMatchSheet(sheet, quote)) return 'GRANDFATHERED';
    return 'STALE';
  }
  if (!sheet || sheet.kind !== 'PRICE_SHEET') {
    return quote.status === 'APPROVED' ? 'GRANDFATHERED' : 'WAIT_TCKT';
  }
  if (sheet.status === 'Từ chối') return 'RETURNED';
  if (sheet.status === 'Đã phê duyệt' && sheet.financeConfirm) {
    return pricesMatchSheet(sheet, quote) ? 'READY' : 'STALE';
  }
  if (!sheet.financeConfirm) return 'WAIT_TCKT';
  if (sheet.routeTo === 'TRUONG_PHONG_KD') return 'WAIT_DEPT';
  return 'WAIT_BGD';
}

export function quoteIssueLabel(step: QuoteIssueStep, status?: string): string {
  switch (step) {
    case 'WAIT_TCKT':
      return 'Chờ TCKT xác nhận giá';
    case 'WAIT_BGD':
      return 'Chờ BGĐ duyệt giá';
    case 'WAIT_DEPT':
      return 'Chờ Trưởng phòng KD duyệt giá';
    case 'RETURNED':
      return 'Đã trả lại — Kinh doanh sửa giá rồi trình lại';
    case 'STALE':
      return 'Giá đã đổi — chờ TCKT xác nhận lại';
    case 'NEGOTIATING':
      return 'Khách đề nghị chỉnh giá — Kinh doanh sửa giá rồi trình lại';
    case 'READY':
      return 'Đã duyệt giá — có thể gửi khách';
    case 'GRANDFATHERED':
      return status === 'SENT' || status === 'ACCEPTED' || status === 'CONVERTED' || status === 'EXPIRED'
        ? 'Đã gửi khách'
        : 'Đã duyệt giá — có thể gửi khách';
    default:
      return '';
  }
}

/** Rỗng khi được in, copy link ký hoặc đánh dấu đã gửi. */
export function customerReleaseBlock(quote: IssueQuote, approvals: ERPApprovalRequest[]): string {
  const step = quoteIssueStep(quote, priceSheetForQuote(quote.id, approvals));
  if (step === 'UNGOVERNED' || step === 'GRANDFATHERED' || step === 'READY') return '';
  return `${quoteIssueLabel(step, quote.status)}. Chưa gửi báo giá cho khách.`;
}

export function priceRevisionMessage(quote: { status?: string }): string {
  if (quote.status === 'ACCEPTED') return 'Báo giá khách đã chấp thuận. Không sửa giá tại đây.';
  if (quote.status === 'CONVERTED') return 'Báo giá đã chuyển thành hợp đồng. Không sửa giá tại đây.';
  return '';
}

/** Token ký và link gửi khách chỉ khi báo giá đã ở trạng thái phát hành. */
export function quoteMayPublish(quote: { entity?: string | null; status?: string }): boolean {
  if (!quoteUsesMigPriceGate(quote)) return true;
  return quote.status === 'SENT' || quote.status === 'APPROVED' || quote.status === 'ACCEPTED' ||
    quote.status === 'CONVERTED' || quote.status === 'EXPIRED';
}

export function canMarkQuoteSent(step: QuoteIssueStep, status?: string): boolean {
  if (status === 'SENT' || status === 'ACCEPTED' || status === 'CONVERTED' || status === 'EXPIRED') return false;
  return step === 'READY' || step === 'GRANDFATHERED';
}

/** Tiền đồng nguyên, cùng cách làm tròn với amountVnd trên tờ trình (Math.round). */
export function sellingTotals(lines: PriceCostLine[], vatRate = 10) {
  const totals = priceSheetTotals(lines);
  const rate = Number.isFinite(vatRate) ? vatRate : 10;
  const subtotal = Math.round(totals.sellingTotal);
  const vatAmount = Math.round((subtotal * rate) / 100);
  return {
    subtotal,
    vatAmount,
    totalAmount: subtotal + vatAmount,
    costTotal: Math.round(totals.costTotal),
    marginPercent: totals.marginPercent
  };
}

/** Ghi lại giá bán lên báo giá và đưa về chờ duyệt, trừ khi khách đã chấp thuận hoặc đã lên hợp đồng. */
export function applyPriceRevision<T extends IssueQuote>(
  quote: T,
  lines: PriceCostLine[],
  /** Ngày trình lại giá (YYYY-MM-DD, giờ Việt Nam). */
  today = vietnamIsoDay(Date.now())
): T & { totalAmount: number; subtotal: number; vatAmount: number; status: string } {
  const locked = quote.status === 'ACCEPTED' || quote.status === 'CONVERTED';
  const stored = typeof quote.vatRate === 'number' ? quote.vatRate : 10;
  // Báo giá cũ tính 8% mà sửa giá trình lại từ 01/01/2027 thì về 10%. Báo giá khách đã chấp thuận giữ nguyên.
  const rate = locked ? stored : vatPercentOn(stored, today);
  const money = sellingTotals(lines, rate);
  const current = Array.isArray(quote.items) ? quote.items : [];
  const items = lines.map((line) => {
    const previous = current.find((item) => item.id === line.id);
    const quantity = Number(line.quantity) || 0;
    const unitPrice = Number(line.sellUnit) || 0;
    return {
      ...(previous || {}),
      id: line.id,
      itemCode: previous?.itemCode || 'HANG-MUC',
      description: line.description,
      category: previous?.category || 'Thiết bị phần cứng',
      unit: previous?.unit || 'Bộ',
      quantity,
      unitPrice,
      amount: Math.round(quantity * unitPrice),
      warrantyMonths: previous?.warrantyMonths ?? 24
    };
  });
  return {
    ...quote,
    items,
    costLines: lines,
    subtotal: money.subtotal,
    vatAmount: money.vatAmount,
    vatRate: rate,
    totalAmount: money.totalAmount,
    costTotal: money.costTotal,
    marginPercent: money.marginPercent,
    status: locked ? quote.status : 'PENDING_APPROVAL',
    updatedAt: new Date().toISOString()
  } as T & { totalAmount: number; subtotal: number; vatAmount: number; status: string };
}

export function reopenPriceSheet(
  sheet: ERPApprovalRequest,
  lines: PriceCostLine[],
  totalAmount: number,
  settings: { amountThresholdVnd: number; slaWorkingDays: number },
  now: Date = new Date(),
  quoteItems?: ERPQuote['items']
): ERPApprovalRequest {
  return resubmitSalesApproval(
    sheet,
    {
      amountVnd: totalAmount,
      orderType: sheet.orderType,
      priceLines: lines,
      quoteItems,
      brief: sheet.brief,
      title: sheet.title
    },
    settings,
    now
  );
}

export function quoteLines(quote: { costLines?: PriceCostLine[]; items?: ERPQuote['items'] }): PriceCostLine[] {
  if (quote.costLines && quote.costLines.length > 0) return quote.costLines.map((line) => ({ ...line }));
  return (quote.items || []).map((item) => ({
    id: item.id,
    description: item.description,
    quantity: item.quantity,
    costUnit: 0,
    sellUnit: item.unitPrice
  }));
}
