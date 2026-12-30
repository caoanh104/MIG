/**
 * Quyền tải / mở tài liệu yêu cầu báo giá Kinh doanh gửi sản xuất (erp_leads).
 * Hàm Cloud Function chỉ gắn claim. Storage rules kiểm tra claim, không đọc Firestore.
 * Không dùng grant báo giá sản xuất (mig-pcost) hay grant đơn hàng.
 */

import { GRANT_TTL_MS, type GrantCode, type GrantDecision, type UploadFileIntent } from './uploadGrant';

export const RFQ_FILE_TTL_MS = GRANT_TTL_MS;
export const RFQ_MAX_BYTES = 50 * 1024 * 1024;
export const RFQ_MAX_FILES = 10;
export const RFQ_MAX_FILES_PER_GRANT = 10;

export const RFQ_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  pdf: 'application/pdf',
  dwg: 'application/acad',
  dxf: 'image/vnd.dxf',
  step: 'model/step',
  stp: 'model/step',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  zip: 'application/zip',
};

const EXT = Object.keys(RFQ_TYPES).join('|');
const LEAF = new RegExp(`^[A-Za-z0-9_-]{8,80}[.](${EXT})$`);
export const RFQ_LEAD_ID = /^[A-Za-z0-9_-]{1,128}$/;
const ENTITIES = new Set(['MIG', 'MVN', 'MSG']);
const PATH = new RegExp(
  `^mig-rfq/(MIG|MVN|MSG)/([A-Za-z0-9_-]{1,128})/([A-Za-z0-9_-]{1,128})/[A-Za-z0-9_-]{8,80}[.](${EXT})$`
);

export interface ProductionRfqFileGrantInput {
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
  extraDepartmentCodes?: readonly string[];
  leadId: string;
  recordExists: boolean;
  recordEntity: string;
  existingCount: number;
  mode?: 'upload' | 'read';
  files: UploadFileIntent[];
  nowMs: number;
}

function deny(code: GrantCode, message: string): GrantDecision {
  return { ok: false, code, message };
}

function board(input: ProductionRfqFileGrantInput): boolean {
  return input.role === 'SUPREME_ADMIN' || input.departmentCode === 'BAN_TONG_GIAM_DOC';
}

function inDept(input: ProductionRfqFileGrantInput, code: string): boolean {
  return input.departmentCode === code || (input.extraDepartmentCodes || []).includes(code);
}

function entityCovers(input: ProductionRfqFileGrantInput): boolean {
  return input.entity === 'ALL' || input.entity === input.recordEntity;
}

function canUpload(input: ProductionRfqFileGrantInput): boolean {
  if (board(input)) return true;
  return inDept(input, 'PHONG_KINH_DOANH') && entityCovers(input);
}

function canRead(input: ProductionRfqFileGrantInput): boolean {
  if (board(input) || input.entity === 'ALL') return true;
  if (!entityCovers(input)) return false;
  return inDept(input, 'PHONG_KINH_DOANH') || inDept(input, 'KHOI_SAN_XUAT_MES');
}

export function productionRfqFileIntentIssue(file: UploadFileIntent): string | null {
  if (!file || typeof file.leaf !== 'string' || !LEAF.test(file.leaf)) return 'Tên tệp không hợp lệ.';
  const ext = file.leaf.slice(file.leaf.lastIndexOf('.') + 1);
  if (file.contentType !== RFQ_TYPES[ext]) return 'Loại tệp không khớp đuôi tệp.';
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > RFQ_MAX_BYTES) {
    return 'Mỗi tệp tối đa 50 MB và không được trống.';
  }
  return null;
}

export function productionRfqExistingCount(leadId: string, entity: string, files: unknown): number {
  if (!Array.isArray(files)) return 0;
  let count = 0;
  for (const item of files.slice(0, RFQ_MAX_FILES + 5)) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const path = row.storagePath;
    if (typeof path !== 'string') continue;
    const match = PATH.exec(path);
    if (!match || match[1] !== entity || match[2] !== leadId) continue;
    count += 1;
  }
  return count;
}

