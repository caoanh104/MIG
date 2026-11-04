import { parseViDate } from './viDate';

export interface PaymentRequestDraft {
  contractId: string;
  amount: number;
  milestone: string;
  dueDate: string;
}

/** Chuẩn hóa hạn thanh toán tự do (15-11-2026, 15.11.2026, 2026-11-15) về DD/MM/YYYY. */
export function normalizeViDueDate(value: string): string {
  const text = String(value || '').trim();
  const local = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const day = local ? local[1] : iso ? iso[3] : '';
  const month = local ? local[2] : iso ? iso[2] : '';
  const year = local ? local[3] : iso ? iso[1] : '';
  if (!day || !month || !year) return '';
  const normalized = `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year}`;
  return parseViDate(normalized) ? normalized : '';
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
  if (!normalizeViDueDate(draft.dueDate)) {
    return 'Nhập hạn thanh toán theo dạng DD/MM/YYYY.';
  }
  return null;
}
