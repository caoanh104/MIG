/**
 * Phần hợp đồng được ghi khi kế toán thu tiền (lập, xác nhận phiếu thu, nhập số hóa đơn).
 * Chỉ ghi các trường thu tiền, không ghi lại cả hợp đồng: rules cho kế toán có hồ sơ "Mọi công ty" cập nhật đúng các trường này
 * (firestore.rules, commercialQuoteContractWrite), và bản hợp đồng cũ trên máy không đè lên nội dung người khác vừa sửa.
 */
export const CONTRACT_COLLECTION_FIELDS = [
  'paidAmount',
  'remainingAmount',
  'status',
  'liquidation',
  'paymentRequests',
  'updatedAt'
] as const;

/** Trường rules bắt buộc có; hợp đồng cũ thiếu thì bù từ bản đang mở. */
const REQUIRED_FIELDS = ['code', 'customerName', 'subtotal', 'taxAmount', 'totalValue', 'entity'] as const;

interface CollectedContract {
  id: string;
  partnerName?: string;
  value: number;
  subtotalValue?: number;
  paidAmount?: number;
}

/** `stored` là hợp đồng đang có trên máy chủ; chưa có thì ghi đủ hợp đồng như trước. */
export function contractCollectionWrite(
  contract: CollectedContract,
  docId: string,
  stored: Record<string, unknown> | undefined
): Record<string, unknown> {
  const full: Record<string, unknown> = {
    ...contract,
    id: docId,
    customerName: contract.partnerName,
    subtotal: contract.subtotalValue ?? contract.value,
    totalValue: contract.value,
    remainingAmount: Math.max(0, contract.value - (contract.paidAmount || 0))
  };
  delete full.signToken;
  if (!stored) return full;
  const payload: Record<string, unknown> = { id: docId };
  for (const key of CONTRACT_COLLECTION_FIELDS) {
    if (full[key] === undefined) continue;
    // Danh sách đợt thanh toán rỗng thêm vào hợp đồng chưa có trường này là thay đổi thừa.
    if (key === 'paymentRequests' && stored[key] === undefined && (full[key] as unknown[]).length === 0) continue;
    payload[key] = full[key];
  }
  for (const key of REQUIRED_FIELDS) {
    if (stored[key] === undefined && full[key] !== undefined) payload[key] = full[key];
  }
  return payload;
}
