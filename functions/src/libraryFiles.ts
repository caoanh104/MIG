/**
 * Văn thư & Lưu trữ, đợt 1: thư viện tài liệu chung (erp_library_files).
 * Quyết định cấp URL ký sẵn để tải lên / mở tệp library/{entity}/{fileId}/v{rev}-{tên}.
 * Logic thuần, có test (libraryFiles.test.ts). Quy tắc phải khớp firestore.rules (libReadOk / libWriteOk)
 * và src/utils/library.ts.
 */
import { chatFileIssue, normalizeContentType, sanitizeFileName } from './chatFiles';

export const LIBRARY_COLLECTION = 'erp_library_files';
export const LIBRARY_TTL_MS = 10 * 60 * 1000;
export const LIBRARY_MAX_VERSIONS = 50;
export const LIBRARY_WRITER_DEPTS: readonly string[] = ['BAN_TONG_GIAM_DOC', 'PHONG_HANH_CHINH_NHAN_SU'];
const ENTITIES = ['MIG', 'MVN', 'MSG'];
const VIEW_LEVELS = ['NOI_BO', 'PHONG_BAN', 'MAT'];
const FILE_ID = /^lib-[a-z0-9-]{6,40}$/;
const DEPT = /^[A-Z0-9_]{2,64}$/;

export type LibraryCode = 'unauthenticated' | 'permission-denied' | 'not-found' | 'invalid-argument' | 'failed-precondition';

export interface LibraryActor {
  accountKind: string;
  status: string;
  role: string;
  departmentCode: string;
  entity: string;
  passwordResetRequired: boolean;
}

export interface LibraryVersion {
  rev: number;
  path: string;
  name: string;
  size: number;
  contentType: string;
}

export interface LibraryRecord {
  exists: boolean;
  entity: string;
  ownerDept: string;
  viewLevel: string;
  deptCodes: string[];
  viewerUids: string[];
  createdByUid: string;
  currentRev: number;
  status: string;
  versions: LibraryVersion[];
}

export const MISSING_RECORD: LibraryRecord = {
  exists: false, entity: '', ownerDept: '', viewLevel: '', deptCodes: [], viewerUids: [],
  createdByUid: '', currentRev: 0, status: '', versions: [],
};

export interface LibraryGrantInput {
  uid: string;
  emailVerified: boolean;
  lockedClaim: boolean;
  actor: LibraryActor | null;
  mode: 'upload' | 'download' | '';
  fileId: string;
  /** upload: pháp nhân và phòng quản lý của tệp mới (bỏ qua khi tệp đã có). */
  entity: string;
  ownerDept: string;
  /** upload: số phiên bản sắp tạo. */
  rev: number;
  name: string;
  size: number;
  contentType: string;
  /** download: đường dẫn một phiên bản trong hồ sơ. */
  path: string;
  /** download: đã xét được mở tệp này qua hồ sơ năng lực (capability.ts, capabilityOpensFile). */
  viaCapability?: boolean;
  record: LibraryRecord;
  nowMs: number;
}

export type LibraryDecision =
  | { ok: true; mode: 'upload'; path: string; contentType: string; size: number; expiresAt: number }
  | { ok: true; mode: 'download'; path: string; name: string; contentType: string; expiresAt: number }
  | { ok: false; code: LibraryCode; message: string };

function deny(code: LibraryCode, message: string): LibraryDecision {
  return { ok: false, code, message };
}

export function isActiveLibraryStaff(actor: LibraryActor | null): actor is LibraryActor {
  if (!actor) return false;
  if (actor.accountKind !== '' && actor.accountKind !== 'STAFF') return false;
  if (actor.status !== 'ACTIVE') return false;
  return !actor.passwordResetRequired;
}

function isAdmin(actor: LibraryActor): boolean {
  return actor.role === 'SUPREME_ADMIN';
}

function isBoard(actor: LibraryActor): boolean {
  return isAdmin(actor) || actor.departmentCode === 'BAN_TONG_GIAM_DOC';
}

function entityOk(actor: LibraryActor, entity: string): boolean {
  return isBoard(actor) || actor.entity === 'ALL' || (actor.entity || 'MIG') === entity;
}

/** Ghi được tệp của pháp nhân entity, phòng quản lý ownerDept. */
export function canWriteLibrary(actor: LibraryActor | null, entity: string, ownerDept: string): boolean {
  if (!isActiveLibraryStaff(actor)) return false;
  if (isAdmin(actor)) return true;
  if (!entityOk(actor, entity)) return false;
  if (LIBRARY_WRITER_DEPTS.includes(actor.departmentCode)) return true;
  return actor.role === 'DEPT_HEAD' && actor.departmentCode !== '' && actor.departmentCode === ownerDept;
}

