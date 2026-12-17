/**
 * Quyền tải / mở một tệp Excel của báo giá sản xuất (erp_ecn, id pcost-*).
 * Hàm Cloud Function chỉ gắn claim. Storage rules kiểm tra claim, không đọc Firestore.
 * Claim cũ (admin, role, migStaff, migUploadOrder, passwordResetRequired, ...) được giữ nguyên.
 */

import { GRANT_TTL_MS, type GrantCode, type GrantDecision, type UploadFileIntent } from './uploadGrant';

export const PCOST_FILE_TTL_MS = GRANT_TTL_MS;
export const PCOST_MAX_BYTES = 10 * 1024 * 1024;
export const PCOST_XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const LEAF = /^[A-Za-z0-9_-]{8,80}\.xlsx$/;
export const PCOST_RECORD_ID = /^pcost-[A-Za-z0-9_-]{1,114}$/;
const ENTITIES = new Set(['MIG', 'MVN', 'MSG']);
const PATH = /^mig-pcost\/(MIG|MVN|MSG)\/(pcost-[A-Za-z0-9_-]{1,114})\/([A-Za-z0-9_-]{1,128})\/[A-Za-z0-9_-]{8,80}\.xlsx$/;

export interface ProductionCostFileGrantInput {
  signedIn: boolean;
  emailVerified: boolean;
  uid: string;
  lockedClaim: boolean;
  /** Không dùng để cấp quyền. Chỉ để test chứng minh token admin của project dùng chung bị bỏ qua. */
  adminClaim: boolean;
  /** Không dùng để cấp quyền. Vai trò lấy từ hồ sơ MIG. */
  tokenRole: string;
  profileStatus: string | null;
  departmentCode: string;
  entity: string;
  role: string;
  /** Phòng kiêm nhiệm còn hạn (activeExtraDepartmentCodes của extraDeptUntil). Không có thì []. */
  extraDepartmentCodes?: readonly string[];
  recordId: string;
  recordExists: boolean;
  recordEntity: string;
  recordKind: string;
  /** Chuỗi rỗng = bản cũ không có costSource, vẫn là báo giá sản xuất. */
  costSource: string;
  uploaderUids: string[];
  mode?: 'upload' | 'read';
  files: UploadFileIntent[];
  nowMs: number;
}

function deny(code: GrantCode, message: string): GrantDecision {
  return { ok: false, code, message };
}

function board(input: ProductionCostFileGrantInput): boolean {
  return input.role === 'SUPREME_ADMIN' || input.departmentCode === 'BAN_TONG_GIAM_DOC';
}

/** Thành viên phòng: phòng chính hoặc phòng kiêm nhiệm còn hạn (như deptIs trong firestore.rules). */
function inDept(input: ProductionCostFileGrantInput, code: string): boolean {
  return input.departmentCode === code || (input.extraDepartmentCodes || []).includes(code);
}

function entityCovers(input: ProductionCostFileGrantInput): boolean {
  return input.entity === 'ALL' || input.entity === input.recordEntity;
}

/** Cùng điều kiện canEnterProductionCost: Khối sản xuất đúng pháp nhân, hoặc Ban TGĐ. */
function canUpload(input: ProductionCostFileGrantInput): boolean {
  if (board(input)) return true;
  return inDept(input, 'KHOI_SAN_XUAT_MES') && entityCovers(input);
}

export type PcostReadScope = 'record' | 'own';

export type ProductionCostGrantDecision =
  | { ok: true; expiresAt: number; readScope?: PcostReadScope }
  | { ok: false; code: GrantCode; message: string };

/**
 * Ban TGĐ, Khối sản xuất, Phòng Kinh doanh cùng pháp nhân được đọc cả bản ghi.
 * Người ghi trong attachments chỉ được phạm vi own: Storage chỉ mở thư mục uid của họ.
 * Trường uploaderUid do client ghi trên DRAFT, không được cấp quyền đọc cả bản.
 */
function readScopeOf(input: ProductionCostFileGrantInput): PcostReadScope | null {
  const department =
    entityCovers(input) &&
    (board(input) ||
      inDept(input, 'KHOI_SAN_XUAT_MES') ||
      inDept(input, 'PHONG_KINH_DOANH'));
  if (department) return 'record';
  if (input.uploaderUids.includes(input.uid)) return 'own';
  return null;
}

export function productionCostFileIntentIssue(file: UploadFileIntent): string | null {
  if (!file || typeof file.leaf !== 'string' || !LEAF.test(file.leaf)) return 'Tên tệp không hợp lệ.';
  if (file.contentType !== PCOST_XLSX_TYPE) return 'Chỉ nhận một tệp Excel .xlsx.';
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size >= PCOST_MAX_BYTES) {
    return 'Tệp vượt quá 10 MB hoặc đang trống.';
  }
  return null;
}

