/**
 * Số tiền gợi ý khi lập biên bản nghiệm thu và đề nghị thanh toán: phần còn lại của hợp đồng, không phải cả hợp đồng.
 * Hàm thuần, chỉ gợi ý; người lập sửa lại được.
 */
interface PaperContract {
  value?: number;
  paidAmount?: number;
  acceptances?: ReadonlyArray<{ type?: string; acceptedValue?: number; approvalStatus?: string }> | null;
  paymentRequests?: ReadonlyArray<{ requestedAmount?: number; status?: string }> | null;
}

const vnd = (value: unknown) => Math.max(0, Math.round(Number(value) || 0));

/** Đã nghiệm thu (hoặc đã bàn giao) theo từng loại biên bản; biên bản bị trả lại không tính. */
export function acceptedSoFar(contract: PaperContract, type: string): number {
  return (contract.acceptances || [])
    .filter((item) => (item.type || 'ACCEPTANCE') === type && item.approvalStatus !== 'REJECTED')
    .reduce((sum, item) => sum + vnd(item.acceptedValue), 0);
}

export function remainingToAccept(contract: PaperContract, type: string): number {
  return Math.max(0, vnd(contract.value) - acceptedSoFar(contract, type));
}

/** Còn được đề nghị: còn nợ trừ các đề nghị đang chờ thu. */
export function remainingToRequest(contract: PaperContract): number {
  const open = (contract.paymentRequests || [])
    .filter((item) => item.status !== 'PAID' && item.status !== 'REJECTED')
    .reduce((sum, item) => sum + vnd(item.requestedAmount), 0);
  return Math.max(0, vnd(contract.value) - vnd(contract.paidAmount) - open);
}
