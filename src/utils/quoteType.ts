/**
 * Loại báo giá gửi khách. Báo giá cũ không có trường này được đọc là báo giá kỹ thuật.
 * Gia công và FTK là hai loại phòng KHSXKD lập thêm (GY-0006).
 */
export type QuoteType = 'KY_THUAT' | 'GIA_CONG' | 'FTK';

export const QUOTE_TYPES: readonly QuoteType[] = ['KY_THUAT', 'GIA_CONG', 'FTK'];

export const QUOTE_TYPE_LABELS: Record<QuoteType, string> = {
  KY_THUAT: 'Báo giá kỹ thuật',
  GIA_CONG: 'Báo giá gia công',
  FTK: 'Báo giá FTK'
};

export function isQuoteType(value: unknown): value is QuoteType {
  return value === 'KY_THUAT' || value === 'GIA_CONG' || value === 'FTK';
}

/** Thiếu trường hoặc giá trị lạ: đọc như báo giá kỹ thuật, không làm hỏng bản ghi cũ. */
export function readQuoteType(value: unknown): QuoteType {
  return isQuoteType(value) ? value : 'KY_THUAT';
}

export function quoteTypeLabel(value: unknown): string {
  return QUOTE_TYPE_LABELS[readQuoteType(value)];
}

/** Gợi ý theo phân loại đơn; người lập vẫn chọn lại được, kể cả FTK. */
export function defaultQuoteType(orderType: string | undefined): QuoteType {
  if (orderType === 'GIA_CONG_MOI' || orderType === 'GIA_CONG_CU') return 'GIA_CONG';
  return 'KY_THUAT';
}

export function quotePrintTitle(value: unknown): string {
  const type = readQuoteType(value);
  if (type === 'GIA_CONG') return 'BẢNG BÁO GIÁ GIA CÔNG';
  if (type === 'FTK') return 'BẢNG BÁO GIÁ FTK';
  return 'BẢNG BÁO GIÁ KỸ THUẬT & THƯƠNG MẠI';
}
