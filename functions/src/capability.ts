/**
 * Mục 18 Hồ sơ năng lực & Chứng nhận: P. Văn phòng thêm / sửa / gửi bản cấp lại, Ban Tổng Giám đốc duyệt hoặc trả lại.
 *
 * Lưu ở erp_capability_docs, chỉ ghi qua writeCapability và đọc qua readCapability (capabilityCallables.ts).
 * Collection này không có khối match trong firestore.rules nên trình duyệt không đọc / ghi trực tiếp được:
 * bản nháp chỉ P. Văn phòng cùng pháp nhân và Ban TGĐ nhìn thấy.
 *
 * Mỗi hồ sơ có `current` (bản đã duyệt, đang dùng) và `draft` (bản chờ duyệt hoặc bị trả lại). Trình bản mới không
 * đụng tới `current`; chỉ khi Ban TGĐ duyệt thì bản cũ mới chuyển sang `past`.
 *
 * Phiếu ở phân hệ 19 (erp_approvals/apr-doc-cap-*) chỉ để báo có việc chờ: tiền tố apr-doc- đã bị rules khóa ghi từ
 * trình duyệt, và phiếu không chứa tên, số hiệu vì trưởng phòng khác cùng pháp nhân đọc được danh sách phiếu.
 *
 * Lõi thuần, không phụ thuộc firebase-admin: giao diện và test dùng chung.
 */
import { isActiveStaff, resolveIdentity, type Caller, type Reader } from './attendanceWrite';
import { isDeptMember } from './extraDepartments';
import { canViewLibrary, LIBRARY_COLLECTION, toLibraryRecord, type LibraryActor, type LibraryRecord } from './libraryFiles';

export const CAPABILITY_COLLECTION = 'erp_capability_docs';
export const CAPABILITY_MODULE = '18_HO_SO_NANG_LUC';
export const CAPABILITY_OFFICE_DEPT = 'PHONG_HANH_CHINH_NHAN_SU';
export const EXPIRY_WARN_DAYS = 90;
const PAST_MAX = 50;
const HISTORY_MAX = 100;
export const REASON_MIN = 5;
export const REASON_MAX = 1000;

export const CAPABILITY_CATEGORIES = ['ISO', 'HOP_CHUAN_HOP_QUY', 'BAN_QUYEN_PHAN_MEM', 'GIAY_PHEP', 'GIAI_THUONG', 'KHAC'] as const;
export type CapabilityCategory = (typeof CAPABILITY_CATEGORIES)[number];
export const CATEGORY_LABELS: Record<CapabilityCategory, string> = {
  ISO: 'Chứng nhận ISO',
  HOP_CHUAN_HOP_QUY: 'Hợp chuẩn, hợp quy',
  BAN_QUYEN_PHAN_MEM: 'Bản quyền phần mềm',
  GIAY_PHEP: 'Giấy phép',
  GIAI_THUONG: 'Giải thưởng',
  KHAC: 'Khác',
};
/** Loại giấy tờ có thể không có số hiệu. */
export const NUMBER_OPTIONAL: readonly CapabilityCategory[] = ['GIAI_THUONG', 'KHAC'];

export type CapabilityEntity = 'MIG' | 'MVN' | 'MSG';
export const CAPABILITY_ENTITIES: readonly CapabilityEntity[] = ['MIG', 'MVN', 'MSG'];
export type SubmitKind = 'NEW' | 'EDIT' | 'RENEW';

export interface CapabilityFile {
  fileId: string;
  path: string;
  name: string;
  size: number;
  /**
   * Khi duyệt thì mở cho nhân sự cùng pháp nhân. Máy chủ tự xác định, không nhận từ trình duyệt: chỉ tệp do chính
   * người gửi tải lên từ biểu mẫu phân hệ 18 (bản ghi Thư viện có uploadSource).
   */
  openOnApprove: boolean;
}

/** Phần trình duyệt gửi lên. */
export type CapabilityFileRef = Omit<CapabilityFile, 'openOnApprove'>;

