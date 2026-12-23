/**
 * Câu báo cho người dùng khi lưu thất bại.
 *
 * Lớp ghi Firestore (handleFirestoreError ở src/lib/firebase.ts) ném lỗi dạng chuỗi JSON có mã kỹ thuật,
 * email, đường dẫn tài liệu. Không đưa nguyên văn lên màn hình: rules từ chối thì báo rõ là thiếu quyền,
 * mất mạng thì báo mất mạng. Câu tiếng Việt do chính phần mềm ném ra thì giữ nguyên.
 */
export const NO_PERMISSION_TEXT =
  'Tài khoản của bạn chưa được cấp quyền cho thao tác này. Nếu đây là việc của bạn, nhờ quản trị kiểm tra phòng ban, pháp nhân và chức danh trên hồ sơ.';

export const OFFLINE_TEXT = 'Mất kết nối khi lưu. Kiểm tra mạng rồi thử lại.';

const DENIED = /permission|insufficient|unauthenticated/i;
const OFFLINE = /offline|unavailable|network|deadline|failed to fetch/i;

function rawText(error: unknown): string {
  if (error instanceof Error) return error.message.trim();
  return typeof error === 'string' ? error.trim() : '';
}

export function saveErrorText(error: unknown, fallback: string): string {
  const text = rawText(error);
  const code = String((error as { code?: unknown } | null)?.code || '');
  if (text.startsWith('{')) {
    let detail = '';
    try {
      const parsed = JSON.parse(text) as { error?: unknown };
      detail = typeof parsed.error === 'string' ? parsed.error : '';
    } catch {
      detail = '';
    }
    if (DENIED.test(detail)) return NO_PERMISSION_TEXT;
    if (OFFLINE.test(detail)) return OFFLINE_TEXT;
    return fallback;
  }
  if (DENIED.test(code) || /missing or insufficient permissions|permission[-_ ]denied/i.test(text)) return NO_PERMISSION_TEXT;
  if (OFFLINE.test(code) || /client is offline|failed to fetch|network error/i.test(text)) return OFFLINE_TEXT;
  return text || fallback;
}
