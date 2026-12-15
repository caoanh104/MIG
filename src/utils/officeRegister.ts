/**
 * Công văn & Con dấu (mở rộng Văn thư): sổ đến, sổ đi, con dấu, giấy tờ pháp lý.
 * Quyền hiển thị ở đây; quyền thật nằm ở firestore.rules (erp_office_registers).
 * Không có dữ liệu mẫu.
 */

export const OFFICE_COLLECTION = 'erp_office_registers';
export const OFFICE_MODULE = '26_CONG_VAN';
export const OFFICE_SOURCE = 'erp_office_registers';

export type OfficeEntity = 'MIG' | 'MVN' | 'MSG';
export type OfficeKind = 'COUNTER' | 'IN' | 'OUT' | 'SEAL' | 'REQ' | 'LEGAL';
export type OfficeBook = 'IN' | 'OUT';
/** Mã ngắn (W/P/X/L) để rules gọn. Nhãn tiếng Việt nằm ở IN_STATUS_LABEL. */
export type IncomingStatus = 'W' | 'P' | 'X' | 'L';
/** N nháp, C chờ duyệt, A đã duyệt, R từ chối, H đã phát hành. */
export type OutgoingStatus = 'N' | 'C' | 'A' | 'R' | 'H';
/** G đang giữ, M đang cho mượn, S ngưng. */
export type SealStatus = 'G' | 'M' | 'S';
/** C chờ, A được đóng, R từ chối, K đã đóng, M đang mượn, T đã trả. */
export type SealReqStatus = 'C' | 'A' | 'R' | 'K' | 'M' | 'T';
/** V còn hiệu lực, L đã lưu. */
export type LegalStatus = 'V' | 'L';
export type DocType = 'CV' | 'QD' | 'TB' | 'KHAC';
export type Urgency = 'THUONG' | 'KHAN' | 'HOA_TOC';
export type Secrecy = 'THUONG' | 'MAT';
export type SealType = 'CONG_TY' | 'CHUC_DANH' | 'TREO' | 'KHAC';
export type SealMode = 'DONG' | 'MUON';
export type PaperType = 'GIAY_PHEP' | 'DKKD' | 'PCCC' | 'THUE' | 'KHAC';
export type ReminderBand = 'OK' | 'D60' | 'D30' | 'EXPIRED';

export const DOC_TYPE_LABEL: Record<DocType, string> = {
  CV: 'Công văn',
  QD: 'Quyết định',
  TB: 'Thông báo',
  KHAC: 'Khác',
};

export const URGENCY_LABEL: Record<Urgency, string> = {
  THUONG: 'Thường',
  KHAN: 'Khẩn',
  HOA_TOC: 'Hỏa tốc',
};

export const SECRECY_LABEL: Record<Secrecy, string> = {
  THUONG: 'Thường',
  MAT: 'Mật',
};

export const IN_STATUS_LABEL: Record<IncomingStatus, string> = {
  W: 'Chờ xử lý',
  P: 'Đang xử lý',
  X: 'Đã xử lý',
  L: 'Lưu',
};

export const OUT_STATUS_LABEL: Record<OutgoingStatus, string> = {
  N: 'Nháp',
  C: 'Chờ duyệt',
  A: 'Đã duyệt',
  R: 'Từ chối',
  H: 'Đã phát hành',
};

export const SEAL_TYPE_LABEL: Record<SealType, string> = {
  CONG_TY: 'Dấu công ty',
  CHUC_DANH: 'Dấu chức danh',
  TREO: 'Dấu treo',
  KHAC: 'Khác',
};

export const SEAL_STATUS_LABEL: Record<SealStatus, string> = {
  G: 'Đang giữ',
  M: 'Đang cho mượn',
  S: 'Ngưng dùng',
};

export const SEAL_MODE_LABEL: Record<SealMode, string> = {
  DONG: 'Đóng dấu',
  MUON: 'Mượn dấu',
};

export const SEAL_REQ_STATUS_LABEL: Record<SealReqStatus, string> = {
  C: 'Chờ duyệt',
  A: 'Đã duyệt',
  R: 'Từ chối',
  K: 'Đã đóng',
  M: 'Đang mượn',
  T: 'Đã trả',
};

