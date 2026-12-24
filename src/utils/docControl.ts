/**
 * Kiểm soát tài liệu kỹ thuật — kiểu, nhãn phiên bản, khóa liên kết và nút trên giao diện.
 * Quyết định thật nằm ở Cloud Functions. File này chỉ để hiện hoặc ẩn nút.
 */

import type { ERPUserAccount } from '../types/erp';

export type DocEntity = 'MIG' | 'MVN' | 'MSG';
export type DocLifecycle = 'CONTROLLED' | 'RECORD' | 'LIVING' | 'REPORT';
export type DocRegisterStatus = 'NO_REVISION' | 'DRAFT' | 'TRIAL' | 'RELEASED' | 'OBSOLETE';
export type DocRevStatus = 'DRAFT' | 'TRIAL' | 'RELEASED' | 'OBSOLETE';
export type DocApprovalState = 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';
export type TrialApproverMode = 'SAME' | 'DEPT_HEAD_ONLY' | 'NONE';
export type RevScheme = 'ALPHA' | 'NUMERIC';
export type RaciMark = 'R' | 'A' | 'C' | 'I';

export interface DocFileRef {
  name: string;
  storagePath: string;
  contentType: string;
  size: number;
  sha256Client: string;
  uploadedAt: string;
  uploaderUid: string;
}

export interface DocLinks {
  productCodes: string[];
  modelCodes: string[];
  pcbRevs: string[];
  contractIds: string[];
  planIds: string[];
  lotIds: string[];
}

export interface DocStatusEvent {
  at: string;
  by: string;
  byUid: string;
  from: string;
  to: string;
  comment: string;
}

export interface DocRegisterRecord {
  id: string;
  entity: DocEntity;
  code: string;
  title: string;
  folderCode: string;
  folderGroup: string;
  docType: string;
  lifecycleClass: DocLifecycle;
  purpose: string;
  requiredContent: string;
  controlNotes: string;
  formatHint: string;
  cycleHint: string;
  scope: string;
  raci: Record<string, RaciMark | string>;
  inputCodes: string[];
  originalOwnerKey: '' | 'PHONG' | 'GIANG' | string;
  proposed: boolean;
  fileReaderDepartments: string[];
  linkKeys: string[];
  revScheme?: RevScheme;
  currentRevisionId: string;
  currentRevLabel: string;
  currentStatus: DocRegisterStatus;
  nextReviewAt: string;
  archived: boolean;
  seedVersion?: number;
  createdAt: string;
  createdByUid: string;
  updatedAt: string;
  updatedByUid: string;
}

export interface DocRevisionRecord {
  id: string;
  docId: string;
  code: string;
  entity: DocEntity;
  folderGroup: string;
  label: string;
  status: DocRevStatus;
  approvalState: DocApprovalState;
  targetStatus: '' | 'TRIAL' | 'RELEASED';
  approvalId: string;
  changeSummary: string;
  ecnId: string;
  effectiveFrom: string;
  trialScope: string;
  links: DocLinks;
  linkKeys: string[];
  files: DocFileRef[];
  externalRef: string;
  authorUid: string;
  authorName: string;
  submittedAt: string;
  submittedByUid: string;
  decidedAt: string;
  decidedByUid: string;
  decidedByName: string;
  rejectReason: string;
  releasedAt: string;
  obsoletedAt: string;
  obsoleteReason: string;
  supersededByRevId: string;
  supersedesRevId: string;
  history: DocStatusEvent[];
  updatedAt: string;
  updatedByUid: string;
}

export interface OwnerAlias {
  label: string;
  profileId: string;
  roleTitle: string;
}

export interface DocControlSettings {
  id: string;
  kind: 'DOC_CONTROL';
  entity: DocEntity;
  controllerProfileIds: string[];
  authorDepartments: Record<string, string[]>;
  approverProfileIds: Record<string, string[]>;
  approverDeptHeads: Record<string, string[]>;
  trialApproverMode: TrialApproverMode;
  ownerAliases: Record<string, OwnerAlias>;
  roles: Record<string, string>;
  defaultFileReaders: Record<string, string[]>;
  revScheme: RevScheme;
  reviewIntervalMonths: number;
  ownerEntityNote: string;
  updatedAt: string;
  updatedByUid: string;
}