/** Bản cũ không ghi costSource vẫn là báo giá sản xuất. CONG_NGHE thì không. */
export function isProductionQuoteSource(costSource: string): boolean {
  return costSource !== 'CONG_NGHE';
}

/**
 * Chỉ tin uid trên đường dẫn mig-pcost đúng bản ghi và đúng pháp nhân.
 * Lấy tối đa một người (bản báo giá chỉ giữ một tệp).
 */
export function productionCostUploaderUids(recordId: string, entity: string, attachments: unknown): string[] {
  if (!Array.isArray(attachments)) return [];
  for (const item of attachments.slice(0, 1)) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const uid = row.uploaderUid;
    const path = row.storagePath;
    if (typeof uid !== 'string' || uid.length < 1 || uid.length > 128) continue;
    if (typeof path !== 'string') continue;
    const match = PATH.exec(path);
    if (!match || match[1] !== entity || match[2] !== recordId || match[3] !== uid) continue;
    return [uid];
  }
  return [];
}

export function decideProductionCostFileGrant(input: ProductionCostFileGrantInput): ProductionCostGrantDecision {
  const mode = input.mode === 'read' ? 'read' : 'upload';
  if (!input.signedIn || !input.uid) return deny('unauthenticated', 'Cần đăng nhập trước khi đính kèm tệp.');
  if (!PCOST_RECORD_ID.test(input.recordId || '')) return deny('invalid-argument', 'Mã báo giá sản xuất không hợp lệ.');
  if (input.lockedClaim) return deny('permission-denied', 'Tài khoản đang bị khóa.');
  if (!input.emailVerified) return deny('permission-denied', 'Email chưa được xác minh.');
  const profileStatus = input.profileStatus ?? '';
  if (profileStatus !== '' && profileStatus !== 'ACTIVE') {
    return deny('permission-denied', 'Tài khoản đang bị khóa hoặc chưa được kích hoạt.');
  }
  if (!input.role) return deny('permission-denied', 'Hồ sơ MIG chưa có vai trò.');
  if (!input.recordExists) return deny('not-found', 'Chưa có báo giá sản xuất để đính kèm. Hãy lưu trước.');
  if (!ENTITIES.has(input.recordEntity)) return deny('permission-denied', 'Không đính kèm hồ sơ của pháp nhân khác.');
  if (input.recordKind !== 'PRODUCTION_COST' || !isProductionQuoteSource(input.costSource)) {
    return deny('permission-denied', 'Chỉ tệp của báo giá sản xuất. Phiếu Công nghệ không dùng quyền này.');
  }
  if (mode === 'read') {
    const readScope = readScopeOf(input);
    if (!readScope) return deny('permission-denied', 'Bạn không được xem tệp báo giá sản xuất này.');
    return { ok: true, expiresAt: input.nowMs + PCOST_FILE_TTL_MS, readScope };
  }
  if (!Array.isArray(input.files) || input.files.length !== 1) {
    return deny('invalid-argument', 'Chỉ đính kèm một tệp Excel.');
  }
  const issue = productionCostFileIntentIssue(input.files[0]);
  if (issue) return deny('invalid-argument', issue);
  if (!canUpload(input)) {
    const writer = board(input) || inDept(input, 'KHOI_SAN_XUAT_MES');
    return deny(
      'permission-denied',
      writer
        ? 'Không đính kèm hồ sơ của pháp nhân khác.'
        : 'Chỉ Quản lý sản xuất hoặc Ban Tổng Giám đốc đính kèm tệp báo giá sản xuất.'
    );
  }
  return { ok: true, expiresAt: input.nowMs + PCOST_FILE_TTL_MS };
}

/** Giữ mọi claim hiện có. Chỉ thêm hoặc gia hạn quyền tải của một bản báo giá. */
export function mergeProductionCostUploadGrant(
  existing: Record<string, unknown> | null | undefined,
  recordId: string,
  entity: string,
  expiresAt: number
): Record<string, unknown> {
  return {
    ...(existing || {}),
    migPcostUp: recordId,
    migPcostUpEnt: entity,
    migPcostUpExp: expiresAt,
  };
}

/** Quyền đọc một bản, hết hạn sau 10 phút. Client xin lại mỗi lần mở. */
export function mergeProductionCostReadGrant(
  existing: Record<string, unknown> | null | undefined,
  recordId: string,
  entity: string,
  expiresAt: number,
  scope: PcostReadScope
): Record<string, unknown> {
  return {
    ...(existing || {}),
    migPcostRd: recordId,
    migPcostRdEnt: entity,
    migPcostRdExp: expiresAt,
    migPcostRdScope: scope,
  };
}