export const PAPER_TYPE_LABEL: Record<PaperType, string> = {
  GIAY_PHEP: 'Giấy phép',
  DKKD: 'Đăng ký kinh doanh',
  PCCC: 'Phòng cháy chữa cháy',
  THUE: 'Hợp đồng thuê',
  KHAC: 'Khác',
};

export const LEGAL_STATUS_LABEL: Record<LegalStatus, string> = {
  V: 'Còn hiệu lực',
  L: 'Đã lưu',
};

const OPEN_INCOMING: IncomingStatus[] = ['W', 'P'];

export interface OfficeUser {
  role?: string;
  departmentCode?: string;
  entity?: string;
  status?: string;
  accountKind?: string;
}

export interface OfficeBase {
  id: string;
  kind: OfficeKind;
  entity: OfficeEntity;
  status: string;
  summary: string;
  note: string;
  year: string;
  uids: string[];
  createdByUid: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
  libraryFileId: string;
  libraryTitle: string;
}

export interface OfficeCounter extends OfficeBase {
  kind: 'COUNTER';
  book: OfficeBook;
  seq: number;
  prefix: string;
  /** Hồ sơ vừa nhận số này. Một lần tăng chỉ gắn một mã. */
  lastId?: string;
  status: 'OPEN';
}

export interface IncomingDoc extends OfficeBase {
  kind: 'IN';
  seq: number;
  regNo: string;
  receivedOn: string;
  docNo: string;
  sender: string;
  docType: DocType;
  urgency: Urgency;
  secrecy: Secrecy;
  assigneeUid: string;
  assigneeName: string;
  dueOn: string;
  status: IncomingStatus;
}

export interface OutgoingDoc extends OfficeBase {
  kind: 'OUT';
  seq: number;
  regNo: string;
  symbol: string;
  signerName: string;
  signerUid: string;
  recipient: string;
  /** Ngày trên văn bản. Năm ký hiệu lấy từ ngày này. */
  docDate: string;
  approvalId: string;
  status: OutgoingStatus;
}

export interface SealRecord extends OfficeBase {
  kind: 'SEAL';
  sealType: SealType;
  keeperUid: string;
  keeperName: string;
  status: SealStatus;
}

export interface SealRequest extends OfficeBase {
  kind: 'REQ';
  mode: SealMode;
  sealId: string;
  sealName: string;
  pages: number;
  copies: number;
  reason: string;
  approvalId: string;
  keeperUid: string;
  keeperName: string;
  borrowedAt: string;
  returnedAt: string;
  stampedAt: string;
  status: SealReqStatus;
}

export interface LegalPaper extends OfficeBase {
  kind: 'LEGAL';
  paperType: PaperType;
  docNo: string;
  issuer: string;
  expiresOn: string;
  status: LegalStatus;
}

export type OfficeDoc = OfficeCounter | IncomingDoc | OutgoingDoc | SealRecord | SealRequest | LegalPaper;

export interface OfficeQuery {
  equals: Array<{ field: string; value: string }>;
  arrayContains?: { field: string; value: string };
}

function active(user: OfficeUser | null | undefined): user is OfficeUser {
  return !!user && user.status === 'ACTIVE' && (!user.accountKind || user.accountKind === 'STAFF');
}

export function isOfficeManager(user: OfficeUser | null | undefined): boolean {
  if (!active(user)) return false;
  return (
    user.role === 'SUPREME_ADMIN' ||
    user.departmentCode === 'BAN_TONG_GIAM_DOC' ||
    user.departmentCode === 'PHONG_HANH_CHINH_NHAN_SU'
  );
}

/** Ban TGĐ, quản trị và hồ sơ entity ALL xem được mọi pháp nhân. */
export function isBroadOfficeReader(user: OfficeUser | null | undefined): boolean {
  if (!active(user)) return false;
  return user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC' || user.entity === 'ALL';
}

export function officeEntityOf(user: OfficeUser | null | undefined): OfficeEntity {
  if (user?.entity === 'MVN' || user?.entity === 'MSG' || user?.entity === 'MIG') return user.entity;
  return 'MIG';
}

