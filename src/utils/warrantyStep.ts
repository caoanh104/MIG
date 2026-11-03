const WARRANTY_STEP_LABELS: Record<string, string> = {
  RECEIVED: '1. Tiếp nhận',
  CLASSIFIED: '2. Phân loại',
  QUOTED: '3. Báo giá',
  PROCESSING: '4. Xử lý KT',
  COMPLETED: '5. Hoàn tất',
  DELIVERED: '6. Trả khách',
  CLOSED: '7. Đóng phiếu'
};

export function warrantyStepLabel(step: string): string {
  return WARRANTY_STEP_LABELS[step] || step;
}
