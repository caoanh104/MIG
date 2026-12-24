/**
 * Nút "Lập báo giá" trên cơ hội luôn ghi vào một báo giá có mã bản ghi cố định theo cơ hội.
 * Bấm lần hai mà không chặn thì báo giá đã trình, đã gửi khách hoặc đã lên hợp đồng bị ghi đè:
 * đổi số báo giá, đổi giá và quay về "chờ duyệt". Hàm thuần.
 */
export const leadQuoteId = (leadId: string) => `qt-from-${leadId}`;

/** Câu báo khi cơ hội đã có báo giá lập từ nút này; '' khi được lập mới. */
export function leadQuoteBlock(
  lead: { code?: string },
  existing: { code?: string } | null | undefined
): string {
  if (!existing) return '';
  const quote = existing.code ? ` ${existing.code}` : '';
  return `Cơ hội ${lead.code || ''} đã có báo giá${quote}. Mở mục Báo giá để xem, sửa giá hoặc trình lại; không lập đè ở đây.`.replace('  ', ' ');
}
