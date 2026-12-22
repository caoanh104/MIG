/**
 * Hành chính: họp, phòng họp, xe, công tác, đón khách.
 * Logic thuần — không gọi Firebase. Collection: erp_office_admin (phân biệt bằng kind).
 */
import type { ERPTask } from '../types/erp';
import { buildApprovalRequest } from './approvals';

export const OFFICE_COLLECTION = 'erp_office_admin';
export const OFFICE_MODULE = '27_HANH_CHINH';

export const OFFICE_KINDS = [
  'MEETING',
  'ROOM',
  'VEHICLE',
  'HOLD',
  'VEHICLE_REQ',
  'TRIP',
  'TRIP_CLAIM',
  'GUEST',
  'NOTICE',
  'VSLOT',
  'THRESHOLD',
] as const;

export type OfficeKind = (typeof OFFICE_KINDS)[number];
export type OfficeEntity = 'MIG' | 'MVN' | 'MSG';

/** Trạng thái chủ hồ sơ không được tự gán. Duyệt thật nằm ở Mục 19. */
export const PRIVILEGED_STATUSES = ['APPROVED', 'REJECTED', 'CHUYEN_KE_TOAN'] as const;

export const BLOCKING_STATUSES = ['BOOKED', 'PENDING', 'APPROVED', 'SCHEDULED', 'ACTIVE', 'MINUTED'] as const;

export const STATUS_LABEL: Record<string, string> = {
  SCHEDULED: 'Đã đặt',
  BOOKED: 'Đã giữ chỗ',
  CANCELLED: 'Đã hủy',
  MINUTED: 'Đã có biên bản',
  ACTIVE: 'Đang dùng',
  PENDING: 'Chờ phê duyệt',
  APPROVED: 'Đã phê duyệt',
  REJECTED: 'Từ chối',
  CHUYEN_KE_TOAN: 'Chuyển Kế toán',
  OPEN: 'Đã ghi nhận',
  NEW: 'Mới',
  DRAFT: 'Nháp',
  DEPT_OK: 'Phòng đã duyệt',
  HELD: 'Đang giữ xe',
};

export const CLAIM_LIMIT_DEFAULT = 5_000_000;
export const MAX_CLAIM_LINES = 8;
export const MAX_VEHICLE_SLOTS = 6;

export const CLAIM_PRESETS = ['Vé máy bay / tàu xe', 'Khách sạn', 'Phụ cấp lưu trú', 'Ăn uống', 'Đi lại nội thành', 'Khác'] as const;

export interface MoneyLine {
  id: string;
  label: string;
  amountVnd: number;
}

export interface Conclusion {
  id: string;
  text: string;
  assigneeUid: string;
  assigneeName: string;
  deadline: string;
  taskId: string;
}

export interface OfficeDoc {
  id: string;
  kind: OfficeKind;
  entity: OfficeEntity;
  ownerUid: string;
  ownerName: string;
  departmentCode: string;
  departmentName: string;
  title: string;
  status: string;
  participantUids: string[];
  note: string;
  body: string;
  lines: MoneyLine[];
  conclusions: Conclusion[];
  attachments: string[];
  totalVnd: number;
  createdAt: string;
  updatedAt: string;
  startsAt: string;
  endsAt: string;
  roomId: string;
  onlineLink: string;
  chairUid: string;
  chairName: string;
  agenda: string;
  scope: string;
  minutes: string;
  vehicleId: string;
  driverUid: string;
  driverName: string;
  destination: string;
  purpose: string;
  transport: string;
  approvalId: string;
  tripId: string;
  guestOrg: string;
  hostName: string;
  sourceId: string;
  plate: string;
  detail: string;
  confidential: boolean;
  slotIds: string[];
  bookingId: string;
  slotKey: string;
  limitVnd: number;
}

export interface OfficeActor {
  uid: string;
  name: string;
  departmentCode: string;
  departmentName: string;
  entity: OfficeEntity | 'ALL';
  role?: string;
  status?: string;
  accountKind?: string;
}