export function officeQueries(user: OfficeUser | null | undefined, uid: string, viewEntity?: OfficeEntity): OfficeQuery[] {
  if (!active(user) || !uid) return [];
  if (isOfficeManager(user)) {
    const ent = viewEntity || officeEntityOf(user);
    return [{ equals: [{ field: 'entity', value: ent }] }];
  }
  const ent = officeEntityOf(user);
  const own: OfficeQuery = user.entity === 'ALL'
    ? { equals: [], arrayContains: { field: 'uids', value: uid } }
    : { equals: [{ field: 'entity', value: ent }], arrayContains: { field: 'uids', value: uid } };
  const seals: OfficeQuery = user.entity === 'ALL'
    ? { equals: [{ field: 'kind', value: 'SEAL' }] }
    : { equals: [{ field: 'entity', value: ent }, { field: 'kind', value: 'SEAL' }] };
  return [own, seals];
}

export function defaultPrefix(entity: OfficeEntity): string {
  return `CV-${entity}`;
}

export function counterDocId(entity: OfficeEntity, year: string, book: OfficeBook): string {
  return `${entity}-${year}-${book}`;
}

export function formatSeq(seq: number): string {
  const n = Math.floor(Math.abs(seq));
  return String(n).padStart(2, '0');
}

/** Số đến: 01/2026. Số đi: 01/2026/CV-MIG. */
export function formatRegNo(seq: number, year: string, prefix?: string): string {
  const base = `${formatSeq(seq)}/${year}`;
  const mark = (prefix || '').trim();
  return mark ? `${base}/${mark}` : base;
}

export function todayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d && y >= 2000 && y <= 2099;
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return todayIso(dt);
}

export function officeId(kind: Exclude<OfficeKind, 'COUNTER'>, random: () => number = Math.random): string {
  const prefix = kind === 'IN' ? 'cvin' : kind === 'OUT' ? 'cvout' : kind === 'SEAL' ? 'seal' : kind === 'REQ' ? 'sreq' : 'legal';
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 12; i += 1) s += chars[Math.floor(random() * chars.length)];
  return `${prefix}-${s}`;
}

export function approvalIdFor(docId: string, random: () => number = Math.random): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 8; i += 1) s += chars[Math.floor(random() * chars.length)];
  return `apr-cv-${docId.slice(0, 24)}-${s}`.slice(0, 80);
}

export function participants(...uids: Array<string | undefined>): string[] {
  const out: string[] = [];
  for (const uid of uids) {
    const clean = (uid || '').trim();
    if (clean && !out.includes(clean)) out.push(clean);
  }
  return out.slice(0, 12);
}

export function clip(value: string, max: number): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

interface Actor {
  uid: string;
  name: string;
}

function base(kind: OfficeKind, entity: OfficeEntity, year: string, actor: Actor, now: string, id: string): OfficeBase {
  return {
    id,
    kind,
    entity,
    status: '',
    summary: '',
    note: '',
    year,
    uids: participants(actor.uid),
    createdByUid: actor.uid,
    createdByName: clip(actor.name, 120) || 'Nhân sự',
    createdAt: now,
    updatedAt: now,
    updatedBy: clip(actor.name, 120) || 'Nhân sự',
    libraryFileId: '',
    libraryTitle: '',
  };
}

export function blankCounter(entity: OfficeEntity, year: string, book: OfficeBook, actor: Actor, now: string, prefix?: string): OfficeCounter {
  return {
    ...base('COUNTER', entity, year, actor, now, counterDocId(entity, year, book)),
    kind: 'COUNTER',
    book,
    seq: 1,
    prefix: (prefix || defaultPrefix(entity)).toUpperCase(),
    status: 'OPEN',
    summary: '',
    uids: [],
  };
}

export interface IncomingInput {
  id: string;
  entity: OfficeEntity;
  year: string;
  seq: number;
  receivedOn: string;
  docNo: string;
  sender: string;
  summary: string;
  docType: DocType;
  urgency: Urgency;
  secrecy: Secrecy;
  assigneeUid: string;
  assigneeName: string;
  dueOn: string;
  libraryFileId: string;
  libraryTitle: string;
  note: string;
}