/** Dấu trên bản ghi Thư viện do biểu mẫu phân hệ 18 tạo. Chỉ người có quyền ghi Thư viện đặt được. */
export const CAPABILITY_UPLOAD_SOURCE = 'CAPABILITY_FORM';

export interface CapabilityFields {
  title: string;
  category: CapabilityCategory;
  certNumber: string;
  issuer: string;
  issuedOn: string;
  /** '' khi không thời hạn. */
  expiresOn: string;
  noExpiry: boolean;
  scope: string;
  file: CapabilityFile | null;
}

export interface CapabilityVersion extends CapabilityFields {
  rev: number;
  kind: SubmitKind;
  changeNote: string;
  submittedBy: string;
  submittedAt: string;
  approvedBy: string;
  approvedAt: string;
  replacedAt?: string;
}

export interface CapabilityDraft extends CapabilityVersion {
  state: 'PENDING' | 'REJECTED';
  /** uid và mã hồ sơ của mọi người đã soạn bản này: không ai trong số đó được tự duyệt. */
  authorIds: string[];
  approvalId: string;
  rejectReason: string;
  rejectedBy: string;
  rejectedAt: string;
}

export interface CapabilityEvent {
  at: string;
  byUid: string;
  by: string;
  action: 'SUBMIT' | 'AMEND' | 'APPROVE' | 'REJECT';
  rev: number;
  note: string;
}

