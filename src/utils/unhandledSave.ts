/**
 * Lưới đỡ cho các nút lưu không tự bắt lỗi (nhiều nút ở KD02, KD04, KD05, KD07, tài sản, lập báo giá, hợp đồng):
 * máy chủ từ chối thì trước đây bấm xong không có thông báo nào. Trả về câu báo, hoặc null nếu không phải lỗi lưu.
 */
import { saveErrorText } from './saveErrorText';

const WRITE = new Set(['create', 'update', 'delete', 'write']);
const VIETNAMESE = /[ăâđêôơưàáạảãằắặẳẵầấậẩẫèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i;
const FALLBACK = 'Chưa lưu được. Thử lại sau, hoặc báo quản trị nếu vẫn lỗi.';

export function unhandledSaveText(reason: unknown): string | null {
  const text = reason instanceof Error ? reason.message.trim() : '';
  if (!text) return null;
  if (text.startsWith('{')) {
    try {
      const info = JSON.parse(text) as { operationType?: unknown };
      return WRITE.has(String(info.operationType)) ? `Chưa lưu. ${saveErrorText(reason, FALLBACK)}` : null;
    } catch {
      return null;
    }
  }
  const code = String((reason as { code?: unknown }).code || '');
  if (/permission-denied/.test(code)) return `Chưa lưu. ${saveErrorText(reason, FALLBACK)}`;
  // Câu tiếng Việt do phần mềm tự ném ra (thiếu quyền, thiếu dữ liệu): hiện nguyên văn. Lỗi của thư viện thì bỏ qua.
  return VIETNAMESE.test(text) && text.length <= 400 ? text : null;
}
