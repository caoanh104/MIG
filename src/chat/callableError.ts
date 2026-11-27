// Thông báo lỗi từ Cloud Function callable để hiện cho người dùng.
// Firebase JS SDK gắn thêm mã HTTP vào cuối message (ví dụ "... [503]"); người dùng không cần thấy.

/** Bỏ đuôi " [NNN]" mà SDK thêm vào message lỗi callable. */
export function cleanCallableMessage(message: string | null | undefined): string {
  return String(message || '').replace(/\s*\[\d{3}\]\s*$/, '').trim();
}

/** Message của lỗi callable, đã bỏ mã HTTP. */
export function callableErrorMessage(error: unknown): string {
  return cleanCallableMessage(error instanceof Error ? error.message : '');
}