/** Vai trò mặc định khi danh mục ghi Anh Phong / Anh Giang. Không gán một người cụ thể. */
export const DEFAULT_OWNER_ALIASES: Record<string, OwnerAlias> = {
  PHONG: { label: 'Anh Phong', profileId: '', roleTitle: 'Điều hành sản xuất' },
  GIANG: { label: 'Anh Giang', profileId: '', roleTitle: 'Kế toán trưởng Meritronics Sài Gòn' },
};

export const DOC_DEPARTMENTS: Array<{ code: string; label: string }> = [
  { code: 'BAN_TONG_GIAM_DOC', label: 'Ban Tổng Giám đốc' },
  { code: 'KHOI_RD_CONG_NGHE', label: 'Khối R&D công nghệ' },
  { code: 'KHOI_SAN_XUAT_MES', label: 'Khối sản xuất' },
  { code: 'PHONG_QA_QC', label: 'Phòng QA/QC' },
  { code: 'PHONG_MUA_HANG_KHO', label: 'Phòng mua hàng kho' },
  { code: 'PHONG_KINH_DOANH', label: 'Phòng kinh doanh' },
  { code: 'PHONG_HANH_CHINH_NHAN_SU', label: 'Phòng hành chính nhân sự' },
  { code: 'PHONG_CSKH_BAO_HANH', label: 'Phòng CSKH bảo hành' },
  { code: 'PHONG_TAI_CHINH_KE_TOAN', label: 'Phòng tài chính kế toán' },
  { code: 'TT_NC_PTSP', label: 'Trung tâm nghiên cứu PTSP' },
];

const LINK_VALUE = /^[A-Za-z0-9_.:-]{1,140}$/;

export function emptyLinks(): DocLinks {
  return { productCodes: [], modelCodes: [], pcbRevs: [], contractIds: [], planIds: [], lotIds: [] };
}

export function folderGroupOf(folderCode: string): string {
  const head = (folderCode || '').split('.')[0] || '';
  return /^\d{2}$/.test(head) ? head : '';
}

export function registerDocId(entity: DocEntity, code: string): string {
  return `doc-${entity.toLowerCase()}-${code.toLowerCase()}`;
}

export function revisionDocId(docId: string, label: string): string {
  return `${docId}-r-${label.toLowerCase()}`;
}

export function hoChiMinhToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function formatViDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

function alphaToNumber(label: string): number {
  let value = 0;
  for (const char of label) value = value * 26 + (char.charCodeAt(0) - 64);
  return value;
}

function numberToAlpha(value: number): string {
  let rest = value;
  let out = '';
  while (rest > 0) {
    rest -= 1;
    out = String.fromCharCode(65 + (rest % 26)) + out;
    rest = Math.floor(rest / 26);
  }
  return out || 'A';
}

/** A → B → … → Z → AA. 1.0 → 1.1. Không có bản trước thì A hoặc 1.0. */
export function nextRevisionLabel(existing: string[], scheme: RevScheme): string {
  if (scheme === 'NUMERIC') {
    const minors = existing
      .map((label) => /^(\d+)\.(\d+)$/.exec(label))
      .filter((match): match is RegExpExecArray => Boolean(match))
      .map((match) => ({ major: Number(match[1]), minor: Number(match[2]) }));
    if (minors.length === 0) return '1.0';
    const top = minors.sort((a, b) => a.major - b.major || a.minor - b.minor).at(-1)!;
    return `${top.major}.${top.minor + 1}`;
  }
  const alphas = existing.filter((label) => /^[A-Z]+$/.test(label));
  if (alphas.length === 0) return 'A';
  const top = alphas.map(alphaToNumber).sort((a, b) => a - b).at(-1) || 0;
  return numberToAlpha(top + 1);
}

export function sanitizeLinkValue(value: string): string {
  const clean = value.trim();
  return LINK_VALUE.test(clean) ? clean : '';
}

