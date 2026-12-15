/**
 * Phân hệ tạm ẩn trên web thật vì quy tắc Firestore của chúng chưa phát hành được.
 * Google giới hạn tổng kích thước quy tắc sau biên dịch là 256.000 byte; bản đủ năm phân hệ mới
 * (sau khi rút gọn tên) vẫn khoảng 288.800 byte. Khi viết lại quy tắc 24 và 27 cho gọn
 * và phát hành được, xóa mã khỏi danh sách này.
 */
export const HELD_SUBSYSTEMS: readonly string[] = ['24_CHAM_CONG', '27_HANH_CHINH'];

export function isHeldSubsystem(code: string): boolean {
  return HELD_SUBSYSTEMS.includes(code);
}

export function visibleSubsystems<T extends { code: string }>(list: readonly T[]): T[] {
  return list.filter((s) => !isHeldSubsystem(s.code));
}