export function buildIncoming(input: IncomingInput, actor: Actor, now: string): IncomingDoc {
  const doc: IncomingDoc = {
    ...base('IN', input.entity, input.year, actor, now, input.id),
    kind: 'IN',
    seq: input.seq,
    regNo: formatRegNo(input.seq, input.year),
    receivedOn: input.receivedOn,
    docNo: clip(input.docNo, 80),
    sender: clip(input.sender, 200),
    summary: clip(input.summary, 1000),
    docType: input.docType,
    urgency: input.urgency,
    secrecy: input.secrecy,
    assigneeUid: input.assigneeUid.trim(),
    assigneeName: clip(input.assigneeName, 120),
    dueOn: input.dueOn.trim(),
    libraryFileId: clip(input.libraryFileId, 80),
    libraryTitle: clip(input.libraryTitle, 300),
    note: clip(input.note, 2000),
    status: 'W',
  };
  doc.uids = participants(actor.uid, doc.assigneeUid);
  return doc;
}

export function incomingIssue(input: IncomingInput): string {
  if (!input.id.startsWith('cvin-')) return 'Mã sổ đến không hợp lệ.';
  if (!isIsoDate(input.receivedOn)) return 'Ngày đến chưa đúng (năm-tháng-ngày).';
  if (!isIsoDate(input.year + '-01-01')) return 'Năm sổ không hợp lệ.';
  if (input.receivedOn.slice(0, 4) !== input.year) return 'Ngày đến phải cùng năm với sổ.';
  if (!clip(input.sender, 200)) return 'Cần cơ quan gửi.';
  if (!clip(input.docNo, 80)) return 'Cần số, ký hiệu văn bản đến.';
  if (!clip(input.summary, 1000)) return 'Cần trích yếu.';
  if (input.assigneeUid && !isIsoDate(input.dueOn)) return 'Đã giao người xử lý thì cần hạn xử lý.';
  if (input.dueOn && !isIsoDate(input.dueOn)) return 'Hạn xử lý chưa đúng.';
  if (input.dueOn && input.dueOn < input.receivedOn) return 'Hạn xử lý không được trước ngày đến.';
  if (!DOC_TYPE_LABEL[input.docType] || !URGENCY_LABEL[input.urgency] || !SECRECY_LABEL[input.secrecy]) return 'Loại văn bản, độ khẩn hoặc độ mật không hợp lệ.';
  return '';
}

export interface OutgoingInput {
  id: string;
  entity: OfficeEntity;
  docDate: string;
  signerName: string;
  signerUid: string;
  recipient: string;
  summary: string;
  libraryFileId: string;
  libraryTitle: string;
  note: string;
}

/** Nháp chưa có số. Số và ký hiệu được cấp lúc phát hành. */
export function buildOutgoing(input: OutgoingInput, actor: Actor, now: string): OutgoingDoc {
  const doc: OutgoingDoc = {
    ...base('OUT', input.entity, input.docDate.slice(0, 4), actor, now, input.id),
    kind: 'OUT',
    seq: 0,
    regNo: '',
    symbol: '',
    docDate: input.docDate,
    signerName: clip(input.signerName, 120),
    signerUid: input.signerUid.trim(),
    recipient: clip(input.recipient, 200),
    summary: clip(input.summary, 1000),
    libraryFileId: clip(input.libraryFileId, 80),
    libraryTitle: clip(input.libraryTitle, 300),
    note: clip(input.note, 2000),
    approvalId: '',
    status: 'N',
  };
  doc.uids = participants(actor.uid, doc.signerUid);
  return doc;
}

export function outgoingIssue(input: OutgoingInput): string {
  if (!input.id.startsWith('cvout-')) return 'Mã sổ đi không hợp lệ.';
  if (!isIsoDate(input.docDate)) return 'Ngày văn bản chưa đúng (năm-tháng-ngày).';
  if (!clip(input.recipient, 200)) return 'Cần nơi nhận.';
  if (!clip(input.signerName, 120)) return 'Cần người ký.';
  if (!clip(input.summary, 1000)) return 'Cần trích yếu.';
  return '';
}