export function buildLinkKeys(links: DocLinks): string[] {
  const keys: string[] = [];
  const push = (key: string) => {
    if (LINK_VALUE.test(key) && !keys.includes(key)) keys.push(key);
  };
  for (const code of links.productCodes) {
    const product = sanitizeLinkValue(code);
    if (product) push(`p:${product}`);
  }
  const product = sanitizeLinkValue(links.productCodes[0] || '');
  for (const model of links.modelCodes) {
    const value = sanitizeLinkValue(model);
    if (product && value) push(`m:${product}:${value}`);
  }
  for (const rev of links.pcbRevs) {
    const value = sanitizeLinkValue(rev);
    if (product && value) push(`pcb:${product}:${value}`);
  }
  for (const id of links.contractIds) {
    const value = sanitizeLinkValue(id);
    if (value) push(`c:${value}`);
  }
  for (const id of links.planIds) {
    const value = sanitizeLinkValue(id);
    if (value) push(`plan:${value}`);
  }
  for (const id of links.lotIds) {
    const value = sanitizeLinkValue(id);
    if (value) push(`lot:${value}`);
  }
  return keys.slice(0, 60);
}

export function isPendingEffective(revision: Pick<DocRevisionRecord, 'status' | 'effectiveFrom'>, today = hoChiMinhToday()): boolean {
  return revision.status === 'RELEASED' && /^\d{4}-\d{2}-\d{2}$/.test(revision.effectiveFrom) && revision.effectiveFrom > today;
}

export function revisionDisplayStatus(revision: Pick<DocRevisionRecord, 'status' | 'effectiveFrom'>, today = hoChiMinhToday()): string {
  if (isPendingEffective(revision, today)) return 'PENDING_EFFECTIVE';
  return revision.status;
}

export function ownerDisplay(settings: DocControlSettings | null, ownerKey: string): string {
  if (!ownerKey) return '';
  const alias = settings?.ownerAliases?.[ownerKey];
  if (alias?.roleTitle) return alias.roleTitle;
  if (alias?.label) return alias.label;
  return settings?.roles?.[ownerKey] || ownerKey;
}

export function roleDisplay(settings: DocControlSettings | null, roleKey: string): string {
  const alias = settings?.ownerAliases?.[roleKey];
  if (alias?.roleTitle) return alias.roleTitle;
  return settings?.roles?.[roleKey] || alias?.label || roleKey;
}

export function isBroadUser(user: ERPUserAccount | null | undefined): boolean {
  if (!user || user.status !== 'ACTIVE') return false;
  return user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC' || user.entity === 'ALL';
}

export function isDocBoard(user: ERPUserAccount | null | undefined): boolean {
  if (!user || user.status !== 'ACTIVE' || user.accountKind === 'CUSTOMER') return false;
  return user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC';
}

function listed(ids: string[] | undefined, user: ERPUserAccount): boolean {
  return Boolean(ids?.includes(user.id));
}

export interface DocButtonInput {
  user: ERPUserAccount | null;
  settings: DocControlSettings | null;
  register: Pick<DocRegisterRecord, 'entity' | 'folderGroup' | 'archived' | 'currentRevisionId'> | null;
  revision: Pick<DocRevisionRecord, 'status' | 'approvalState' | 'authorUid' | 'files' | 'id'> | null;
  otherOpen: boolean;
  approverUids?: string[];
  requesterUid?: string;
}

export interface DocButtons {
  canCreate: boolean;
  canEdit: boolean;
  canSubmitTrial: boolean;
  canSubmitRelease: boolean;
  canObsolete: boolean;
  canApprove: boolean;
  reason?: string;
}