/** Xem được hồ sơ (và mọi phiên bản tệp) theo mức xem. */
export function canViewLibrary(actor: LibraryActor | null, uid: string, record: LibraryRecord): boolean {
  if (!record.exists || !isActiveLibraryStaff(actor)) return false;
  if (isBoard(actor)) return true;
  if (record.viewerUids.includes(uid) || record.createdByUid === uid) return true;
  if (!entityOk(actor, record.entity)) return false;
  if (record.viewLevel === 'NOI_BO') return true;
  if (record.viewLevel === 'PHONG_BAN') {
    const dept = actor.departmentCode;
    return dept !== '' && (record.deptCodes.includes(dept) || dept === record.ownerDept || dept === 'PHONG_HANH_CHINH_NHAN_SU');
  }
  return false;
}

export function libraryLeaf(rev: number, name: string): string {
  return `v${rev}-${sanitizeFileName(name, 110)}`;
}

export function libraryPath(entity: string, fileId: string, rev: number, name: string): string {
  return `library/${entity}/${fileId}/${libraryLeaf(rev, name)}`;
}

export function decideLibraryGrant(input: LibraryGrantInput): LibraryDecision {
  if (!input.uid) return deny('unauthenticated', 'Cần đăng nhập để mở hoặc tải tệp.');
  if (!input.emailVerified || input.lockedClaim) return deny('permission-denied', 'Tài khoản chưa xác minh email hoặc đang bị khóa.');
  if (!isActiveLibraryStaff(input.actor)) return deny('permission-denied', 'Chỉ nhân sự đang làm việc mới dùng được thư viện tài liệu.');
  if (!FILE_ID.test(input.fileId)) return deny('invalid-argument', 'Mã tài liệu không hợp lệ.');
  const expiresAt = input.nowMs + LIBRARY_TTL_MS;
  const record = input.record;

  if (input.mode === 'download') {
    if (!record.exists) return deny('not-found', 'Không tìm thấy tài liệu.');
    if (!canViewLibrary(input.actor, input.uid, record) && input.viaCapability !== true) return deny('permission-denied', 'Bạn không có quyền xem tài liệu này.');
    const hit = record.versions.find((v) => v.path === input.path);
    if (!hit || !hit.path.startsWith(`library/${record.entity}/${input.fileId}/`)) {
      return deny('not-found', 'Không tìm thấy phiên bản tệp này.');
    }
    return { ok: true, mode: 'download', path: hit.path, name: hit.name, contentType: hit.contentType, expiresAt };
  }

  if (input.mode !== 'upload') return deny('invalid-argument', 'Yêu cầu không hợp lệ.');
  const contentType = normalizeContentType(input.contentType);
  const issue = chatFileIssue(input.name, input.size, contentType);
  if (issue) return deny('invalid-argument', issue);

  if (record.exists) {
    if (record.status !== 'ACTIVE') return deny('failed-precondition', 'Tài liệu đã lưu trữ, không thêm bản mới được.');
    if (!canWriteLibrary(input.actor, record.entity, record.ownerDept)) {
      return deny('permission-denied', 'Bạn không có quyền thay bản mới cho tài liệu này.');
    }
    if (record.versions.length >= LIBRARY_MAX_VERSIONS) return deny('failed-precondition', 'Tài liệu đã đủ 50 phiên bản.');
    if (input.rev !== record.currentRev + 1) return deny('failed-precondition', 'Đã có người vừa thay bản mới. Tải lại trang rồi thử lại.');
    return { ok: true, mode: 'upload', path: libraryPath(record.entity, input.fileId, input.rev, input.name), contentType, size: input.size, expiresAt };
  }

  if (!ENTITIES.includes(input.entity)) return deny('invalid-argument', 'Pháp nhân không hợp lệ.');
  if (!DEPT.test(input.ownerDept)) return deny('invalid-argument', 'Phòng quản lý không hợp lệ.');
  if (input.rev !== 1) return deny('invalid-argument', 'Tài liệu mới bắt đầu từ phiên bản 1.');
  if (!canWriteLibrary(input.actor, input.entity, input.ownerDept)) {
    return deny('permission-denied', 'Bạn không có quyền tải tài liệu lên mục này.');
  }
  return { ok: true, mode: 'upload', path: libraryPath(input.entity, input.fileId, 1, input.name), contentType, size: input.size, expiresAt };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

/** Đọc hồ sơ Firestore thành LibraryRecord (bỏ trường sai kiểu). */
export function toLibraryRecord(data: Record<string, unknown> | undefined): LibraryRecord {
  if (!data) return MISSING_RECORD;
  const versions = Array.isArray(data.versions) ? data.versions : [];
  return {
    exists: true,
    entity: text(data.entity),
    ownerDept: text(data.ownerDept),
    viewLevel: VIEW_LEVELS.includes(text(data.viewLevel)) ? text(data.viewLevel) : 'MAT',
    deptCodes: strings(data.deptCodes),
    viewerUids: strings(data.viewerUids),
    createdByUid: text(data.createdByUid),
    currentRev: typeof data.currentRev === 'number' ? data.currentRev : 0,
    status: text(data.status),
    versions: versions
      .filter((v): v is Record<string, unknown> => !!v && typeof v === 'object')
      .map((v) => ({
        rev: typeof v.rev === 'number' ? v.rev : 0,
        path: text(v.path),
        name: text(v.name),
        size: typeof v.size === 'number' ? v.size : 0,
        contentType: text(v.contentType),
      })),
  };
}
