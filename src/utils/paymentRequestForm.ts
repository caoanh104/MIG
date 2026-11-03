export interface PaymentRequestDraft {
  contractId: string;
  amount: number;
  milestone: string;
  dueDate: string;
}

/** Trả về câu tiếng Việt nếu phiếu đề nghị thu chưa đủ dữ liệu. */
export function paymentRequestIssues(draft: PaymentRequestDraft): string | null {
  if (!draft.contractId.trim()) {
    return 'Chọn hợp đồng trước khi tạo đề nghị thu tiền.';
  }
  if (!draft.milestone.trim()) {
    return 'Nhập đợt thanh toán.';
  }
  if (!Number.isFinite(draft.amount) || draft.amount <= 0) {
    return 'Nhập số tiền đề nghị thu lớn hơn 0.';
  }
  if (!/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(draft.dueDate.trim())) {
    return 'Nhập hạn thanh toán theo dạng DD/MM/YYYY.';
  }
  return null;
}