export function legalEntityOf(entity: string): string {
  return ENTITIES.has(entity) ? entity : 'MIG';
}

export function decideProductionRfqFileGrant(input: ProductionRfqFileGrantInput): GrantDecision {
  const mode = input.mode === 'read' ? 'read' : 'upload';
  if (!input.signedIn || !input.uid) return deny('unauthenticated', 'Cần đăng nhập trước khi đính kèm tệp.');
  if (!RFQ_LEAD_ID.test(input.leadId || '')) return deny('invalid-argument', 'Mã cơ hội không hợp lệ.');
  if (input.lockedClaim) return deny('permission-denied', 'Tài khoản đang bị khóa.');
  if (!input.emailVerified) return deny('permission-denied', 'Email chưa được xác minh.');
  const profileStatus = input.profileStatus ?? '';
  if (profileStatus !== '' && profileStatus !== 'ACTIVE') {
    return deny('permission-denied', 'Tài khoản đang bị khóa hoặc chưa được kích hoạt.');
  }
  if (!input.role) return deny('permission-denied', 'Hồ sơ MIG chưa có vai trò.');
  if (!input.recordExists) return deny('not-found', 'Chưa có cơ hội để đính kèm. Hãy lưu cơ hội trước.');
  if (!ENTITIES.has(input.recordEntity)) return deny('permission-denied', 'Không đính kèm hồ sơ của pháp nhân khác.');
  if (mode === 'read') {
    if (!canRead(input)) return deny('permission-denied', 'Bạn không được xem tài liệu yêu cầu báo giá này.');
    return { ok: true, expiresAt: input.nowMs + RFQ_FILE_TTL_MS };
  }
  if (!Array.isArray(input.files) || input.files.length === 0) {
    return deny('invalid-argument', 'Cần chọn tệp.');
  }
  if (input.files.length > RFQ_MAX_FILES_PER_GRANT) {
    return deny('invalid-argument', 'Mỗi lần chỉ gửi tối đa 10 tệp.');
  }
  const leaves = new Set<string>();
  for (const file of input.files) {
    const issue = productionRfqFileIntentIssue(file);
    if (issue) return deny('invalid-argument', issue);
    if (leaves.has(file.leaf)) return deny('invalid-argument', 'Tên tệp bị trùng.');
    leaves.add(file.leaf);
  }
  if (input.existingCount + input.files.length > RFQ_MAX_FILES) {
    return deny('invalid-argument', 'Mỗi yêu cầu tối đa 10 tệp.');
  }
  if (!canUpload(input)) {
    const writer = board(input) || inDept(input, 'PHONG_KINH_DOANH');
    return deny(
      'permission-denied',
      writer
        ? 'Không đính kèm hồ sơ của pháp nhân khác.'
        : 'Chỉ Phòng Kinh doanh hoặc Ban Tổng Giám đốc đính tài liệu yêu cầu báo giá.'
    );
  }
  return { ok: true, expiresAt: input.nowMs + RFQ_FILE_TTL_MS };
}

export function mergeProductionRfqUploadGrant(
  existing: Record<string, unknown> | null | undefined,
  leadId: string,
  entity: string,
  expiresAt: number
): Record<string, unknown> {
  return {
    ...(existing || {}),
    migRfqUp: leadId,
    migRfqUpEnt: entity,
    migRfqUpExp: expiresAt,
  };
}

export function mergeProductionRfqReadGrant(
  existing: Record<string, unknown> | null | undefined,
  leadId: string,
  entity: string,
  expiresAt: number
): Record<string, unknown> {
  return {
    ...(existing || {}),
    migRfqRd: leadId,
    migRfqRdEnt: entity,
    migRfqRdExp: expiresAt,
  };
}
