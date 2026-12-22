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

/** Tài liệu trong phiếu góp ý: đuôi tệp phải đúng loại. Khớp supportDocOk() trong storage.rules. */
export const MAX_SUPPORT_DOCUMENT_BYTES = 20 * 1024 * 1024;
export const SUPPORT_DOCUMENT_TYPES: Readonly<Record<string, string>> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
  csv: 'text/csv',
};
/** Đuôi không nhận dù khai là ảnh. Khớp supportNameOk() trong storage.rules. */
const BLOCKED_SUPPORT_FILE = /\.(html|htm|xhtml|mht|mhtml|svg|xml|js|mjs|vbs|ps1|bat|cmd|sh|hta|lnk|exe|msi|com|scr|dll|jar|apk|xlsm|xlsb|xltm|xlam|docm|dotm|pptm)$/i;
const SUPPORT_DOCUMENTS = new Set<string>(Object.values(SUPPORT_DOCUMENT_TYPES));
const LEAF = /^[A-Za-z0-9_.-]{8,160}$/;
const TICKET_ID = /^GY-[0-9]{4,8}$/;
const BLOCKED_PROFILE = new Set(['LOCKED', 'DELETED', 'PENDING']);

export const UPLOAD_GRANT_SERVICE_ACCOUNT =
  'mig-upload-grant@leafy-summer-428518-c1.iam.gserviceaccount.com';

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
  /** Trusted decision from CURRENT MIG employee record, never shared JWT flags. */
  migOperatorApproved?: boolean;
  ticketExists: boolean;
  ticketId: string;
  reporterUid: string;
  assigneeUid: string;
  ticketStatus: string;
  files: UploadFileIntent[];
  nowMs: number;
}

export function fileIntentIssue(file: UploadFileIntent): string | null {
  if (!file || typeof file.leaf !== 'string' || !LEAF.test(file.leaf)) {
    return 'Tên tệp không hợp lệ.';
  }
  if (BLOCKED_SUPPORT_FILE.test(file.leaf)) {
    return 'Chỉ nhận ảnh, video và tài liệu. Không nhận tệp web, tệp chạy được hoặc tệp có macro.';
  }
  const ext = file.leaf.slice(file.leaf.lastIndexOf('.') + 1).toLowerCase();
  const documentName = Object.prototype.hasOwnProperty.call(SUPPORT_DOCUMENT_TYPES, ext);
  if (documentName || (typeof file.contentType === 'string' && SUPPORT_DOCUMENTS.has(file.contentType))) {
    if (!documentName || SUPPORT_DOCUMENT_TYPES[ext] !== file.contentType) {
      return 'Tên tệp không khớp loại tài liệu.';
    }
    if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_SUPPORT_DOCUMENT_BYTES) {
      return 'Tệp vượt quá 20 MB hoặc đang trống.';
    }
    return null;
  }
  if (typeof file.contentType !== 'string' || !ALLOWED.has(file.contentType)) {
    return 'Chỉ nhận ảnh, video (mp4, webm, mov) và tài liệu Excel (xlsx, xls), Word (docx), PDF, csv.';
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size >= MAX_ATTACHMENT_BYTES) {
    return 'Tệp vượt quá 100 MB hoặc đang trống.';
  }
  return null;
}

export interface StaffProfileDoc {
  exists: boolean;
  accountKind?: string;
  status?: string;
}

/** uid doc trước. Hồ sơ khách hoặc không có bản ghi thì theo erp_user_by_email.profileId. */
export function resolvedStaffStatus(uidDoc: StaffProfileDoc, indexedDoc: StaffProfileDoc | null): string | null {
  if (uidDoc.exists && uidDoc.accountKind !== 'CUSTOMER') {
    return uidDoc.status ?? '';
  }
  if (!indexedDoc?.exists || indexedDoc.accountKind === 'CUSTOMER') return null;
  return indexedDoc.status ?? '';
}

/** Phiếu đóng trong mã nguồn: CLOSED và các tên cũ cùng nghĩa. */
export function isClosedSupportTicket(status: string): boolean {
  const key = status.trim().toLowerCase();
  return key === 'closed' || key === 'da-dong' || key === 'đã đóng';
}

/** No foreign-app JWT operator flag or hard-coded email can grant MIG access. */
export function isSupportOperator(input: Pick<UploadGrantInput, 'migOperatorApproved'>): boolean {
  return input.migOperatorApproved === true;
}