/** Gắn số đi vừa cấp vào bản đã duyệt. */
export function applyOutgoingNumber(doc: OutgoingDoc, seq: number, prefix: string, actorName: string, now: string): OutgoingDoc {
  return {
    ...doc,
    seq,
    regNo: formatRegNo(seq, doc.year),
    symbol: formatRegNo(seq, doc.year, prefix),
    status: 'H',
    updatedAt: now,
    updatedBy: clip(actorName, 120) || doc.updatedBy,
  };
}

export function prefixIssue(prefix: string): string {
  if (!/^[A-Z0-9-]{2,16}$/.test(prefix.trim().toUpperCase())) return 'Ký hiệu chỉ gồm chữ in, số và gạch ngang, từ 2 đến 16 ký tự.';
  return '';
}

export interface SealInput {
  id: string;
  entity: OfficeEntity;
  name: string;
  sealType: SealType;
  keeperUid: string;
  keeperName: string;
  note: string;
}

export function buildSeal(input: SealInput, actor: Actor, now: string): SealRecord {
  const doc: SealRecord = {
    ...base('SEAL', input.entity, now.slice(0, 4), actor, now, input.id),
    kind: 'SEAL',
    summary: clip(input.name, 200),
    sealType: input.sealType,
    keeperUid: input.keeperUid.trim(),
    keeperName: clip(input.keeperName, 120),
    note: clip(input.note, 2000),
    status: 'G',
  };
  doc.uids = participants(actor.uid, doc.keeperUid);
  return doc;
}

export function sealIssue(input: SealInput): string {
  if (!input.id.startsWith('seal-')) return 'Mã dấu không hợp lệ.';
  if (!clip(input.name, 200)) return 'Cần tên con dấu.';
  if (!input.keeperUid || !clip(input.keeperName, 120)) return 'Cần người giữ dấu.';
  if (!SEAL_TYPE_LABEL[input.sealType]) return 'Loại dấu không hợp lệ.';
  return '';
}

export interface SealReqInput {
  id: string;
  entity: OfficeEntity;
  mode: SealMode;
  sealId: string;
  sealName: string;
  keeperUid: string;
  keeperName: string;
  summary: string;
  pages: number;
  copies: number;
  reason: string;
  libraryFileId: string;
  libraryTitle: string;
}

export function buildSealRequest(input: SealReqInput, actor: Actor, now: string): SealRequest {
  const doc: SealRequest = {
    ...base('REQ', input.entity, now.slice(0, 4), actor, now, input.id),
    kind: 'REQ',
    mode: input.mode,
    sealId: input.sealId.trim(),
    sealName: clip(input.sealName, 200),
    pages: Math.floor(input.pages),
    copies: Math.floor(input.copies),
    reason: clip(input.reason, 1000),
    summary: clip(input.summary, 1000),
    libraryFileId: clip(input.libraryFileId, 80),
    libraryTitle: clip(input.libraryTitle, 300),
    approvalId: '',
    keeperUid: input.keeperUid.trim(),
    keeperName: clip(input.keeperName, 120),
    borrowedAt: '',
    returnedAt: '',
    stampedAt: '',
    note: '',
    status: 'C',
  };
  doc.uids = participants(actor.uid, doc.keeperUid);
  return doc;
}

export function sealReqIssue(input: SealReqInput): string {
  if (!input.id.startsWith('sreq-')) return 'Mã đề nghị không hợp lệ.';
  if (!input.sealId) return 'Chọn con dấu.';
  if (!clip(input.summary, 1000)) return 'Cần tên văn bản cần đóng hoặc mượn dấu.';
  if (!clip(input.reason, 1000)) return 'Cần lý do.';
  if (!Number.isInteger(input.pages) || input.pages < 1 || input.pages > 5000) return 'Số trang từ 1 đến 5000.';
  if (!Number.isInteger(input.copies) || input.copies < 1 || input.copies > 500) return 'Số bản từ 1 đến 500.';
  if (input.mode !== 'DONG' && input.mode !== 'MUON') return 'Chọn đóng dấu hoặc mượn dấu.';
  return '';
}

export interface LegalInput {
  id: string;
  entity: OfficeEntity;
  paperType: PaperType;
  name: string;
  docNo: string;
  issuer: string;
  expiresOn: string;
  note: string;
  libraryFileId: string;
  libraryTitle: string;
}

