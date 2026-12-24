/**
 * Đổi lỗi kỹ thuật thành câu tiếng Việt để hiện cho người dùng.
 *
 * - Lỗi ghi Firestore được ném dưới dạng chuỗi JSON (handleFirestoreError trong src/lib/firebase.ts),
 *   trong đó có email và mã người dùng: không bao giờ hiện nguyên chuỗi này.
 * - Lỗi của Firebase Auth là câu tiếng Anh kèm mã (auth/...).
 * - Câu tiếng Việt do ứng dụng hoặc hàm máy chủ tự viết thì giữ nguyên.
 */
const VIETNAMESE_LETTER = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

export const NO_PERMISSION_TEXT =
  'Tài khoản của bạn chưa được cấp quyền cho thao tác này. Liên hệ quản trị viên nếu cần.';
export const NETWORK_TEXT = 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
export const SIGNED_OUT_TEXT = 'Phiên đăng nhập đã hết. Hãy đăng nhập lại.';
export const BUSY_TEXT = 'Hệ thống đang bận. Thử lại sau ít phút.';

const AUTH_MESSAGES: ReadonlyArray<[string, string]> = [
  ['popup-closed-by-user', 'Bạn đã đóng cửa sổ đăng nhập Google trước khi hoàn tất. Bấm đăng nhập để thử lại.'],
  ['cancelled-popup-request', 'Bạn đã đóng cửa sổ đăng nhập Google trước khi hoàn tất. Bấm đăng nhập để thử lại.'],
  ['popup-blocked', 'Trình duyệt đang chặn cửa sổ đăng nhập Google. Hãy cho phép cửa sổ bật lên rồi thử lại.'],
  ['network-request-failed', NETWORK_TEXT],
  ['too-many-requests', 'Bạn đã thử quá nhiều lần. Chờ vài phút rồi thử lại.'],
  ['invalid-email', 'Địa chỉ email không hợp lệ.'],
  ['missing-email', 'Vui lòng nhập địa chỉ email.'],
  ['user-not-found', 'Không gửi được email. Kiểm tra lại địa chỉ email đã nhập.'],
  ['unauthorized-domain', 'Địa chỉ trang này chưa được phép đăng nhập bằng Google. Liên hệ quản trị viên.'],
  ['operation-not-allowed', 'Cách đăng nhập này chưa được bật. Liên hệ quản trị viên.'],
  ['account-exists-with-different-credential', 'Email này đã đăng ký bằng cách đăng nhập khác.'],
  ['user-token-expired', SIGNED_OUT_TEXT],
  ['requires-recent-login', 'Phiên đăng nhập đã cũ. Hãy đăng nhập lại rồi thử tiếp.']
];

function classify(text: string): string | null {
  const lower = text.toLowerCase();
  for (const [code, message] of AUTH_MESSAGES) {
    if (lower.includes(code)) return message;
  }
  if (lower.includes('permission') || lower.includes('insufficient')) return NO_PERMISSION_TEXT;
  if (lower.includes('unauthenticated')) return SIGNED_OUT_TEXT;
  if (
    lower.includes('offline') ||
    lower.includes('unavailable') ||
    lower.includes('failed to fetch') ||
    lower.includes('network')
  ) {
    return NETWORK_TEXT;
  }
  if (lower.includes('deadline') || lower.includes('resource-exhausted') || lower.includes('quota')) return BUSY_TEXT;
  return null;
}

/**
 * Đăng nhập thất bại không phải do sai mật khẩu: mất mạng hoặc bị giới hạn vì thử quá nhiều lần.
 * Trả về câu báo đúng nguyên nhân; null nếu là lỗi khác (sai mật khẩu, tài khoản không có...).
 */
export function signInOutageMessage(code: unknown): string | null {
  const text = String(code || '').toLowerCase();
  if (text.includes('network-request-failed')) return NETWORK_TEXT;
  if (text.includes('too-many-requests')) return 'Bạn đã thử quá nhiều lần. Chờ vài phút rồi thử lại.';
  return null;
}

/** Phần lỗi gốc nằm trong chuỗi JSON của handleFirestoreError, hoặc chuỗi rỗng nếu không phải dạng đó. */
function innerFirestoreError(raw: string): string | null {
  if (!raw.trimStart().startsWith('{')) return null;
  try {
    const parsed = JSON.parse(raw) as { error?: unknown };
    return typeof parsed.error === 'string' ? parsed.error : '';
  } catch {
    return '';
  }
}

export function friendlyError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const code = String((error as { code?: unknown } | null)?.code || '');
  const inner = innerFirestoreError(raw);
  if (inner !== null) return classify(inner) || fallback;
  const known = classify(`${code} ${raw}`);
  // Câu tiếng Việt do ứng dụng hoặc hàm máy chủ viết sẵn: giữ nguyên, kể cả khi có chữ "network".
  if (raw && VIETNAMESE_LETTER.test(raw) && !/^firebase:/i.test(raw.trim())) return raw;
  return known || fallback;
}