export function docButtons(input: DocButtonInput): DocButtons {
  const user = input.user;
  const none: DocButtons = {
    canCreate: false, canEdit: false, canSubmitTrial: false, canSubmitRelease: false, canObsolete: false, canApprove: false,
  };
  if (!user || user.status !== 'ACTIVE' || user.accountKind === 'CUSTOMER') return none;
  const board = isDocBoard(user);
  const settings = input.settings;
  const register = input.register;
  if (!register || register.archived) return { ...none, reason: register?.archived ? 'Tài liệu đã lưu trữ.' : undefined };
  if (user.entity !== 'ALL' && user.entity !== register.entity && !board) return none;
  if (!settings && !board) {
    return { ...none, reason: 'Chưa cấu hình phân quyền tài liệu – liên hệ Ban Giám đốc.' };
  }
  const group = register.folderGroup;
  const controllers = settings?.controllerProfileIds || [];
  const authors = settings?.authorDepartments?.[group] || [];
  const approverIds = settings?.approverProfileIds?.[group] || [];
  const approverDepts = settings?.approverDeptHeads?.[group] || [];
  const controller = listed(controllers, user);
  const authorDept = authors.includes(user.departmentCode);
  const groupApprover = listed(approverIds, user) || (user.role === 'DEPT_HEAD' && approverDepts.includes(user.departmentCode));
  const canAuthor = board || controller || authorDept;
  const revision = input.revision;
  const isAuthor = Boolean(revision && (revision.authorUid === user.id));
  const editable = Boolean(revision && revision.status === 'DRAFT' && (revision.approvalState === 'NONE' || revision.approvalState === 'REJECTED'));
  const pending = revision?.approvalState === 'PENDING';
  return {
    canCreate: canAuthor && !input.otherOpen,
    canEdit: editable && (isAuthor || controller || board),
    canSubmitTrial: editable && (isAuthor || controller || board) && !pending,
    canSubmitRelease: Boolean(
      revision &&
      (revision.status === 'DRAFT' || revision.status === 'TRIAL') &&
      revision.approvalState !== 'PENDING' &&
      (isAuthor || controller || board)
    ),
    canObsolete: Boolean(revision && (revision.status === 'RELEASED' || revision.status === 'TRIAL') && (board || controller || groupApprover)),
    canApprove: Boolean(
      revision &&
      revision.approvalState === 'PENDING' &&
      input.requesterUid !== user.id &&
      revision.authorUid !== user.id &&
      ((input.approverUids || []).includes(user.id) || board)
    ),
  };
}

export function emptyDocSettings(entity: DocEntity, roles: Record<string, string> = {}): DocControlSettings {
  return {
    id: `doc-control-${entity}`,
    kind: 'DOC_CONTROL',
    entity,
    controllerProfileIds: [],
    authorDepartments: {},
    approverProfileIds: {},
    approverDeptHeads: {},
    trialApproverMode: 'SAME',
    ownerAliases: {
      PHONG: { ...DEFAULT_OWNER_ALIASES.PHONG },
      GIANG: { ...DEFAULT_OWNER_ALIASES.GIANG },
    },
    roles,
    defaultFileReaders: {},
    revScheme: 'ALPHA',
    reviewIntervalMonths: 12,
    ownerEntityNote: '',
    updatedAt: new Date().toISOString(),
    updatedByUid: '',
  };
}

export function settingsOpenQuestions(settings: DocControlSettings | null): string[] {
  if (!settings) return ['Chưa có bản cài đặt phân quyền tài liệu.'];
  const notes: string[] = [];
  const approverCount = Object.values(settings.approverProfileIds).reduce((sum, list) => sum + list.length, 0) +
    Object.values(settings.approverDeptHeads).reduce((sum, list) => sum + list.length, 0);
  if (approverCount === 0) notes.push('Chưa gán người duyệt cuối cho các nhóm tài liệu.');
  if (!settings.ownerAliases.PHONG?.profileId) notes.push('Chưa gắn hồ sơ cho vai trò Điều hành sản xuất (Anh Phong).');
  if (!settings.ownerAliases.GIANG?.profileId) notes.push('Chưa gắn hồ sơ cho vai trò Kế toán trưởng Meritronics Sài Gòn (Anh Giang).');
  if (!settings.ownerEntityNote.trim()) notes.push('Chưa ghi chú pháp nhân sở hữu danh mục.');
  return notes;
}

export function listFilterStatus(
  register: DocRegisterRecord,
  revisions: DocRevisionRecord[],
  today = hoChiMinhToday()
): string {
  const own = revisions.filter((rev) => rev.docId === register.id);
  const waiting = own.find((rev) => isPendingEffective(rev, today) && rev.id !== register.currentRevisionId);
  if (waiting) return 'PENDING_EFFECTIVE';
  const current = own.find((rev) => rev.id === register.currentRevisionId);
  if (current && isPendingEffective(current, today)) return 'PENDING_EFFECTIVE';
  const open = own
    .filter((rev) => rev.status !== 'OBSOLETE')
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  if (open[0]) return open[0].status;
  return register.currentStatus || 'NO_REVISION';
}
