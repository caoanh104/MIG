/**
 * Quyết định cấp quyền tải tệp hỗ trợ.
 * Hàm Cloud Function chỉ gắn claim; Storage rules kiểm tra claim, không đọc Firestore.
 * Claim cũ (admin, role, migStaff, passwordResetRequired, ...) phải được giữ nguyên.
 */

export const GRANT_TTL_MS = 10 * 60 * 1000;
export const MAX_ATTACHMENT_BYTES = 100 * 1024 * 1024;
export const MAX_FILES_PER_GRANT = 10;

export const ALLOWED_CONTENT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
] as const;

const ALLOWED = new Set<string>(ALLOWED_CONTENT_TYPES);
const LEAF = /^[A-Za-z0-9_.-]{8,160}$/;
const TICKET_ID = /^GY-[0-9]{4,8}$/;
const BLOCKED_PROFILE = new Set(['LOCKED', 'DELETED', 'PENDING']);
const OPERATOR_EMAILS = new Set(['admin@mig.com.vn', 'caoanh104@gmail.com']);

export type GrantCode =
  | 'unauthenticated'
  | 'permission-denied'
  | 'not-found'
  | 'invalid-argument';

export type GrantDecision =
  | { ok: true; expiresAt: number }
  | { ok: false; code: GrantCode; message: string };

export interface UploadFileIntent {
  leaf: string;
  contentType: string;
  size: number;
}

export interface UploadGrantInput {
  signedIn: boolean;
  emailVerified: boolean;
  email: string;
  uid: string;
  lockedClaim: boolean;
  adminClaim: boolean;
  supportClaim: boolean;
  tokenRole: string;
  profileStatus: string | null;
  ticketExists: boolean;
  ticketId: string;
  reporterUid: string;
  assigneeUid: string;
  files: UploadFileIntent[];
  nowMs: number;
}

export function fileIntentIssue(file: UploadFileIntent): string | null {
  if (!file || typeof file.leaf !== 'string' || !LEAF.test(file.leaf)) {
    return 'Tên tệp không hợp lệ.';
  }
  if (typeof file.contentType !== 'string' || !ALLOWED.has(file.contentType)) {
    return 'Chỉ nhận ảnh (png, jpg, webp, heic) và video (mp4, webm, mov).';
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size >= MAX_ATTACHMENT_BYTES) {
    return 'Tệp vượt quá 100 MB hoặc đang trống.';
  }
  return null;
}

export function isSupportOperator(input: {
  adminClaim: boolean;
  supportClaim: boolean;
  tokenRole: string;
  email: string;
  emailVerified: boolean;
}): boolean {
  if (input.adminClaim || input.supportClaim) return true;
  if (input.tokenRole === 'SUPREME_ADMIN' || input.tokenRole === 'SUPPORT') return true;
  const email = input.email.trim().toLowerCase();
  return input.emailVerified && OPERATOR_EMAILS.has(email);
}

function deny(code: GrantCode, message: string): GrantDecision {
  return { ok: false, code, message };
}

export function decideSupportUploadGrant(input: UploadGrantInput): GrantDecision {
  if (!input.signedIn || !input.uid) {
    return deny('unauthenticated', 'Cần đăng nhập trước khi đính kèm tệp.');
  }
  if (!TICKET_ID.test(input.ticketId || '')) {
    return deny('invalid-argument', 'Mã phiếu không hợp lệ.');
  }
  if (input.lockedClaim) {
    return deny('permission-denied', 'Tài khoản đang bị khóa.');
  }
  if (!input.emailVerified) {
    return deny('permission-denied', 'Email chưa được xác minh.');
  }
  if (input.profileStatus && BLOCKED_PROFILE.has(input.profileStatus)) {
    return deny('permission-denied', 'Tài khoản đang bị khóa hoặc chưa được kích hoạt.');
  }
  if (!Array.isArray(input.files) || input.files.length > MAX_FILES_PER_GRANT) {
    return deny('invalid-argument', 'Mỗi lần chỉ gửi tối đa 10 tệp.');
  }
  for (const file of input.files) {
    const issue = fileIntentIssue(file);
    if (issue) return deny('invalid-argument', issue);
  }
  if (!input.ticketExists) {
    return deny('not-found', 'Không thấy phiếu. Hãy tạo phiếu trước khi tải tệp.');
  }
  const allowed =
    input.reporterUid === input.uid ||
    (input.assigneeUid !== '' && input.assigneeUid === input.uid) ||
    isSupportOperator({
      adminClaim: input.adminClaim,
      supportClaim: input.supportClaim,
      tokenRole: input.tokenRole,
      email: input.email,
      emailVerified: input.emailVerified,
    });
  if (!allowed) {
    return deny('permission-denied', 'Bạn không được đính kèm tệp vào phiếu này.');
  }
  return { ok: true, expiresAt: input.nowMs + GRANT_TTL_MS };
}

/** Giữ mọi claim hiện có. Chỉ thêm hoặc gia hạn quyền tải của một phiếu. */
export function mergeUploadGrant(
  existing: Record<string, unknown> | null | undefined,
  ticketId: string,
  expiresAt: number
): Record<string, unknown> {
  return {
    ...(existing || {}),
    migUploadTicket: ticketId,
    migUploadExp: expiresAt,
  };
}