const EMPTY: OfficeDoc = {
  id: '',
  kind: 'MEETING',
  entity: 'MIG',
  ownerUid: '',
  ownerName: '',
  departmentCode: '',
  departmentName: '',
  title: '',
  status: 'SCHEDULED',
  participantUids: [],
  note: '',
  body: '',
  lines: [],
  conclusions: [],
  attachments: [],
  totalVnd: 0,
  createdAt: '',
  updatedAt: '',
  startsAt: '',
  endsAt: '',
  roomId: '',
  onlineLink: '',
  chairUid: '',
  chairName: '',
  agenda: '',
  scope: '',
  minutes: '',
  vehicleId: '',
  driverUid: '',
  driverName: '',
  destination: '',
  purpose: '',
  transport: '',
  approvalId: '',
  tripId: '',
  guestOrg: '',
  hostName: '',
  sourceId: '',
  plate: '',
  detail: '',
  confidential: false,
  slotIds: [],
  bookingId: '',
  slotKey: '',
  limitVnd: 0,
};

export function officeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `oa-${prefix}-${Date.now().toString(36)}-${rand}`.slice(0, 120);
}

export function newOffice(kind: OfficeKind, actor: OfficeActor, nowIso: string, extra: Partial<OfficeDoc> = {}): OfficeDoc {
  const entity: OfficeEntity = actor.entity === 'MVN' || actor.entity === 'MSG' ? actor.entity : 'MIG';
  return {
    ...EMPTY,
    ...extra,
    id: extra.id || officeId(kind.toLowerCase()),
    kind,
    entity: extra.entity || entity,
    ownerUid: actor.uid,
    ownerName: actor.name,
    departmentCode: actor.departmentCode,
    departmentName: actor.departmentName,
    participantUids: extra.participantUids ? [...new Set(extra.participantUids.filter(Boolean))] : [],
    lines: extra.lines ? extra.lines.map((line) => ({ ...line })) : [],
    conclusions: extra.conclusions ? extra.conclusions.map((row) => ({ ...row })) : [],
    attachments: extra.attachments ? [...extra.attachments] : [],
    createdAt: extra.createdAt || nowIso,
    updatedAt: nowIso,
    totalVnd: Math.max(0, Math.round(extra.totalVnd ?? 0)),
  };
}

export function canManageOffice(user: Pick<OfficeActor, 'role' | 'departmentCode' | 'status' | 'accountKind'> | null | undefined): boolean {
  if (!user || user.status === 'LOCKED' || user.status === 'DELETED' || user.accountKind === 'CUSTOMER') return false;
  return user.role === 'SUPREME_ADMIN'
    || user.departmentCode === 'PHONG_HANH_CHINH_NHAN_SU'
    || user.departmentCode === 'BAN_TONG_GIAM_DOC';
}

