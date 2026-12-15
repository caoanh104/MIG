export const CHART_STALE_MESSAGE = 'Danh mục vừa được người khác sửa, vui lòng tải lại.';

/** true khi chứng từ trên máy chủ không còn đúng bản client đã đọc. Chuỗi rỗng nghĩa là chưa có chứng từ. */
export function chartRevisionStale(
  storedUpdatedAt: string | null | undefined,
  expectedUpdatedAt: string | null | undefined
): boolean {
  return (storedUpdatedAt || '') !== (expectedUpdatedAt || '');
}

// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
