/**
 * Cấp quyền tải hoặc mở tệp tài liệu kỹ thuật trong 10 phút.
 * Storage rules chỉ kiểm tra claim, không đọc Firestore.
 */

import {
  DOC_MAX_FILES_PER_GRANT,
  DOC_MAX_FILES_PER_REVISION,
  docFileIntentIssue,
} from './docFileTypes';
import { GRANT_TTL_MS, type GrantCode, type GrantDecision, type UploadFileIntent } from './uploadGrant';

export const DOC_CONTROL_SERVICE_ACCOUNT =
  'mig-doc-control@leafy-summer-428518-c1.iam.gserviceaccount.com';

const REV_ID = /^doc-(mig|mvn|msg)-[a-z0-9-]{2,40}-r-[a-z0-9.]{1,12}$/;

function deny(code: GrantCode, message: string): GrantDecision {
  return { ok: false, code, message };
}

export interface DocFileGrantInput {
  signedIn: boolean;
  emailVerified: boolean;
  uid: string;
  lockedClaim: boolean;
  adminClaim: boolean;
  tokenRole: string;
  profileStatus: string | null;
  profileId: string;
  departmentCode: string;
  entity: string;
  role: string;
  accountKind: string;
  revisionId: string;
  mode: 'upload' | 'read';
  revisionExists: boolean;
  registerExists: boolean;
  recordEntity: string;
  docId: string;
  folderGroup: string;
  revisionStatus: string;
  approvalState: string;
  authorUid: string;
  existingFileCount: number;
  archived: boolean;
  fileReaderDepartments: string[];
  controllerProfileIds: string[];
  approverProfileIds: string[];
  approverDeptHeads: string[];
  settingsExists: boolean;
  files: UploadFileIntent[];
  nowMs: number;
}

function board(input: DocFileGrantInput): boolean {
  return input.adminClaim ||
    input.tokenRole === 'SUPREME_ADMIN' ||
    input.role === 'SUPREME_ADMIN' ||
    input.departmentCode === 'BAN_TONG_GIAM_DOC';
}

function entityOk(input: DocFileGrantInput): boolean {
  return board(input) || input.entity === 'ALL' || input.entity === input.recordEntity;
}

function controller(input: DocFileGrantInput): boolean {
  return input.settingsExists && (
    input.controllerProfileIds.includes(input.profileId) ||
    input.controllerProfileIds.includes(input.uid)
  );
}

function approver(input: DocFileGrantInput): boolean {
  if (!input.settingsExists) return false;
  if (input.approverProfileIds.includes(input.profileId) || input.approverProfileIds.includes(input.uid)) return true;
  return input.role === 'DEPT_HEAD' && input.approverDeptHeads.includes(input.departmentCode);
}

function author(input: DocFileGrantInput): boolean {
  return input.authorUid === input.uid || (input.profileId !== '' && input.authorUid === input.profileId);
}

export function decideDocFileGrant(input: DocFileGrantInput): GrantDecision {
  const mode = input.mode === 'read' ? 'read' : 'upload';
  if (!input.signedIn || !input.uid) return deny('unauthenticated', 'Cần đăng nhập trước khi đính kèm tệp.');
  if (!REV_ID.test(input.revisionId || '')) return deny('invalid-argument', 'Mã phiên bản không hợp lệ.');
  if (input.lockedClaim) return deny('permission-denied', 'Tài khoản đang bị khóa.');
  if (!input.emailVerified) return deny('permission-denied', 'Email chưa được xác minh.');
  if (input.accountKind === 'CUSTOMER') return deny('permission-denied', 'Tài khoản khách không mở tệp tài liệu nội bộ.');
  const profileStatus = input.profileStatus ?? '';
  if (profileStatus !== '' && profileStatus !== 'ACTIVE') {
    return deny('permission-denied', 'Tài khoản đang bị khóa hoặc chưa được kích hoạt.');
  }
  if (!input.role && !input.adminClaim && input.tokenRole !== 'SUPREME_ADMIN') {
    return deny('permission-denied', 'Hồ sơ chưa có vai trò.');
  }
  if (!input.revisionExists || !input.registerExists) return deny('not-found', 'Không thấy phiên bản tài liệu.');
  if (input.archived) return deny('permission-denied', 'Tài liệu đã lưu trữ.');
  if (!entityOk(input)) return deny('permission-denied', 'Không xem tệp của pháp nhân khác.');
  const privileged = board(input) || controller(input) || approver(input);
  if (mode === 'read') {
    const status = input.revisionStatus;
    if (status === 'TRIAL' || status === 'RELEASED') {
      const readers = input.fileReaderDepartments || [];
      const open = readers.length === 0 || readers.includes(input.departmentCode) || privileged;
      if (!open) return deny('permission-denied', 'Bạn không được xem tệp này.');
      return { ok: true, expiresAt: input.nowMs + GRANT_TTL_MS };
    }
    if (status === 'DRAFT' || status === 'OBSOLETE') {
      if (!(author(input) || privileged)) return deny('permission-denied', 'Bạn không được xem tệp này.');
      return { ok: true, expiresAt: input.nowMs + GRANT_TTL_MS };
    }
    return deny('permission-denied', 'Bạn không được xem tệp này.');
  }
  if (input.revisionStatus !== 'DRAFT' || (input.approvalState !== 'NONE' && input.approvalState !== 'REJECTED')) {
    return deny('permission-denied', 'Chỉ tải tệp lên phiên bản nháp chưa trình hoặc đã bị trả lại.');
  }
  if (!(author(input) || controller(input) || board(input))) {
    return deny('permission-denied', 'Bạn không được tải tệp lên phiên bản này.');
  }
  if (!Array.isArray(input.files) || input.files.length === 0) return deny('invalid-argument', 'Cần chọn tệp.');
  if (input.files.length > DOC_MAX_FILES_PER_GRANT) return deny('invalid-argument', 'Mỗi lần chỉ gửi tối đa 10 tệp.');
  if (input.files.length + input.existingFileCount > DOC_MAX_FILES_PER_REVISION) {
    return deny('invalid-argument', 'Mỗi phiên bản tối đa 20 tệp.');
  }
  for (const file of input.files) {
    const issue = docFileIntentIssue(file);
    if (issue) return deny('invalid-argument', issue);
  }
  return { ok: true, expiresAt: input.nowMs + GRANT_TTL_MS };
}

export function docGrantScope(entity: string, docId: string, revisionId: string): string {
  return `${entity}/${docId}/${revisionId}`;
}

/** Giữ mọi claim hiện có. Chỉ thêm hoặc gia hạn quyền của một phiên bản. */
export function mergeDocUploadGrant(
  existing: Record<string, unknown> | null | undefined,
  scope: string,
  expiresAt: number
): Record<string, unknown> {
  return { ...(existing || {}), migDocUp: scope, migDocUpExp: expiresAt };
}

export function mergeDocReadGrant(
  existing: Record<string, unknown> | null | undefined,
  scope: string,
  expiresAt: number
): Record<string, unknown> {
  return { ...(existing || {}), migDocRd: scope, migDocRdExp: expiresAt };
}

export function claimsByteLength(claims: Record<string, unknown>): number {
  return Buffer.byteLength(JSON.stringify(claims));
}