export function buildLegal(input: LegalInput, actor: Actor, now: string): LegalPaper {
  return {
    ...base('LEGAL', input.entity, input.expiresOn.slice(0, 4) || now.slice(0, 4), actor, now, input.id),
    kind: 'LEGAL',
    paperType: input.paperType,
    summary: clip(input.name, 300),
    docNo: clip(input.docNo, 80),
    issuer: clip(input.issuer, 200),
    expiresOn: input.expiresOn,
    note: clip(input.note, 2000),
    libraryFileId: clip(input.libraryFileId, 80),
    libraryTitle: clip(input.libraryTitle, 300),
    status: 'V',
  };
}

export function legalIssue(input: LegalInput): string {
  if (!input.id.startsWith('legal-')) return 'Mã giấy tờ không hợp lệ.';
  if (!clip(input.name, 300)) return 'Cần tên giấy tờ.';
  if (!isIsoDate(input.expiresOn)) return 'Cần ngày hết hiệu lực.';
  if (!PAPER_TYPE_LABEL[input.paperType]) return 'Loại giấy tờ không hợp lệ.';
  return '';
}

export type DueFlag = 'NONE' | 'SOON' | 'OVERDUE' | 'DONE';

export function incomingDue(doc: Pick<IncomingDoc, 'status' | 'dueOn'>, today: string): DueFlag {
  if (!OPEN_INCOMING.includes(doc.status)) return 'DONE';
  if (!isIsoDate(doc.dueOn)) return 'NONE';
  if (doc.dueOn < today) return 'OVERDUE';
  if (doc.dueOn <= addDays(today, 7)) return 'SOON';
  return 'NONE';
}

export function overdueIncoming<T extends Pick<IncomingDoc, 'status' | 'dueOn'>>(rows: T[], today: string): T[] {
  return rows
    .filter((row) => incomingDue(row, today) === 'OVERDUE')
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn));
}

export function legalReminder(expiresOn: string, today: string, status: LegalStatus = 'V'): ReminderBand {
  if (status === 'L') return 'OK';
  if (!isIsoDate(expiresOn) || !isIsoDate(today)) return 'OK';
  if (expiresOn < today) return 'EXPIRED';
  if (expiresOn <= addDays(today, 30)) return 'D30';
  if (expiresOn <= addDays(today, 60)) return 'D60';
  return 'OK';
}

export function legalReminders<T extends Pick<LegalPaper, 'expiresOn' | 'status'>>(rows: T[], today: string): T[] {
  return rows
    .filter((row) => {
      const band = legalReminder(row.expiresOn, today, row.status);
      return band === 'D60' || band === 'D30' || band === 'EXPIRED';
    })
    .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
}

export const REMINDER_LABEL: Record<ReminderBand, string> = {
  OK: 'Còn hạn',
  D60: 'Còn ≤ 60 ngày',
  D30: 'Còn ≤ 30 ngày',
  EXPIRED: 'Đã hết hạn',
};

/** Bước tiếp theo người xử lý được tự ghi. Văn thư vẫn chuyển Lưu. */
export function handlerNextStatus(status: IncomingStatus): IncomingStatus | null {
  if (status === 'W') return 'P';
  if (status === 'P') return 'X';
  return null;
}

export function canHandlerAdvance(doc: Pick<IncomingDoc, 'assigneeUid' | 'status'>, uid: string): boolean {
  return !!uid && doc.assigneeUid === uid && handlerNextStatus(doc.status) !== null;
}

/** Sau phiếu duyệt của Mục 19. null = phiếu không thuộc sổ này hoặc trạng thái không chờ nữa. */
export function officePatchAfterDecision(
  doc: { kind: string; mode?: string; status: string; approvalId?: string },
  approved: boolean,
  nowIso: string,
  approvalId?: string
): { status: string; borrowedAt?: string } | null {
  if (doc.status !== 'C') return null;
  if (approvalId && doc.approvalId && doc.approvalId !== approvalId) return null;
  if (doc.kind === 'OUT') return { status: approved ? 'A' : 'R' };
  if (doc.kind === 'REQ') {
    if (!approved) return { status: 'R' };
    if (doc.mode === 'MUON') return { status: 'M', borrowedAt: nowIso };
    return { status: 'A' };
  }
  return null;
}

