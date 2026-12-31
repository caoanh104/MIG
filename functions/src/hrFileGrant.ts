/**
 * Quyết định cấp quyền tệp hồ sơ nhân viên.
 * Chỉ người được xem sổ lao động nhạy cảm mới đọc; chỉ HCNS / quản trị tối cao mới tải lên.
 */
import { GRANT_TTL_MS, type GrantCode, type GrantDecision, type UploadFileIntent } from './uploadGrant';

export const HR_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const HR_FILE_MAX_PER_GRANT = 8;
export const HR_FILE_MAX_PER_EMPLOYEE = 30;

export const HR_FILE_CONTENT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;

const ALLOWED = new Set<string>(HR_FILE_CONTENT_TYPES);
const LEAF = /^[A-Za-z0-9_.-]{8,160}$/;
const EMP_ID = /^[A-Za-z0-9_-]{1,128}$/;
const ENTITIES = new Set(['MIG', 'MVN', 'MSG']);

export interface HrFileGrantInput {
  signedIn: boolean;
  emailVerified: boolean;
  uid: string;
  lockedClaim: boolean;
  profileStatus: string | null;
  accountKind: string;
  departmentCode: string;
  entity: string;
  role: string;
  employeeId: string;
  mode?: 'upload' | 'read';
  recordExists: boolean;
  recordEntity: string;
  existingCount: number;
  files: UploadFileIntent[];
  nowMs: number;
}

function deny(code: GrantCode, message: string): GrantDecision {
  return { ok: false, code, message };
}

export function hrGrantScope(entity: string, employeeId: string): string {
  return `${entity}/${employeeId}`;
}

export function canReadHrFiles(input: Pick<HrFileGrantInput, 'role' | 'departmentCode'>): boolean {
  return (
    input.role === 'SUPREME_ADMIN' ||
    input.departmentCode === 'PHONG_HANH_CHINH_NHAN_SU' ||
    input.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN'
  );
}

export function canWriteHrFiles(input: Pick<HrFileGrantInput, 'role' | 'departmentCode'>): boolean {
  return input.role === 'SUPREME_ADMIN' || input.departmentCode === 'PHONG_HANH_CHINH_NHAN_SU';
}

function seesEntity(input: HrFileGrantInput): boolean {
  if (!ENTITIES.has(input.recordEntity)) return false;
  if (input.role === 'SUPREME_ADMIN' || input.entity === 'ALL') return true;
  return input.entity === input.recordEntity;
}

export function hrFileIntentIssue(file: UploadFileIntent): string | null {
  if (!file || typeof file.leaf !== 'string' || !LEAF.test(file.leaf)) return 'Tên tệp không hợp lệ.';
  if (typeof file.contentType !== 'string' || !ALLOWED.has(file.contentType)) {
    return 'Chỉ nhận ảnh, PDF hoặc tệp Word (.docx).';
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > HR_FILE_MAX_BYTES) {
    return 'Mỗi tệp tối đa 10 MB.';
  }
  return null;
}

function staffOk(input: HrFileGrantInput): GrantDecision | null {
  if (!input.signedIn || !input.uid) return deny('unauthenticated', 'Cần đăng nhập trước khi mở hồ sơ.');
  if (!EMP_ID.test(input.employeeId || '')) return deny('invalid-argument', 'Mã hồ sơ nhân viên không hợp lệ.');
  if (input.lockedClaim) return deny('permission-denied', 'Tài khoản đang bị khóa.');
  if (!input.emailVerified) return deny('permission-denied', 'Email chưa được xác minh.');
  if (input.accountKind === 'CUSTOMER') return deny('permission-denied', 'Khách hàng không mở hồ sơ nhân viên.');
  const status = input.profileStatus ?? '';
  if (status !== '' && status !== 'ACTIVE') {
    return deny('permission-denied', 'Tài khoản đang bị khóa hoặc chưa được kích hoạt.');
  }
  if (!input.role) return deny('permission-denied', 'Không tìm thấy hồ sơ nhân sự phù hợp.');
  if (!input.recordExists) return deny('not-found', 'Hãy lưu hồ sơ nhân viên trước khi đính tệp.');
  if (!seesEntity(input)) return deny('permission-denied', 'Bạn không được xem hồ sơ của pháp nhân này.');
  if (!canReadHrFiles(input)) return deny('permission-denied', 'Chỉ người được xem hồ sơ nhân sự riêng mới mở tệp này.');
  return null;
}

export function decideHrFileGrant(input: HrFileGrantInput): GrantDecision {
  const blocked = staffOk(input);
  if (blocked) return blocked;
  const mode = input.mode === 'read' ? 'read' : 'upload';
  if (mode === 'read') return { ok: true, expiresAt: input.nowMs + GRANT_TTL_MS };
  if (!canWriteHrFiles(input)) {
    return deny('permission-denied', 'Chỉ Phòng Hành chính nhân sự và quản trị tối cao được tải hồ sơ lên.');
  }
  if (!Array.isArray(input.files) || input.files.length === 0) return deny('invalid-argument', 'Cần chọn tệp.');
  if (input.files.length > HR_FILE_MAX_PER_GRANT) {
    return deny('invalid-argument', 'Mỗi lần chỉ gửi tối đa 8 tệp.');
  }
  if (input.existingCount + input.files.length > HR_FILE_MAX_PER_EMPLOYEE) {
    return deny('invalid-argument', `Mỗi hồ sơ tối đa ${HR_FILE_MAX_PER_EMPLOYEE} tệp.`);
  }
  const leaves = new Set<string>();
  for (const file of input.files) {
    const issue = hrFileIntentIssue(file);
    if (issue) return deny('invalid-argument', issue);
    if (leaves.has(file.leaf)) return deny('invalid-argument', 'Tên tệp bị trùng.');
    leaves.add(file.leaf);
  }
  return { ok: true, expiresAt: input.nowMs + GRANT_TTL_MS };
}

export function mergeHrUploadGrant(
  existing: Record<string, unknown> | null | undefined,
  scope: string,
  expiresAt: number
): Record<string, unknown> {
  return { ...(existing || {}), migHrUp: scope, migHrUpExp: expiresAt };
}

export function mergeHrReadGrant(
  existing: Record<string, unknown> | null | undefined,
  scope: string,
  expiresAt: number
): Record<string, unknown> {
  return { ...(existing || {}), migHrRd: scope, migHrRdExp: expiresAt };
}
