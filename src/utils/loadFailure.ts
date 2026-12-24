/**
 * Phân biệt lỗi "không tải được một phần của ứng dụng" với lỗi dữ liệu.
 *
 * Mỗi phân hệ lớn nằm trong một tệp tải theo nhu cầu. Sau khi phát hành bản mới, tệp của bản cũ
 * không còn trên máy chủ: người đang mở sẵn trang bấm sang phân hệ chưa tải sẽ gặp lỗi này.
 * Mất mạng giữa chừng cũng cho đúng thông báo đó, nên không tự tải lại trang (tải lại lúc mất mạng
 * làm mất luôn màn hình đang mở); chỉ nói rõ nguyên nhân và để người dùng bấm tải lại.
 */
const LOAD_FAILURE_PATTERNS: readonly RegExp[] = [
  /dynamically imported module/i, // Chrome, Edge, Firefox
  /importing a module script failed/i, // Safari
  /unable to preload css/i, // Vite
  /chunkloaderror|loading chunk/i,
  /expected a javascript.*module script/i
];

export function isLoadFailure(error: unknown): boolean {
  const text =
    error instanceof Error ? `${error.name} ${error.message}` : typeof error === 'string' ? error : '';
  return LOAD_FAILURE_PATTERNS.some((pattern) => pattern.test(text));
}

export const DATA_FAILURE_TEXT =
  'Dữ liệu vừa tải thiếu một số trường bắt buộc. Phần còn lại của hệ thống vẫn dùng được. Hãy tải lại trang để thử tiếp.';

/** Lời giải thích hiện trong khung báo lỗi. `online` lấy từ navigator.onLine. */
export function failureExplanation(loadFailure: boolean, online: boolean): string {
  if (!loadFailure) return DATA_FAILURE_TEXT;
  if (!online) return 'Máy đang mất kết nối mạng nên chưa tải được phần này. Kiểm tra mạng rồi bấm Tải lại trang.';
  return 'Chưa tải được phần này. Thường là do phần mềm vừa có bản mới hoặc mạng chập chờn. Bấm Tải lại trang để dùng bản mới nhất.';
}