/** Current MIG role bound to the verified Auth email, never merely a shared JWT claim. */
export function migSupportOperatorApproved(
  profile: { email?: string; accountKind?: string; uidAccountKind?: string; status?: string; role?: string; departmentCode?: string } | null | undefined,
  authEmail: string,
): boolean {
  if (!profile || typeof profile.email !== 'string' || typeof authEmail !== 'string') return false;
  const verified = authEmail.trim().toLowerCase();
  const persisted = profile.email.trim().toLowerCase();
  if (!verified.includes('@') || persisted === '' || persisted !== verified) return false;
  // Explicit CUSTOMER UID records win over a separate email-index staff record.
  if (profile.uidAccountKind === 'CUSTOMER') return false;
  const kind = profile.accountKind || '';
  if (kind !== '' && kind !== 'STAFF') return false;
  const status = profile.status || '';
  if (status !== '' && status !== 'ACTIVE') return false;
  return profile.role === 'SUPREME_ADMIN' || profile.role === 'SUPPORT' ||
    profile.departmentCode === 'PHONG_CSKH_BAO_HANH';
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
  const operator = isSupportOperator(input);
  if (isClosedSupportTicket(input.ticketStatus || '') && !operator) {
    return deny('permission-denied', 'Phiếu đã đóng. Chỉ đội hỗ trợ mới đính kèm thêm tệp.');
  }
  const allowed =
    input.reporterUid === input.uid ||
    (input.assigneeUid !== '' && input.assigneeUid === input.uid) ||
    operator;
  if (!allowed) {
    return deny('permission-denied', 'Bạn không được đính kèm tệp vào phiếu này.');
  }
  return { ok: true, expiresAt: input.nowMs + GRANT_TTL_MS };
}

export const ORDER_READ_TTL_MS = 10 * 60 * 1000;
export const ORDER_MAX_ATTACHMENT_BYTES = 30 * 1024 * 1024;

export const ORDER_CONTENT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;

const ORDER_ALLOWED = new Set<string>(ORDER_CONTENT_TYPES);
const ORDER_ID = /^[A-Za-z0-9_-]{4,128}$/;
const ORDER_COLLECTION_DEPARTMENTS: Record<string, readonly string[]> = {
  erp_order_acceptance: ['PHONG_QA_QC', 'KHOI_SAN_XUAT_MES', 'PHONG_KINH_DOANH', 'PHONG_MUA_HANG_KHO'],
  erp_order_lots: ['PHONG_QA_QC'],
  erp_order_shipments: ['PHONG_MUA_HANG_KHO', 'PHONG_KINH_DOANH'],
  // Lưu đồ V10.03 bước IV: Kinh doanh lưu PO của khách và bản hợp đồng đã ký (contractFiles trên hợp đồng).
  erp_contracts: ['PHONG_KINH_DOANH'],
};

export interface OrderUploadGrantInput {
  signedIn: boolean;
  emailVerified: boolean;
  uid: string;
  lockedClaim: boolean;
  adminClaim: boolean;
  tokenRole: string;
  profileStatus: string | null;
  departmentCode: string;
  entity: string;
  role: string;
  collectionName: string;
  recordId: string;
  recordExists: boolean;
  recordEntity: string;
  /** uid đã ghi hồ sơ, để người tải lên xin quyền đọc. */
  recordActorUid?: string;
  mode?: 'upload' | 'read';
  files: UploadFileIntent[];
  nowMs: number;
}

export function orderFileIntentIssue(file: UploadFileIntent): string | null {
  if (!file || typeof file.leaf !== 'string' || !LEAF.test(file.leaf)) return 'Tên tệp không hợp lệ.';
  if (typeof file.contentType !== 'string' || !ORDER_ALLOWED.has(file.contentType)) {
    return 'Chỉ nhận ảnh, PDF, Word hoặc Excel.';
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size >= ORDER_MAX_ATTACHMENT_BYTES) {
    return 'Tệp vượt quá 30 MB hoặc đang trống.';
  }
  return null;
}

// Firebase Auth belongs to multiple applications. Only CURRENT MIG employee
// profile fields may authorize Board access to a MIG order attachment.
function orderBoard(input: OrderUploadGrantInput): boolean {
  return input.role === 'SUPREME_ADMIN' ||
    input.departmentCode === 'BAN_TONG_GIAM_DOC';
}

/** ALL chỉ khớp pháp nhân, giống actorBroad. Phòng ban và vai trò vẫn phải đúng. */
function entityCoversRecord(input: OrderUploadGrantInput): boolean {
  return orderBoard(input) || input.entity === 'ALL' || input.entity === input.recordEntity;
}

/**
 * Đọc một hồ sơ: Ban TGĐ, kế toán cùng pháp nhân, trưởng phòng KD, phòng phụ trách,
 * hoặc đúng người đã ghi hồ sơ này. Claim phát ra chỉ cho recordId này.
 */