export interface CapabilityDoc {
  id: string;
  entity: CapabilityEntity;
  /** Khóa của thẻ có sẵn mà hồ sơ này thay; '' nếu là hồ sơ mới. */
  seedKey: string;
  current: CapabilityVersion | null;
  draft: CapabilityDraft | null;
  past: CapabilityVersion[];
  history: CapabilityEvent[];
  submissionCount: number;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

type Raw = Record<string, unknown>;
type Code = 'invalid-argument' | 'permission-denied' | 'failed-precondition' | 'not-found' | 'aborted';
export interface PlannedWrite {
  path: string;
  data: Raw;
  merge: boolean;
}
export type CapabilityPlan = { ok: true; doc: CapabilityDoc; writes: PlannedWrite[] } | { ok: false; code: Code; message: string };

const fail = (code: Code, message: string): { ok: false; code: Code; message: string } => ({ ok: false, code, message });
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const clean = (v: unknown): string => text(v).replace(/\s+/g, ' ').trim();

// ---- Ngày và hiệu lực ----

/** Ngày hôm nay theo giờ Việt Nam (yyyy-mm-dd). */
export function vnToday(nowMs: number): string {
  return new Date(nowMs + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const t = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === value;
}

export type Validity = 'NO_EXPIRY' | 'VALID' | 'EXPIRING' | 'EXPIRED';

/** Ngày hết hạn là ngày cuối còn hiệu lực. daysLeft âm = đã quá hạn. */
export function validityOf(v: Pick<CapabilityFields, 'expiresOn' | 'noExpiry'>, today: string): { state: Validity; daysLeft: number | null } {
  if (v.noExpiry || !isRealDate(v.expiresOn)) return { state: 'NO_EXPIRY', daysLeft: null };
  const daysLeft = Math.round((Date.parse(`${v.expiresOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (daysLeft < 0) return { state: 'EXPIRED', daysLeft };
  return { state: daysLeft <= EXPIRY_WARN_DAYS ? 'EXPIRING' : 'VALID', daysLeft };
}

/** Lỗi nhập liệu bằng tiếng Việt; '' nếu hợp lệ. Biểu mẫu và máy chủ dùng chung. */
export function fieldsIssue(f: Omit<CapabilityFields, 'file'>, today: string): string {
  if (!f.title) return 'Nhập tên hồ sơ, chứng nhận.';
  if (f.title.length > 200) return 'Tên hồ sơ tối đa 200 ký tự.';
  if (!CAPABILITY_CATEGORIES.includes(f.category)) return 'Chọn loại hồ sơ.';
  if (!f.certNumber && !NUMBER_OPTIONAL.includes(f.category)) return 'Nhập số hiệu ghi trên giấy.';
  if (f.certNumber.length > 100) return 'Số hiệu tối đa 100 ký tự.';
  if (!f.issuer) return 'Nhập nơi cấp.';
  if (f.issuer.length > 200) return 'Nơi cấp tối đa 200 ký tự.';
  if (!isRealDate(f.issuedOn)) return 'Nhập ngày cấp.';
  if (f.issuedOn > today) return 'Ngày cấp không được sau hôm nay.';
  if (f.noExpiry) {
    if (f.expiresOn) return 'Hồ sơ không thời hạn thì bỏ trống ngày hết hạn.';
  } else {
    if (!isRealDate(f.expiresOn)) return 'Nhập ngày hết hạn, hoặc chọn Không thời hạn.';
    if (f.expiresOn <= f.issuedOn) return 'Ngày hết hạn phải sau ngày cấp.';
  }
  if (f.scope.length > 1000) return 'Phạm vi áp dụng tối đa 1000 ký tự.';
  return '';
}

export function readFields(raw: unknown): Omit<CapabilityFields, 'file'> {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Raw;
  return {
    title: clean(d.title),
    category: text(d.category) as CapabilityCategory,
    certNumber: clean(d.certNumber),
    issuer: clean(d.issuer),
    issuedOn: text(d.issuedOn).trim(),
    expiresOn: text(d.expiresOn).trim(),
    noExpiry: d.noExpiry === true,
    scope: text(d.scope).trim(),
  };
}

// ---- Người gọi ----

export interface CapabilityWho {
  uid: string;
  profileId: string;
  name: string;
  active: boolean;
  supreme: boolean;
  board: boolean;
  office: boolean;
  entity: string;
  library: LibraryActor;
}

export async function capabilityWho(caller: Caller, read: Reader, nowMs: number): Promise<CapabilityWho> {
  const id = await resolveIdentity(caller, read);
  // Quản trị tối cao cũng luôn có hồ sơ theo uid (resolveIdentity đã đối chiếu claim với hồ sơ).
  const p = id.profile;
  const active = caller.claims.locked !== true && isActiveStaff(p);
  // Chỉ quản trị thật (claim trong token khớp hồ sơ). Nhân viên Văn phòng có role SUPREME_ADMIN mà không có claim
  // vẫn thêm, sửa được theo phòng, nhưng không duyệt.
  const supreme = active && id.admin;
  return {
    uid: caller.uid,
    profileId: text(p.id) || caller.uid,
    name: (text(p.fullName) || text(p.email) || caller.uid).slice(0, 120),
    active,
    supreme,
    board: supreme || (active && p.departmentCode === 'BAN_TONG_GIAM_DOC'),
    office: active && isDeptMember(p, CAPABILITY_OFFICE_DEPT, nowMs),
    entity: text(p.entity) || 'MIG',
    library: {
      accountKind: text(p.accountKind), status: text(p.status), role: text(p.role),
      departmentCode: text(p.departmentCode), entity: text(p.entity) || 'MIG', passwordResetRequired: p.authPasswordResetRequired === true,
    },
  };
}

const seesEntity = (w: CapabilityWho, entity: string) => w.board || w.entity === 'ALL' || w.entity === entity;
/** Thêm, sửa, gửi bản cấp lại: P. Văn phòng đúng pháp nhân, hoặc quản trị tối cao. */
export const canSubmitCapability = (w: CapabilityWho, entity: string): boolean => w.supreme || (w.office && seesEntity(w, entity));
export const canSeeDraft = (w: CapabilityWho, d: CapabilityDoc): boolean => w.active && (w.board || (w.office && seesEntity(w, d.entity)));
/** Bản scan mức Theo phòng ban của Văn phòng: người kiêm nhiệm Văn phòng cũng dùng được như người của phòng. */
const officeScan = (w: CapabilityWho, record: LibraryRecord) =>
  w.active && w.office && seesEntity(w, record.entity) && record.viewLevel === 'PHONG_BAN' && record.ownerDept === CAPABILITY_OFFICE_DEPT;

/** Được mở tệp qua hồ sơ: tệp phải đang gắn với đúng hồ sơ mà người này xem được bản nháp. Không mở tệp Mật hay tệp phòng khác. */
export function capabilityOpensFile(w: CapabilityWho, d: CapabilityDoc | null, fileId: string, path: string, record: LibraryRecord): boolean {
  return !!d && canSeeDraft(w, d) && record.entity === d.entity && officeScan(w, record) &&
    [d.current, d.draft, ...d.past].some((v) => v?.file?.fileId === fileId && v.file.path === path);
}
const isAuthor = (w: CapabilityWho, draft: CapabilityDraft) => draft.authorIds.includes(w.uid) || draft.authorIds.includes(w.profileId);

// ---- Ghi ----

const DOC_ID = /^cap-[a-z0-9-]{4,90}$/;
export const isCapabilityId = (id: string): boolean => DOC_ID.test(id);
const SEED_KEY = /^seed-[a-z0-9-]{1,60}$/;
export const capabilitySeedDocId = (seedKey: string) => `cap-${seedKey}`;
const slipId = (docId: string, n: number) => `apr-doc-${docId}-${n}`;

async function resolveFile(w: CapabilityWho, raw: unknown, entity: string, keep: Array<CapabilityFile | null | undefined>, read: Reader):
Promise<{ ok: true; file: CapabilityFile | null } | { ok: false; code: Code; message: string }> {
  if (!raw) return { ok: true, file: null };
  const input = raw as Raw;
  const fileId = text(input.fileId);
  const path = text(input.path);
  // Giữ nguyên tệp đã gắn ở bản đang dùng hoặc bản nháp: không cần tra lại quyền xem tệp.
  const kept = keep.find((f) => f && f.fileId === fileId && f.path === path);
  if (kept) return path.startsWith(`library/${entity}/`) ? { ok: true, file: kept } : fail('invalid-argument', 'Tệp đính kèm thuộc pháp nhân khác. Chọn lại tệp.');
  if (!/^lib-[a-z0-9-]{6,40}$/.test(fileId)) return fail('invalid-argument', 'Tệp đính kèm không hợp lệ.');
  const data = await read(`${LIBRARY_COLLECTION}/${fileId}`);
  const record = toLibraryRecord(data || undefined);
  if (!record.exists || !(canViewLibrary(w.library, w.uid, record) || officeScan(w, record))) return fail('not-found', 'Không tìm thấy tệp đính kèm trong Thư viện.');
  if (record.entity !== entity) return fail('invalid-argument', 'Tệp đính kèm thuộc pháp nhân khác. Chọn lại tệp.');
  if (record.status !== 'ACTIVE') return fail('failed-precondition', 'Tệp đính kèm đã lưu trữ. Chọn tệp khác.');
  const hit = record.versions.find((v) => v.path === path && v.path.startsWith(`library/${entity}/${fileId}/`));
  if (!hit) return fail('not-found', 'Không tìm thấy phiên bản tệp này trong Thư viện.');
  const openOnApprove = data?.uploadSource === CAPABILITY_UPLOAD_SOURCE && record.createdByUid === w.uid &&
    record.viewLevel === 'PHONG_BAN' && record.ownerDept === CAPABILITY_OFFICE_DEPT;
  return { ok: true, file: { fileId, path: hit.path, name: hit.name, size: hit.size, openOnApprove } };
}

const pushHistory = (d: CapabilityDoc | null, e: CapabilityEvent) => [...(d?.history || []), e].slice(-HISTORY_MAX);

async function planSubmit(w: CapabilityWho, input: Raw, read: Reader, now: string, newId: () => string): Promise<CapabilityPlan> {
  const entity = text(input.entity) as CapabilityEntity;
  if (!CAPABILITY_ENTITIES.includes(entity)) return fail('invalid-argument', 'Chọn pháp nhân.');
  if (!canSubmitCapability(w, entity)) return fail('permission-denied', 'Chỉ Phòng Hành chính - Văn phòng của pháp nhân này được thêm, sửa hồ sơ năng lực.');

  const seedKey = text(input.seedKey);
  if (seedKey && !SEED_KEY.test(seedKey)) return fail('invalid-argument', 'Thẻ có sẵn không hợp lệ.');
  const givenId = text(input.id);
  if (givenId && !DOC_ID.test(givenId)) return fail('invalid-argument', 'Mã hồ sơ không hợp lệ.');
  const id = givenId || (seedKey ? capabilitySeedDocId(seedKey) : newId());
  const cur = (await read(`${CAPABILITY_COLLECTION}/${id}`)) as unknown as CapabilityDoc | null;
  if (givenId && !cur) return fail('not-found', 'Không tìm thấy hồ sơ này.');
  if (cur) {
    if (!canSubmitCapability(w, cur.entity)) return fail('permission-denied', 'Hồ sơ này thuộc pháp nhân khác.');
    if (text(input.ifMatch) !== cur.updatedAt) return fail('aborted', 'Hồ sơ vừa được người khác cập nhật. Tải lại rồi thử lại.');
    if (cur.current && cur.entity !== entity) return fail('failed-precondition', 'Hồ sơ đã duyệt không đổi pháp nhân được. Thêm hồ sơ mới cho pháp nhân kia.');
  }

  const today = vnToday(Date.parse(now));
  const fields = readFields(input.fields);
  const issue = fieldsIssue(fields, today);
  if (issue) return fail('invalid-argument', issue);
  const changeNote = text(input.changeNote).trim();
  if (changeNote.length > 1000) return fail('invalid-argument', 'Ghi chú tối đa 1000 ký tự.');
  const kind: SubmitKind = !cur?.current ? 'NEW' : input.kind === 'RENEW' ? 'RENEW' : 'EDIT';
  if (kind === 'RENEW' && cur?.current && fields.issuedOn <= cur.current.issuedOn) {
    return fail('invalid-argument', 'Bản cấp lại phải có ngày cấp sau ngày cấp của bản đang dùng.');
  }
  const picked = await resolveFile(w, (input.fields as Raw | undefined)?.file, entity, [cur?.current?.file, cur?.draft?.file], read);
  if (!picked.ok) return picked;

  // Sửa bản đang chờ thì giữ nguyên phiếu ở phân hệ 19; bản bị trả lại hoặc bản mới thì mở phiếu mới.
  const pending = cur?.draft?.state === 'PENDING' ? cur.draft : null;
  const submissionCount = (cur?.submissionCount || 0) + (pending ? 0 : 1);
  const approvalId = pending ? pending.approvalId : slipId(id, submissionCount);
  const authorIds = [...new Set([...(cur?.draft?.authorIds || []), w.uid, w.profileId])];
  const rev = (cur?.current?.rev || 0) + 1;
  const draft: CapabilityDraft = {
    ...fields, file: picked.file, rev, kind, changeNote,
    submittedBy: w.name, submittedAt: now, approvedBy: '', approvedAt: '',
    state: 'PENDING', authorIds, approvalId, rejectReason: '', rejectedBy: '', rejectedAt: '',
  };
  const doc: CapabilityDoc = {
    id, entity, seedKey: cur ? cur.seedKey : seedKey,
    current: cur?.current || null, draft, past: cur?.past || [],
    history: pushHistory(cur, { at: now, byUid: w.uid, by: w.name, action: pending ? 'AMEND' : 'SUBMIT', rev, note: changeNote }),
    submissionCount, createdAt: cur?.createdAt || now, createdBy: cur?.createdBy || w.name, updatedAt: now,
  };
  const slip: Raw = {
    id: approvalId,
    title: `Hồ sơ năng lực chờ duyệt: ${CATEGORY_LABELS[fields.category]} (${entity})`,
    brief: 'Mở phân hệ 18 để xem nội dung rồi duyệt hoặc trả lại.',
    dept: CAPABILITY_OFFICE_DEPT, requester: w.name, requesterUid: w.profileId, createdByUid: w.uid, entity,
    status: 'Chờ phê duyệt', createdAt: today.split('-').reverse().map(Number).join('/'), updatedAt: now,
    sourceType: CAPABILITY_COLLECTION, sourceId: id, moduleCode: CAPABILITY_MODULE,
  };
  return {
    ok: true, doc,
    writes: [
      { path: `${CAPABILITY_COLLECTION}/${id}`, data: doc as unknown as Raw, merge: false },
      { path: `erp_approvals/${approvalId}`, data: slip, merge: false },
    ],
  };
}

function officialVersion(d: CapabilityDraft, by: string, at: string): CapabilityVersion {
  return {
    title: d.title, category: d.category, certNumber: d.certNumber, issuer: d.issuer, issuedOn: d.issuedOn, expiresOn: d.expiresOn,
    noExpiry: d.noExpiry, scope: d.scope, file: d.file, rev: d.rev, kind: d.kind, changeNote: d.changeNote,
    submittedBy: d.submittedBy, submittedAt: d.submittedAt, approvedBy: by, approvedAt: at,
  };
}

async function planDecide(w: CapabilityWho, input: Raw, read: Reader, now: string): Promise<CapabilityPlan> {
  if (!w.board) return fail('permission-denied', 'Chỉ Ban Tổng Giám đốc được duyệt hồ sơ năng lực.');
  const id = text(input.id);
  if (!DOC_ID.test(id)) return fail('invalid-argument', 'Mã hồ sơ không hợp lệ.');
  const approve = input.decision === 'APPROVE';
  if (!approve && input.decision !== 'REJECT') return fail('invalid-argument', 'Chọn duyệt hoặc trả lại.');
  const cur = (await read(`${CAPABILITY_COLLECTION}/${id}`)) as unknown as CapabilityDoc | null;
  if (!cur) return fail('not-found', 'Không tìm thấy hồ sơ này.');
  // Bắt buộc so bản đang xem: Văn phòng có thể vừa sửa bản chờ duyệt.
  if (text(input.ifMatch) !== cur.updatedAt) return fail('aborted', 'Hồ sơ vừa được cập nhật. Tải lại, xem lại nội dung rồi duyệt.');
  const draft = cur.draft;
  if (!draft || draft.state !== 'PENDING') return fail('failed-precondition', 'Hồ sơ này không có bản nào chờ duyệt.');
  if (isAuthor(w, draft) && !w.supreme) return fail('permission-denied', 'Không tự duyệt hồ sơ do mình gửi.');
  const reason = text(input.reason).trim();
  if (!approve && reason.length < REASON_MIN) return fail('invalid-argument', 'Ghi lý do trả lại (ít nhất 5 ký tự).');
  if (reason.length > REASON_MAX) return fail('invalid-argument', 'Lý do tối đa 1000 ký tự.');

  const event: CapabilityEvent = { at: now, byUid: w.uid, by: w.name, action: approve ? 'APPROVE' : 'REJECT', rev: draft.rev, note: reason };
  const doc: CapabilityDoc = approve
    ? {
        ...cur, current: officialVersion(draft, w.name, now), draft: null,
        past: cur.current ? [...cur.past, { ...cur.current, replacedAt: now }].slice(-PAST_MAX) : cur.past,
        history: pushHistory(cur, event), updatedAt: now,
      }
    : {
        ...cur, draft: { ...draft, state: 'REJECTED', rejectReason: reason, rejectedBy: w.name, rejectedAt: now },
        history: pushHistory(cur, event), updatedAt: now,
      };
  const writes: PlannedWrite[] = [
    { path: `${CAPABILITY_COLLECTION}/${id}`, data: doc as unknown as Raw, merge: false },
    {
      path: `erp_approvals/${draft.approvalId}`, merge: true,
      data: {
        status: approve ? 'Đã phê duyệt' : 'Từ chối', approvedBy: w.name, approvedByUid: w.uid, approvedAt: now, decidedByUid: w.uid, updatedAt: now,
        // Lý do chỉ nằm trong hồ sơ, không ghi ra phiếu dùng chung.
        ...(approve ? {} : { rejectReason: 'Xem lý do trong phân hệ 18.' }),
      },
    },
  ];
  if (approve && draft.file?.openOnApprove) {
    const path = `${LIBRARY_COLLECTION}/${draft.file.fileId}`;
    const lib = await read(path);
    // Chỉ mở tệp do biểu mẫu này tải lên cho P. Văn phòng; tệp Mật hoặc đã chuyển phòng khác thì giữ nguyên.
    // Mức xem áp cho mọi phiên bản của tệp, nên có phiên bản khác ngoài bản vừa duyệt thì không tự mở.
    const versions = toLibraryRecord(lib || undefined).versions;
    const onlyReviewed = versions.length === 1 && versions[0].path === draft.file.path;
    if (lib && onlyReviewed && lib.viewLevel === 'PHONG_BAN' && lib.ownerDept === CAPABILITY_OFFICE_DEPT && lib.entity === cur.entity) {
      writes.push({ path, data: { viewLevel: 'NOI_BO', deptCodes: [], updatedBy: w.name, updatedAt: now }, merge: true });
    }
  }
  return { ok: true, doc, writes };
}

export async function planCapabilityWrite(caller: Caller, raw: unknown, read: Reader, now: string, newId: () => string): Promise<CapabilityPlan> {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Raw;
  const w = await capabilityWho(caller, read, Date.parse(now));
  if (!w.active) return fail('permission-denied', 'Tài khoản không có quyền dùng phân hệ này.');
  if (input.action === 'submit') return planSubmit(w, input, read, now, newId);
  if (input.action === 'decide') return planDecide(w, input, read, now);
  return fail('invalid-argument', 'Thao tác không hợp lệ.');
}

// ---- Đọc ----

export interface CapabilityReadResult {
  docs: CapabilityDoc[];
  /** Thẻ có sẵn đã có bản duyệt thay thế (kể cả ở pháp nhân người xem không thấy). */
  replacedSeeds: string[];
  /** Thẻ có sẵn mà pháp nhân khác đang cập nhật: người này không cập nhật được. */
  lockedSeeds: string[];
  /** uid và mã hồ sơ của người xem, để nhận ra bản do chính mình gửi. */
  myIds: string[];
  canSubmit: boolean;
  /** Pháp nhân được thêm hồ sơ. */
  entities: CapabilityEntity[];
  canDecide: boolean;
  supreme: boolean;
}

/** Người ngoài Văn phòng / Ban TGĐ chỉ nhận bản đang dùng: không bản nháp, không bản cũ, không nhật ký. */
export function viewFor(w: CapabilityWho, d: CapabilityDoc): CapabilityDoc | null {
  if (canSeeDraft(w, d)) return d;
  if (!w.active || !d.current || !seesEntity(w, d.entity)) return null;
  return { ...d, draft: null, past: [], history: [], createdBy: '', submissionCount: 0, current: { ...d.current, changeNote: '', submittedBy: '' } };
}

export function readCapabilityView(w: CapabilityWho, all: CapabilityDoc[]): CapabilityReadResult {
  const entities = CAPABILITY_ENTITIES.filter((e) => canSubmitCapability(w, e));
  return {
    docs: all.map((d) => viewFor(w, d)).filter((d): d is CapabilityDoc => !!d),
    replacedSeeds: all.filter((d) => d.seedKey && d.current).map((d) => d.seedKey),
    lockedSeeds: entities.length ? all.filter((d) => d.seedKey && !d.current && !canSubmitCapability(w, d.entity)).map((d) => d.seedKey) : [],
    myIds: [w.uid, w.profileId],
    canSubmit: entities.length > 0,
    entities,
    canDecide: w.board,
    supreme: w.supreme,
  };
}
