/**
 * Quyết định cấp quyền tệp biên bản NCR.
 * Hàm Cloud Function chỉ gắn claim. Storage rules kiểm tra claim, không đọc Firestore.
 * Không dùng grant đơn hàng hay grant tệp giá thành.
 */
import {
  GRANT_TTL_MS,
  type GrantCode,
  type GrantDecision,
  type UploadFileIntent
} from './uploadGrant';

export const NCR_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const NCR_MAX_IMAGES = 6;
export const NCR_MAX_PDFS = 2;
export const NCR_MAX_FILES_PER_GRANT = 8;

export const NCR_CONTENT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf'
] as const;

const ALLOWED = new Set<string>(NCR_CONTENT_TYPES);
const LEAF = /^[A-Za-z0-9_.-]{8,160}$/;
const NCR_ID = /^[A-Za-z0-9_-]{4,128}$/;
const ENTITIES = new Set(['MIG', 'MVN', 'MSG']);
const EDITABLE = new Set(['', 'OPEN', 'IN_PROGRESS', 'REJECTED']);

export interface NcrFileGrantInput {
  signedIn: boolean;
  emailVerified: boolean;
  uid: string;
  lockedClaim: boolean;
  profileStatus: string | null;
  accountKind: string;
  departmentCode: string;
  entity: string;
  role: string;
  ncrId: string;
  mode?: 'upload' | 'read';
  recordExists: boolean;
  recordEntity: string;
  recordStatus: string;
  existingImages: number;
  existingPdfs: number;
  files: UploadFileIntent[];
  nowMs: number;
}

function deny(code: GrantCode, message: string): GrantDecision {
  return { ok: false, code, message };
}

export function ncrGrantScope(entity: string, ncrId: string): string {
  return `${entity}/${ncrId}`;
}

export function ncrFileIntentIssue(file: UploadFileIntent): string | null {
  if (!file || typeof file.leaf !== 'string' || !LEAF.test(file.leaf)) return 'Tên tệp không hợp lệ.';
  if (typeof file.contentType !== 'string' || !ALLOWED.has(file.contentType)) {
    return 'Chỉ nhận ảnh (png, jpg, webp, heic) và PDF.';
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > NCR_MAX_FILE_BYTES) {
    return 'Mỗi tệp tối đa 10 MB.';
  }
  return null;
}

function seesRecord(input: NcrFileGrantInput): boolean {
  if (!ENTITIES.has(input.recordEntity)) return false;
  if (input.role === 'SUPREME_ADMIN' || input.departmentCode === 'BAN_TONG_GIAM_DOC' || input.entity === 'ALL') {
    return true;
  }
  return input.entity === input.recordEntity;
}

function staffOk(input: NcrFileGrantInput): GrantDecision | null {
  if (!input.signedIn || !input.uid) return deny('unauthenticated', 'Cần đăng nhập trước khi đính kèm tệp.');
  if (!NCR_ID.test(input.ncrId || '')) return deny('invalid-argument', 'Mã biên bản không hợp lệ.');
  if (input.lockedClaim) return deny('permission-denied', 'Tài khoản đang bị khóa.');
  if (!input.emailVerified) return deny('permission-denied', 'Email chưa được xác minh.');
  if (input.accountKind === 'CUSTOMER') return deny('permission-denied', 'Khách hàng không đính tệp biên bản.');
  const status = input.profileStatus ?? '';
  if (status !== '' && status !== 'ACTIVE') {
    return deny('permission-denied', 'Tài khoản đang bị khóa hoặc chưa được kích hoạt.');
  }
  if (!input.role) return deny('permission-denied', 'Không tìm thấy hồ sơ nhân sự phù hợp.');
  if (!input.recordExists) return deny('not-found', 'Hãy lưu biên bản trước khi đính tệp.');
  if (!seesRecord(input)) return deny('permission-denied', 'Bạn không được xem biên bản của pháp nhân này.');
  return null;
}

export function decideNcrFileGrant(input: NcrFileGrantInput): GrantDecision {
  const blocked = staffOk(input);
  if (blocked) return blocked;
  const mode = input.mode === 'read' ? 'read' : 'upload';
  if (mode === 'read') return { ok: true, expiresAt: input.nowMs + GRANT_TTL_MS };
  if (!EDITABLE.has(input.recordStatus || '')) {
    return deny('permission-denied', 'Biên bản đang chờ duyệt đóng hoặc đã đóng, không đính thêm tệp.');
  }
  if (!Array.isArray(input.files) || input.files.length === 0) return deny('invalid-argument', 'Cần chọn tệp.');
  if (input.files.length > NCR_MAX_FILES_PER_GRANT) {
    return deny('invalid-argument', 'Mỗi lần chỉ gửi tối đa 8 tệp.');
  }
  let images = input.existingImages;
  let pdfs = input.existingPdfs;
  const leaves = new Set<string>();
  for (const file of input.files) {
    const issue = ncrFileIntentIssue(file);
    if (issue) return deny('invalid-argument', issue);
    if (leaves.has(file.leaf)) return deny('invalid-argument', 'Tên tệp bị trùng.');
    leaves.add(file.leaf);
    if (file.contentType === 'application/pdf') pdfs += 1;
    else images += 1;
  }
  if (images > NCR_MAX_IMAGES) return deny('invalid-argument', `Mỗi mã tối đa ${NCR_MAX_IMAGES} ảnh.`);
  if (pdfs > NCR_MAX_PDFS) return deny('invalid-argument', `Mỗi mã tối đa ${NCR_MAX_PDFS} PDF.`);
  return { ok: true, expiresAt: input.nowMs + GRANT_TTL_MS };
}

/** Giữ mọi claim hiện có. Chỉ thêm quyền tải của một biên bản. */
export function mergeNcrUploadGrant(
  existing: Record<string, unknown> | null | undefined,
  scope: string,
  expiresAt: number
): Record<string, unknown> {
  return { ...(existing || {}), migNcrUp: scope, migNcrUpExp: expiresAt };
}

/** Giữ mọi claim hiện có. Chỉ thêm quyền đọc tệp của một biên bản. */
export function mergeNcrReadGrant(
  existing: Record<string, unknown> | null | undefined,
  scope: string,
  expiresAt: number
): Record<string, unknown> {
  return { ...(existing || {}), migNcrRd: scope, migNcrRdExp: expiresAt };
}

export function countStoredNcrFiles(value: unknown): { images: number; pdfs: number } {
  if (!Array.isArray(value)) return { images: 0, pdfs: 0 };
  let images = 0;
  let pdfs = 0;
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as { kind?: unknown; contentType?: unknown };
    if (row.kind === 'pdf' || row.contentType === 'application/pdf') pdfs += 1;
    else if (row.kind === 'image' || (typeof row.contentType === 'string' && row.contentType.startsWith('image/'))) images += 1;
  }
  return { images, pdfs };
}