export function canReadOrderFiles(input: OrderUploadGrantInput): boolean {
  if (!entityCoversRecord(input)) return false;
  if (orderBoard(input)) return true;
  if (!input.role) return false;
  if (input.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN') return true;
  if (input.role === 'DEPT_HEAD' && input.departmentCode === 'PHONG_KINH_DOANH') return true;
  const departments = ORDER_COLLECTION_DEPARTMENTS[input.collectionName] || [];
  if (departments.includes(input.departmentCode)) return true;
  return Boolean(input.recordActorUid) && input.recordActorUid === input.uid;
}

export function decideOrderUploadGrant(input: OrderUploadGrantInput): GrantDecision {
  const mode = input.mode === 'read' ? 'read' : 'upload';
  if (!input.signedIn || !input.uid) return deny('unauthenticated', 'Cần đăng nhập trước khi đính kèm tệp.');
  if (!ORDER_ID.test(input.recordId || '')) return deny('invalid-argument', 'Mã hồ sơ không hợp lệ.');
  if (!Object.prototype.hasOwnProperty.call(ORDER_COLLECTION_DEPARTMENTS, input.collectionName || '')) {
    return deny('invalid-argument', 'Collection chứng từ không hợp lệ.');
  }
  if (input.lockedClaim) return deny('permission-denied', 'Tài khoản đang bị khóa.');
  if (!input.emailVerified) return deny('permission-denied', 'Email chưa được xác minh.');
  const profileStatus = input.profileStatus ?? '';
  if (profileStatus !== '' && profileStatus !== 'ACTIVE') {
    return deny('permission-denied', 'Tài khoản đang bị khóa hoặc chưa được kích hoạt.');
  }
  // A shared-project admin token is never a substitute for a MIG profile.
  // The callable verifies the profile-to-Auth email binding before this step.
  if (!input.role) {
    return deny('permission-denied', 'Hồ sơ MIG chưa có vai trò.');
  }
  if (!input.recordExists) return deny('not-found', 'Chưa có hồ sơ để đính kèm. Hãy lưu bước này trước.');
  if (mode === 'read') {
    if (!canReadOrderFiles(input)) return deny('permission-denied', 'Bạn không được xem chứng từ này.');
    return { ok: true, expiresAt: input.nowMs + ORDER_READ_TTL_MS };
  }
  if (!Array.isArray(input.files) || input.files.length === 0) {
    return deny('invalid-argument', 'Cần chọn tệp.');
  }
  if (input.files.length > MAX_FILES_PER_GRANT) {
    return deny('invalid-argument', 'Mỗi lần chỉ gửi tối đa 10 tệp.');
  }
  for (const file of input.files) {
    const issue = orderFileIntentIssue(file);
    if (issue) return deny('invalid-argument', issue);
  }
  const board = orderBoard(input);
  const deptOk = board || ORDER_COLLECTION_DEPARTMENTS[input.collectionName].includes(input.departmentCode);
  if (!deptOk) return deny('permission-denied', 'Phòng ban này không đính kèm chứng từ đơn hàng.');
  if (!entityCoversRecord(input)) return deny('permission-denied', 'Không đính kèm hồ sơ của pháp nhân khác.');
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

function withoutPermanentOrderClaim(existing: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const next = { ...(existing || {}) };
  delete next.migOrderEntity;
  return next;
}

/** Giữ claim phiếu hỗ trợ. Quyền tải hết hạn; không ghi claim đọc vĩnh viễn. */
export function mergeOrderUploadGrant(
  existing: Record<string, unknown> | null | undefined,
  recordId: string,
  entity: string,
  collectionName: string,
  expiresAt: number
): Record<string, unknown> {
  return {
    ...withoutPermanentOrderClaim(existing),
    migUploadOrder: recordId,
    migUploadOrderEntity: entity,
    migUploadOrderCollection: collectionName,
    migUploadOrderExp: expiresAt,
  };
}

/** Quyền đọc một hồ sơ, hết hạn sau 10 phút. Client xin lại mỗi lần mở. */
export function mergeOrderReadGrant(
  existing: Record<string, unknown> | null | undefined,
  entity: string,
  recordId: string,
  collectionName: string,
  expiresAt: number
): Record<string, unknown> {
  return {
    ...withoutPermanentOrderClaim(existing),
    migOrderReadEntity: entity,
    migOrderReadRecord: recordId,
    migOrderReadCollection: collectionName,
    migOrderReadExp: expiresAt,
  };
}