/** Ai được bấm duyệt trên phiếu của phân hệ này. Khớp người mà rules erp_approvals thực sự cho quyết định phiếu thường, thu hẹp về HCNS / Ban TGĐ. */
export function canDecideOfficeApproval(user: Pick<OfficeActor, 'uid' | 'role' | 'departmentCode' | 'status' | 'accountKind'> | null | undefined, requesterUid?: string): boolean {
  if (!canManageOffice(user) || !user) return false;
  if (requesterUid && requesterUid === user.uid) return false;
  if (user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC') return true;
  return user.role === 'DEPT_HEAD' && user.departmentCode === 'PHONG_HANH_CHINH_NHAN_SU';
}

export function statusLabel(status: string): string {
  return STATUS_LABEL[status] || status;
}

export function formatVnd(amount: number): string {
  const n = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${n.toLocaleString('vi-VN')} đ`;
}

export function todayIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(isoDate: string, days: number): string {
  const parsed = parseDay(isoDate);
  if (!parsed) return isoDate;
  parsed.setDate(parsed.getDate() + days);
  return todayIso(parsed);
}

export function startOfWeek(isoDate: string): string {
  const parsed = parseDay(isoDate);
  if (!parsed) return isoDate;
  const day = parsed.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(todayIso(parsed), diff);
}

export function weekDays(isoDate: string): string[] {
  const start = startOfWeek(isoDate);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function monthDays(isoDate: string): string[] {
  const parsed = parseDay(isoDate.slice(0, 7) + '-01') || parseDay(isoDate);
  if (!parsed) return [];
  const year = parsed.getFullYear();
  const month = parsed.getMonth();
  const count = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: count }, (_, i) => {
    const day = new Date(year, month, i + 1);
    return todayIso(day);
  });
}

export function dateKey(value: string): string {
  return (value || '').slice(0, 10);
}

export function inSpan(value: string, startDay: string, endDay: string): boolean {
  const day = dateKey(value);
  return Boolean(day) && day >= startDay && day <= endDay;
}

function parseDay(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
  if (date.getFullYear() !== Number(match[1]) || date.getMonth() !== Number(match[2]) - 1) return null;
  return date;
}

export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  const as = Date.parse(aStart);
  const ae = Date.parse(aEnd);
  const bs = Date.parse(bStart);
  const be = Date.parse(bEnd);
  if (![as, ae, bs, be].every(Number.isFinite) || !(ae > as) || !(be > bs)) return false;
  return as < be && bs < ae;
}

export function blockingHold(doc: Pick<OfficeDoc, 'kind' | 'status'>): boolean {
  return doc.kind === 'HOLD' && (BLOCKING_STATUSES as readonly string[]).includes(doc.status);
}

export interface Slot {
  id: string;
  resourceId: string;
  startsAt: string;
  endsAt: string;
  status: string;
  kind: string;
}

/** Giữ chỗ đang chặn cùng phòng hoặc cùng xe, bỏ qua chính bản ghi và trạng thái đã hủy. */
export function slotConflict(slots: readonly Slot[], candidate: Slot, resource: 'room' | 'vehicle'): Slot | null {
  if (!candidate.resourceId) return null;
  return slots.find((slot) => {
    if (slot.id === candidate.id || slot.resourceId !== candidate.resourceId) return false;
    if (resource === 'room' && slot.kind !== 'HOLD') return false;
    if (!(BLOCKING_STATUSES as readonly string[]).includes(slot.status)) return false;
    return rangesOverlap(slot.startsAt, slot.endsAt, candidate.startsAt, candidate.endsAt);
  }) || null;
}

export function holdFrom(source: OfficeDoc, resource: 'room' | 'vehicle', nowIso: string): OfficeDoc {
  const resourceId = resource === 'room' ? source.roomId : source.vehicleId;
  return newOffice('HOLD', {
    uid: source.ownerUid,
    name: source.ownerName,
    departmentCode: source.departmentCode,
    departmentName: source.departmentName,
    entity: source.entity,
  }, nowIso, {
    id: `hold-${source.id}`,
    title: resource === 'room' ? 'Đặt phòng' : 'Đặt xe',
    status: source.kind === 'VEHICLE_REQ' ? 'PENDING' : 'BOOKED',
    startsAt: source.startsAt,
    endsAt: source.endsAt,
    roomId: resource === 'room' ? resourceId : '',
    vehicleId: resource === 'vehicle' ? resourceId : '',
    sourceId: source.id,
    entity: source.entity,
    note: '',
    confidential: false,
  });
}

/** Khóa xe theo giờ. Id cố định nên hai phiếu cùng xe cùng giờ không tạo được cùng một ô. */
export function hourKeys(start: string, end: string): string[] {
  const sm = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(start);
  const em = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(end);
  if (!sm || !em) return [];
  const s = new Date(Number(sm[1]), Number(sm[2]) - 1, Number(sm[3]), Number(sm[4]), Number(sm[5]));
  const e = new Date(Number(em[1]), Number(em[2]) - 1, Number(em[3]), Number(em[4]), Number(em[5]));
  if (!(e.getTime() > s.getTime())) return [];
  const cursor = new Date(s);
  cursor.setMinutes(0, 0, 0);
  const keys: string[] = [];
  while (cursor.getTime() < e.getTime() && keys.length < MAX_VEHICLE_SLOTS) {
    const y = cursor.getFullYear();
    const mo = String(cursor.getMonth() + 1).padStart(2, '0');
    const d = String(cursor.getDate()).padStart(2, '0');
    const h = String(cursor.getHours()).padStart(2, '0');
    keys.push(`${y}${mo}${d}T${h}00`);
    cursor.setHours(cursor.getHours() + 1);
  }
  return keys;
}

export function vehicleSlotId(vehicleId: string, key: string): string {
  return `vs-${vehicleId}-${key}`;
}

export function vehicleSlots(booking: OfficeDoc, nowIso: string): OfficeDoc[] {
  return hourKeys(booking.startsAt, booking.endsAt).map((key) => newOffice('VSLOT', {
    uid: booking.ownerUid,
    name: booking.ownerName,
    departmentCode: booking.departmentCode,
    departmentName: booking.departmentName,
    entity: booking.entity,
  }, nowIso, {
    id: vehicleSlotId(booking.vehicleId, key),
    title: 'Giữ xe',
    status: 'HELD',
    vehicleId: booking.vehicleId,
    slotKey: key,
    bookingId: booking.id,
    startsAt: `${key.slice(0, 4)}-${key.slice(4, 6)}-${key.slice(6, 8)}T${key.slice(9, 11)}:00`,
    endsAt: booking.endsAt,
    entity: booking.entity,
    confidential: false,
    note: '',
  }));
}

export function claimDocId(tripId: string): string {
  return `claim-${tripId}`;
}

export function thresholdDocId(entity: OfficeEntity): string {
  return `oa-limit-${entity}`;
}

export function hoursBefore(isoLocal: string, hours: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(isoLocal);
  if (!match) return isoLocal;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]));
  date.setHours(date.getHours() - hours);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function shiftMonth(isoDate: string, delta: number): string {
  const parsed = parseDay(isoDate);
  if (!parsed) return isoDate;
  const day = parsed.getDate();
  parsed.setDate(1);
  parsed.setMonth(parsed.getMonth() + delta);
  const last = new Date(parsed.getFullYear(), parsed.getMonth() + 1, 0).getDate();
  parsed.setDate(Math.min(day, last));
  return todayIso(parsed);
}

export function claimTotal(lines: readonly { amountVnd: number }[]): number {
  return lines.reduce((sum, line) => sum + (Number.isFinite(line.amountVnd) ? Math.max(0, Math.round(line.amountVnd)) : 0), 0);
}

export function meetingIssues(doc: Pick<OfficeDoc, 'title' | 'startsAt' | 'endsAt' | 'roomId' | 'onlineLink' | 'chairName'>): string[] {
  const issues: string[] = [];
  if (!doc.title.trim()) issues.push('Nhập tiêu đề cuộc họp.');
  if (!doc.chairName.trim()) issues.push('Nhập người chủ trì.');
  if (!doc.startsAt || !doc.endsAt || !(Date.parse(doc.endsAt) > Date.parse(doc.startsAt))) {
    issues.push('Giờ kết thúc phải sau giờ bắt đầu.');
  }
  if (!doc.roomId && !doc.onlineLink.trim()) issues.push('Chọn phòng họp hoặc nhập liên kết họp trực tuyến.');
  return issues;
}

export function tripIssues(doc: Pick<OfficeDoc, 'title' | 'destination' | 'startsAt' | 'endsAt' | 'purpose' | 'transport' | 'participantUids' | 'totalVnd'>): string[] {
  const issues: string[] = [];
  if (!doc.participantUids.length && !doc.title.trim()) issues.push('Nhập người đi công tác.');
  if (!doc.destination.trim()) issues.push('Nhập nơi đến.');
  if (!doc.purpose.trim()) issues.push('Nhập mục đích.');
  if (!doc.transport.trim()) issues.push('Nhập phương tiện.');
  if (!doc.startsAt || !doc.endsAt || !(Date.parse(doc.endsAt) > Date.parse(doc.startsAt))) {
    issues.push('Thời gian công tác chưa hợp lệ.');
  }
  if (!Number.isFinite(doc.totalVnd) || doc.totalVnd < 0) issues.push('Dự toán chi phí không hợp lệ.');
  return issues;
}

export function claimIssues(doc: Pick<OfficeDoc, 'lines' | 'tripId'>): string[] {
  const issues: string[] = [];
  if (!doc.tripId) issues.push('Chọn chuyến công tác đã được duyệt.');
  const lines = doc.lines.filter((line) => line.label.trim());
  if (!lines.length) issues.push('Thêm ít nhất một dòng chi phí.');
  if (lines.some((line) => !Number.isFinite(line.amountVnd) || line.amountVnd < 0)) issues.push('Số tiền từng dòng phải từ 0 trở lên.');
  return issues;
}

export function vehicleRequestIssues(doc: Pick<OfficeDoc, 'vehicleId' | 'startsAt' | 'endsAt' | 'purpose'>): string[] {
  const issues: string[] = [];
  if (!doc.vehicleId) issues.push('Chọn xe.');
  if (!doc.purpose.trim()) issues.push('Nhập mục đích sử dụng xe.');
  if (!doc.startsAt || !doc.endsAt || !(Date.parse(doc.endsAt) > Date.parse(doc.startsAt))) {
    issues.push('Khung giờ đăng ký xe chưa hợp lệ.');
  }
  return issues;
}

export function guestIssues(doc: Pick<OfficeDoc, 'title' | 'startsAt' | 'hostName'>): string[] {
  const issues: string[] = [];
  if (!doc.title.trim()) issues.push('Nhập tên khách.');
  if (!doc.hostName.trim()) issues.push('Nhập người đón.');
  if (!doc.startsAt) issues.push('Nhập thời gian đón.');
  return issues;
}

export type CalendarMode = 'mine' | 'bgd' | 'dept';

export function calendarMeetings(
  docs: readonly OfficeDoc[],
  uid: string,
  mode: CalendarMode,
  departmentCode: string,
): OfficeDoc[] {
  return docs.filter((doc) => {
    if (doc.kind !== 'MEETING' || doc.status === 'CANCELLED') return false;
    if (mode === 'mine') return doc.ownerUid === uid || doc.participantUids.includes(uid) || doc.chairUid === uid;
    if (mode === 'bgd') return doc.scope === 'BGD' || doc.departmentCode === 'BAN_TONG_GIAM_DOC';
    return Boolean(departmentCode) && doc.departmentCode === departmentCode;
  });
}

export function followUp(
  conclusions: readonly Conclusion[],
  tasks: readonly { id: string; status: string }[],
): { total: number; done: number; label: string } {
  const rows = conclusions.filter((row) => row.text.trim());
  const done = rows.filter((row) => tasks.some((task) => task.id === row.taskId && task.status === 'DONE')).length;
  if (!rows.length) return { total: 0, done: 0, label: 'Chưa có việc phát sinh' };
  return { total: rows.length, done, label: `${done}/${rows.length} việc đã xong` };
}

export function taskFromConclusion(meeting: OfficeDoc, row: Conclusion, index: number, nowIso: string): ERPTask & { entity: OfficeEntity; assigneeUid: string; meetingUids: string[]; chairUid: string; attended: boolean } {
  const due = row.deadline && /^\d{4}-\d{2}-\d{2}$/.test(row.deadline)
    ? new Date(`${row.deadline}T12:00:00`).toLocaleDateString('vi-VN')
    : new Date().toLocaleDateString('vi-VN');
  return {
    id: row.taskId || `tsk-oa-${meeting.id}-${index + 1}`,
    code: `TSK-OA-${meeting.id.slice(-6)}-${index + 1}`,
    title: row.text.trim().slice(0, 300),
    projectCode: meeting.id,
    projectName: `Họp: ${meeting.title}`.slice(0, 300),
    assignee: row.assigneeName || 'Chưa giao',
    assigneeUid: row.assigneeUid || '',
    meetingUids: [...new Set([meeting.ownerUid, meeting.chairUid].filter(Boolean))],
    chairUid: meeting.chairUid || '',
    attended: [meeting.ownerUid, meeting.chairUid, ...meeting.participantUids].includes(row.assigneeUid || '-'),
    department: meeting.departmentName || meeting.departmentCode,
    dueDate: due,
    priority: 'MEDIUM',
    status: 'TODO',
    progress: 0,
    updatedAt: nowIso,
    entity: meeting.entity,
  };
}

export function claimLimitVnd(limitVnd: number | undefined): number {
  return typeof limitVnd === 'number' && Number.isFinite(limitVnd) && limitVnd >= 0 ? limitVnd : CLAIM_LIMIT_DEFAULT;
}

export function claimNeedsBoard(doc: Pick<OfficeDoc, 'totalVnd' | 'limitVnd'>): boolean {
  return doc.totalVnd > claimLimitVnd(doc.limitVnd);
}

type ClaimActor = Pick<OfficeActor, 'uid' | 'role' | 'departmentCode' | 'status' | 'accountKind'> | null | undefined;

function claimActorLive(user: ClaimActor): user is NonNullable<ClaimActor> {
  return Boolean(user) && user?.status !== 'LOCKED' && user?.status !== 'DELETED' && user?.accountKind !== 'CUSTOMER';
}

/** Phòng duyệt (bước 1 khi vượt ngưỡng) hoặc duyệt cuối. Rỗng nếu không được bấm. */
export function canAdvanceClaim(
  user: ClaimActor,
  doc: Pick<OfficeDoc, 'kind' | 'status' | 'ownerUid' | 'departmentCode' | 'totalVnd' | 'limitVnd'>,
): 'DEPT' | 'FINAL' | '' {
  if (!claimActorLive(user) || user.uid === doc.ownerUid || doc.kind !== 'TRIP_CLAIM') return '';
  const dept = user.role === 'DEPT_HEAD' && user.departmentCode === doc.departmentCode && doc.departmentCode !== '';
  const board = user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC';
  const over = claimNeedsBoard(doc);
  if (doc.status === 'PENDING' && over && dept) return 'DEPT';
  if (doc.status === 'PENDING' && !over && dept) return 'FINAL';
  if (doc.status === 'DEPT_OK' && over && board) return 'FINAL';
  return '';
}

export function canRejectClaim(
  user: ClaimActor,
  doc: Pick<OfficeDoc, 'kind' | 'status' | 'ownerUid' | 'departmentCode' | 'totalVnd' | 'limitVnd'>,
): boolean {
  if (!claimActorLive(user) || user.uid === doc.ownerUid || doc.kind !== 'TRIP_CLAIM') return false;
  if (doc.status !== 'PENDING' && doc.status !== 'DEPT_OK') return false;
  const dept = user.role === 'DEPT_HEAD' && user.departmentCode === doc.departmentCode && doc.departmentCode !== '';
  const board = user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC';
  const over = claimNeedsBoard(doc);
  if (!over) return doc.status === 'PENDING' && dept;
  return board;
}

export function approvalFor(doc: OfficeDoc, dept: string, requester: string, resubmit = false) {
  const kindLabel = doc.kind === 'VEHICLE_REQ' ? 'Đăng ký xe' : doc.kind === 'TRIP' ? 'Giấy đi công tác' : 'Thanh toán công tác phí';
  const over = doc.kind === 'TRIP_CLAIM' && claimNeedsBoard(doc);
  const stamp = resubmit ? `-${Date.now().toString(36)}` : '';
  return {
    ...buildApprovalRequest({
      id: `apr-oa-${doc.id}${stamp}`.slice(0, 120),
      title: `${kindLabel}: ${doc.title}`.slice(0, 300),
      dept,
      requester,
      requesterUid: doc.ownerUid,
      entity: doc.entity,
      sourceType: OFFICE_COLLECTION,
      sourceId: doc.id,
      moduleCode: OFFICE_MODULE,
    }),
    kind: doc.kind,
    amountVnd: doc.totalVnd,
    departmentCode: doc.departmentCode,
    brief: doc.kind === 'TRIP_CLAIM' ? (over ? 'BOARD' : 'CLAIM') : '',
  };
}

export function officeStatusFromApproval(approvalStatus: string): 'APPROVED' | 'REJECTED' | '' {
  if (approvalStatus === 'Đã phê duyệt') return 'APPROVED';
  if (approvalStatus === 'Từ chối') return 'REJECTED';
  return '';
}

export function inviteText(doc: Pick<OfficeDoc, 'title' | 'startsAt' | 'endsAt' | 'chairName' | 'onlineLink'>): string {
  const when = doc.startsAt ? doc.startsAt.replace('T', ' ') : 'chưa chốt giờ';
  const link = doc.onlineLink ? ` Liên kết: ${doc.onlineLink}` : '';
  return `Bạn được mời họp "${doc.title}" (${when}${doc.endsAt ? ` – ${doc.endsAt.replace('T', ' ')}` : ''}), chủ trì ${doc.chairName || 'chưa rõ'}.${link} Mở phân hệ 27 để xem lịch.`.slice(0, 1500);
}

/** Nhân sự một pháp nhân chỉ thấy pháp nhân hồ sơ. Hồ sơ ALL theo bộ chọn; ALL trên header thì cả ba. */
export function entitiesFor(actorEntity: string, selected: string): OfficeEntity[] {
  if (actorEntity === 'MIG' || actorEntity === 'MVN' || actorEntity === 'MSG') return [actorEntity];
  if (selected === 'MIG' || selected === 'MVN' || selected === 'MSG') return [selected];
  return ['MIG', 'MVN', 'MSG'];
}

export function parseAttachments(text: string): string[] {
  const rows = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  return [...new Set(rows)].slice(0, 12);
}