export function canIssueOutgoing(doc: Pick<OutgoingDoc, 'status'>): boolean {
  return doc.status === 'A';
}

export function keeperConfirm(
  doc: Pick<SealRequest, 'kind' | 'mode' | 'status' | 'keeperUid'>,
  uid: string,
  nowIso: string
): { status: SealReqStatus; stampedAt?: string; returnedAt?: string } | null {
  if (!uid || doc.keeperUid !== uid) return null;
  if (doc.mode === 'DONG' && doc.status === 'A') return { status: 'K', stampedAt: nowIso };
  if (doc.mode === 'MUON' && doc.status === 'M') return { status: 'T', returnedAt: nowIso };
  return null;
}

export type XlsxRow = readonly (string | number | null)[];

export function incomingExportRows(rows: IncomingDoc[]): XlsxRow[] {
  const head: XlsxRow = ['Số đến', 'Ngày đến', 'Số/ký hiệu', 'Cơ quan gửi', 'Trích yếu', 'Loại', 'Độ khẩn', 'Độ mật', 'Người xử lý', 'Hạn xử lý', 'Trạng thái', 'Pháp nhân'];
  return [head, ...rows.map((r) => [
    r.regNo, r.receivedOn, r.docNo, r.sender, r.summary, DOC_TYPE_LABEL[r.docType], URGENCY_LABEL[r.urgency], SECRECY_LABEL[r.secrecy],
    r.assigneeName, r.dueOn, IN_STATUS_LABEL[r.status], r.entity,
  ])];
}

export function outgoingExportRows(rows: OutgoingDoc[]): XlsxRow[] {
  const head: XlsxRow = ['Số đi', 'Ký hiệu', 'Người ký', 'Nơi nhận', 'Trích yếu', 'Trạng thái', 'Pháp nhân', 'Năm'];
  return [head, ...rows.map((r) => [r.regNo, r.symbol, r.signerName, r.recipient, r.summary, OUT_STATUS_LABEL[r.status], r.entity, r.year])];
}

export function sealExportRows(seals: SealRecord[], requests: SealRequest[]): XlsxRow[] {
  const rows: XlsxRow[] = [['Con dấu', 'Loại', 'Người giữ', 'Trạng thái', 'Pháp nhân']];
  seals.forEach((s) => rows.push([s.summary, SEAL_TYPE_LABEL[s.sealType], s.keeperName, SEAL_STATUS_LABEL[s.status], s.entity]));
  rows.push([]);
  rows.push(['Sổ đề nghị đóng / mượn']);
  rows.push(['Hình thức', 'Dấu', 'Văn bản', 'Trang', 'Bản', 'Lý do', 'Người đề nghị', 'Trạng thái', 'Mượn lúc', 'Trả lúc', 'Đóng lúc']);
  requests.forEach((r) => rows.push([
    SEAL_MODE_LABEL[r.mode], r.sealName, r.summary, r.pages, r.copies, r.reason, r.createdByName,
    SEAL_REQ_STATUS_LABEL[r.status],
    r.borrowedAt || (r.status === 'M' ? r.updatedAt : ''),
    r.returnedAt || (r.status === 'T' ? r.updatedAt : ''),
    r.stampedAt || (r.status === 'K' ? r.updatedAt : ''),
  ]));
  return rows;
}

export function legalExportRows(rows: LegalPaper[], today: string): XlsxRow[] {
  const head: XlsxRow = ['Tên giấy tờ', 'Loại', 'Số', 'Nơi cấp', 'Hết hạn', 'Nhắc', 'Trạng thái', 'Pháp nhân'];
  return [head, ...rows.map((r) => [
    r.summary, PAPER_TYPE_LABEL[r.paperType], r.docNo, r.issuer, r.expiresOn, REMINDER_LABEL[legalReminder(r.expiresOn, today, r.status)], LEGAL_STATUS_LABEL[r.status], r.entity,
  ])];
}

export function nextCounterSeq(current: number | undefined): number {
  const n = current && current > 0 ? Math.floor(current) : 0;
  return n + 1;
}
