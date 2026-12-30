/**
 * Các trường được đưa vào liên kết gửi khách (erp_signing_tokens): chỉ những gì trang ký và bản in của trang ký đọc.
 * Dùng chung cho trình duyệt (lúc lập liên kết) và máy chủ (lúc làm mới). Thêm trường mới vào báo giá, hợp đồng
 * thì mặc định không gửi khách, muốn gửi phải ghi vào đây.
 */
type Doc = Record<string, unknown>;

/** Nội dung hợp đồng khách ký. */
export const TERM_KEYS: readonly string[] = [
  'code', 'signDate', 'period', 'partnerName', 'customerName', 'partnerTaxId', 'partnerAddress', 'partnerRep', 'partnerPosition',
  'partnerPhone', 'partnerBank', 'description', 'items', 'itemsSummary', 'subtotalValue', 'subtotal', 'taxAmount', 'value',
  'totalValue', 'paymentTerms', 'deliveryLocation', 'warrantyMonths'
];
/** Danh sách chứng từ con có chữ ký khách riêng. */
export const LIST_KEYS: readonly string[] = ['annexes', 'acceptances', 'paymentRequests'];
/** Hợp đồng. */
export const PUBLIC_KEYS: readonly string[] = [
  ...TERM_KEYS, ...LIST_KEYS, 'liquidation', 'partyASignature', 'partyBSignature', 'status', 'paidAmount', 'remainingAmount', 'updatedAt'
];
/** Báo giá. Rules còn so totalAmount, items, customerName, code, subtotal, paymentTerms với báo giá gốc. */
export const QUOTE_PUBLIC_KEYS: readonly string[] = [
  'code', 'date', 'validUntil', 'customerName', 'customerTaxId', 'customerAddress', 'customerRep', 'customerPosition', 'customerPhone',
  'subject', 'items', 'subtotal', 'totalDiscount', 'vatRate', 'vatAmount', 'totalAmount', 'deliveryTerms', 'paymentTerms',
  'warrantyTerms', 'maintenanceTerms', 'status', 'version', 'partyASignature', 'partyBSignature', 'updatedAt',
  'quoteType'
];

export function publicPayload(docType: 'quote' | 'contract', source: Doc): Doc {
  const keys = docType === 'quote' ? QUOTE_PUBLIC_KEYS : PUBLIC_KEYS;
  const out: Doc = {};
  for (const key of ['id', 'entity', ...keys]) if (source[key] !== undefined) out[key] = source[key];
  return out;
}
