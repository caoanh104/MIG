import { collection, doc, getDoc, onSnapshot, query, where, type DocumentSnapshot } from 'firebase/firestore';
import { auth, db, saveAuditLog, saveErpDocument } from './firebase';
import { isConflict, writeAttendanceDocs } from './attendanceWriteApi';
import {
  ATTENDANCE_COLLECTION,
  annualLeaveCharges,
  applyDecision,
  applyDeduction,
  approvalFor,
  blankQuota,
  calendarDocId,
  calendarOf,
  closedApproval,
  isHrActor,
  lockDocId,
  managerFilesForOther,
  quotaDocId,
  roundHalf,
  withdrawRequest,
  type AttActor,
  type AttendanceDoc,
  type CalendarDoc,
  type EntityCode,
  type LeaveDoc,
  type LockDoc,
  type OtDoc,
  type PersonLink,
  type QuotaDoc,
  type RequestDoc,
  type TimesheetDoc,
  type WorkCalendar
} from '../utils/attendance';
import type { ERPApprovalRequest } from '../types/erp';

type Unsub = () => void;

/** updatedAt của bản vừa đọc làm điều kiện "chưa ai sửa"; '' khi chưa có tài liệu. */
function matchOf(snap: DocumentSnapshot): string | undefined {
  if (!snap.exists()) return '';
  const at = snap.get('updatedAt');
  return typeof at === 'string' && at ? at : undefined;
}

type RawWrite = { doc: Record<string, unknown> & { id: string }; ifMatch?: string };

/** Thay runTransaction: đọc, tính, gửi cả lô kèm điều kiện; có người sửa chen ngang thì làm lại (tối đa 3 lần). */
async function commitAtomically(build: () => Promise<RawWrite[] | null>): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    const writes = await build();
    if (!writes || !writes.length) return;
    try {
      await writeAttendanceDocs(writes.map((w) => ({ doc: w.doc, merge: false, stamp: false, ifMatch: w.ifMatch })));
      return;
    } catch (error) {
      if (!isConflict(error) || attempt >= 2) throw error;
    }
  }
}

export function attendanceError(error: unknown): string {
  const code = typeof error === 'object' && error && 'code' in error ? String((error as { code?: string }).code) : '';
  if (code.includes('permission-denied')) return 'Không có quyền thực hiện thao tác này.';
  if (error instanceof Error && error.message) return error.message;
  return 'Không lưu được. Thử lại sau.';
}

function asDoc(data: Record<string, unknown>): AttendanceDoc {
  return data as unknown as AttendanceDoc;
}

export function subscribeMine(entity: EntityCode, ownerUid: string, onData: (rows: AttendanceDoc[]) => void, onError: (message: string) => void): Unsub {
  if (!ownerUid) {
    onData([]);
    return () => undefined;
  }
  const q = query(collection(db, ATTENDANCE_COLLECTION), where('ownerUid', '==', ownerUid));
  return onSnapshot(q, (snap) => onData(snap.docs.map((row) => asDoc(row.data())).filter((row) => row.entity === entity)), (error) => {
    console.warn('Chấm công: không đọc được dữ liệu của bạn', error);
    onError('Không tải được dữ liệu chấm công của bạn.');
  });
}

export function subscribeEntity(entity: EntityCode, onData: (rows: AttendanceDoc[]) => void, onError: (message: string) => void): Unsub {
  const q = query(collection(db, ATTENDANCE_COLLECTION), where('entity', '==', entity));
  return onSnapshot(q, (snap) => onData(snap.docs.map((row) => asDoc(row.data()))), (error) => {
    console.warn('Chấm công: không đọc được dữ liệu pháp nhân', error);
    onError('Không tải được dữ liệu chấm công của pháp nhân.');
  });
}

export function subscribeDepartment(
  entity: EntityCode,
  departmentCode: string,
  onData: (rows: AttendanceDoc[]) => void,
  onError: (message: string) => void
): Unsub {
  if (!departmentCode) {
    onData([]);
    return () => undefined;
  }
  const q = query(
    collection(db, ATTENDANCE_COLLECTION),
    where('entity', '==', entity),
    where('departmentCode', '==', departmentCode)
  );
  return onSnapshot(q, (snap) => onData(snap.docs.map((row) => asDoc(row.data()))), (error) => {
    console.warn('Chấm công: không đọc được dữ liệu phòng', error);
    onError('Không tải được dữ liệu chấm công của phòng.');
  });
}

export async function readLock(entity: EntityCode, yearMonth: string): Promise<LockDoc | null> {
  const snap = await getDoc(doc(db, ATTENDANCE_COLLECTION, lockDocId(entity, yearMonth)));
  return snap.exists() ? (snap.data() as LockDoc) : null;
}

async function audit(actor: AttActor, entity: EntityCode, action: string, targetCode: string, summary: string) {
  const user = auth.currentUser;
  if (!user) return;
  await saveAuditLog({
    id: `aud-att-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toLocaleString('vi-VN'),
    actorEmail: user.email || '',
    actorName: actor.name,
    actorRole: actor.role,
    departmentName: actor.departmentName || actor.departmentCode,
    entity,
    moduleCode: '24_CHAM_CONG',
    subsystem: '24_CHAM_CONG',
    actionType: action,
    action,
    targetCode,
    summary
  });
}

export async function saveTimesheet(sheet: TimesheetDoc, actor: AttActor): Promise<void> {
  await writeAttendanceDocs([{ doc: sheet as unknown as Record<string, unknown> & { id: string }, merge: true }]);
  await audit(actor, sheet.entity, 'DATA_IMPORT_OR_CONVERT', sheet.id, `Cập nhật bảng công ${sheet.employeeName} tháng ${sheet.yearMonth}.`);
}

export async function saveTimesheets(sheets: TimesheetDoc[], actor: AttActor): Promise<{ saved: number; batches: number }> {
  const chunk = 400;
  if (sheets.length) await writeAttendanceDocs(sheets.map((item) => ({ doc: item as unknown as Record<string, unknown> & { id: string }, merge: true })));
  if (sheets[0]) {
    await audit(actor, sheets[0].entity, 'DATA_IMPORT_OR_CONVERT', sheets[0].yearMonth, `Nhập ${sheets.length} bảng công, ${Math.ceil(sheets.length / chunk)} đợt.`);
  }
  return { saved: sheets.length, batches: sheets.length ? Math.ceil(sheets.length / chunk) : 0 };
}

export async function saveQuota(quota: QuotaDoc, actor: AttActor): Promise<void> {
  await writeAttendanceDocs([{ doc: quota as unknown as Record<string, unknown> & { id: string }, merge: true }]);
  await audit(
    actor,
    quota.entity,
    'DATA_IMPORT_OR_CONVERT',
    quota.id,
    `Đặt quỹ phép ${quota.year} của ${quota.employeeName}: định mức ${quota.quota}, tồn ${quota.carryOver}, đã dùng ${quota.used}.`
  );
}

export async function saveLock(lock: LockDoc, actor: AttActor): Promise<void> {
  await writeAttendanceDocs([{ doc: lock as unknown as Record<string, unknown> & { id: string }, merge: true }]);
  await audit(
    actor,
    lock.entity,
    'APPROVAL_DECISION',
    lock.id,
    lock.locked ? `Chốt công ${lock.entity} tháng ${lock.yearMonth}.` : `Mở chốt công ${lock.entity} tháng ${lock.yearMonth}.`
  );
}

async function writeApproval(item: ERPApprovalRequest): Promise<void> {
  await saveErpDocument('erp_approvals', item);
}

export async function submitRequest(request: RequestDoc, actor: AttActor): Promise<void> {
  const filedByManager = managerFilesForOther(actor, request) && request.status === 'CHO_HCNS';
  const stored: RequestDoc = filedByManager
    ? { ...request, managerUid: actor.uid, managerName: actor.name, managerAt: request.updatedAt }
    : request;
  await writeAttendanceDocs([{ doc: stored as unknown as Record<string, unknown> & { id: string }, merge: true }]);
  const step = stored.status === 'CHO_HCNS' ? 'HCNS' : 'QUAN_LY';
  await writeApproval(approvalFor(stored, step, actor));
  await audit(actor, stored.entity, 'DATA_IMPORT_OR_CONVERT', stored.id, `Gửi ${stored.kind === 'LEAVE' ? 'đơn nghỉ' : 'đăng ký làm thêm'} của ${stored.employeeName}.`);
}

export async function withdrawStored(request: RequestDoc, actor: AttActor): Promise<void> {
  const fresh = (await loadRequest(request.id)) || request;
  const withdrawn = fresh.status === 'TU_CHOI' && !fresh.managerUid && !fresh.hrUid;
  if (!withdrawn) {
    const next = withdrawRequest(fresh, actor, new Date().toISOString());
    if (!next.ok) throw new Error(next.error);
    await writeAttendanceDocs([{ doc: next.doc as unknown as Record<string, unknown> & { id: string }, merge: true }]);
  }
  const ticket = approvalFor(fresh, 'QUAN_LY', actor);
  await writeApproval(closedApproval(ticket, 'Từ chối', actor, 'Đã rút đơn', new Date().toISOString()));
  await audit(actor, fresh.entity, 'APPROVAL_DECISION', fresh.id, `Rút đơn ${fresh.employeeName}.`);
}

async function loadRequest(id: string): Promise<RequestDoc | null> {
  const snap = await getDoc(doc(db, ATTENDANCE_COLLECTION, id));
  if (!snap.exists()) return null;
  const data = snap.data() as AttendanceDoc;
  if (data.kind !== 'LEAVE' && data.kind !== 'OT') return null;
  return data;
}

export async function readQuota(entity: EntityCode, personKey: string, year: number): Promise<QuotaDoc | null> {
  const snap = await getDoc(doc(db, ATTENDANCE_COLLECTION, quotaDocId(entity, personKey, year)));
  return snap.exists() ? (snap.data() as QuotaDoc) : null;
}

export async function saveQuotaLimits(quota: QuotaDoc, actor: AttActor): Promise<void> {
  const current = await readQuota(quota.entity, quota.personKey, quota.year);
  await saveQuota({ ...quota, used: current?.used ?? 0, adjustNote: current?.adjustNote || '' }, actor);
}

export async function adjustQuotaUsed(quota: QuotaDoc, used: number, note: string, actor: AttActor): Promise<void> {
  const comment = note.trim();
  if (!comment) throw new Error('Cần ghi chú khi điều chỉnh số ngày đã dùng.');
  if (!Number.isFinite(used) || used < 0) throw new Error('Số ngày đã dùng không hợp lệ.');
  const current = await readQuota(quota.entity, quota.personKey, quota.year);
  await saveQuota({ ...(current || quota), ...quota, used: roundHalf(used), adjustNote: comment.slice(0, 500), updatedBy: actor.name, updatedAt: new Date().toISOString() }, actor);
}

export async function readCalendar(entity: EntityCode): Promise<WorkCalendar> {
  try {
    const snap = await getDoc(doc(db, ATTENDANCE_COLLECTION, calendarDocId(entity)));
    return snap.exists() ? calendarOf(snap.data() as CalendarDoc) : calendarOf(null);
  } catch {
    return calendarOf(null);
  }
}

export async function saveCalendar(calendar: CalendarDoc, actor: AttActor): Promise<void> {
  await writeAttendanceDocs([{ doc: { ...calendar, holidays: calendar.holidays.slice(0, 40) } as unknown as Record<string, unknown> & { id: string }, merge: true }]);
  await audit(actor, calendar.entity, 'DATA_IMPORT_OR_CONVERT', calendar.id, `Cập nhật lịch nghỉ ${calendar.entity}.`);
}

function personLinkOf(doc: RequestDoc): PersonLink {
  return {
    personKey: doc.personKey,
    ownerUid: doc.ownerUid,
    profileId: doc.profileId,
    employeeId: doc.employeeId,
    employeeCode: doc.employeeCode,
    employeeName: doc.employeeName,
    departmentCode: doc.departmentCode,
    departmentName: doc.departmentName,
    entity: doc.entity
  };
}

export async function commitDecision(args: {
  request: RequestDoc;
  action: 'APPROVE' | 'REJECT';
  note: string;
  actor: AttActor;
  approval?: ERPApprovalRequest | null;
}): Promise<string> {
  const fresh = (await loadRequest(args.request.id)) || args.request;
  const decided = applyDecision(fresh, args.action, args.actor, args.note, new Date().toISOString());
  if (!decided.ok) {
    const at = new Date().toISOString();
    if (args.action === 'APPROVE' && fresh.status === 'CHO_HCNS') {
      await writeApproval(closedApproval(approvalFor(fresh, 'QUAN_LY', args.actor), 'Đã phê duyệt', args.actor, args.note.trim() || 'Đã phê duyệt', at));
      await writeApproval(approvalFor(fresh, 'HCNS', args.actor));
      return '';
    }
    if (args.action === 'APPROVE' && fresh.status === 'DUYET') {
      const mirror = args.approval?.attStep === 'HCNS' ? args.approval : approvalFor(fresh, 'HCNS', args.actor);
      await writeApproval(closedApproval(mirror, 'Đã phê duyệt', args.actor, args.note.trim() || 'Đã phê duyệt', at));
      return '';
    }
    if (args.action === 'REJECT' && fresh.status === 'TU_CHOI') {
      const step = fresh.hrUid ? 'HCNS' : 'QUAN_LY';
      const mirror = args.approval?.attStep === step ? args.approval : approvalFor(fresh, step, args.actor);
      await writeApproval(closedApproval(mirror, 'Từ chối', args.actor, args.note.trim() || 'Từ chối', at));
      return '';
    }
    throw new Error(decided.error);
  }
  const nextDoc = decided.result.doc;
  const workCalendar = nextDoc.kind === 'LEAVE' ? await readCalendar(nextDoc.entity) : undefined;
  const charges = nextDoc.kind === 'LEAVE' && nextDoc.status === 'DUYET' ? annualLeaveCharges(nextDoc, workCalendar) : [];
  const link = personLinkOf(nextDoc);
  await commitAtomically(async () => {
    const ref = doc(db, ATTENDANCE_COLLECTION, nextDoc.id);
    const snap = await getDoc(ref);
    const current = snap.exists() ? (snap.data() as RequestDoc) : null;
    if (current?.status === 'DUYET' && nextDoc.status === 'DUYET') return null;
    const writes: RawWrite[] = [];
    for (const charge of charges) {
      const quotaRef = doc(db, ATTENDANCE_COLLECTION, quotaDocId(nextDoc.entity, nextDoc.personKey, charge.year));
      const quotaSnap = await getDoc(quotaRef);
      const balance = quotaSnap.exists() ? (quotaSnap.data() as QuotaDoc) : blankQuota(link, charge.year, nextDoc.updatedAt);
      const deducted = applyDeduction(balance, charge.days);
      if (!deducted.ok) throw new Error(`${charge.year}: ${deducted.error}`);
      const quota: QuotaDoc = { ...balance, ...deducted.next, id: quotaRef.id, kind: 'QUOTA', year: charge.year, updatedBy: args.actor.name, updatedAt: nextDoc.updatedAt };
      writes.push({ doc: quota as unknown as RawWrite['doc'], ifMatch: matchOf(quotaSnap) });
    }
    writes.push({ doc: nextDoc as unknown as RawWrite['doc'], ifMatch: matchOf(snap) });
    return writes;
  });
  const quotaNote = charges.length ? `Đã trừ phép năm: ${charges.map((item) => `${item.year}: ${item.days}`).join(', ')}.` : '';
  const at = nextDoc.updatedAt;
  const decision = args.action === 'APPROVE' ? 'Đã phê duyệt' : 'Từ chối';
  const mirror = args.approval && args.approval.attStep === decided.result.closeStep
    ? args.approval
    : approvalFor(nextDoc, decided.result.closeStep, args.actor);
  await writeApproval(closedApproval(mirror, decision, args.actor, args.note.trim() || decision, at));
  if (decided.result.openStep) await writeApproval(approvalFor(nextDoc, decided.result.openStep, args.actor));
  await audit(args.actor, fresh.entity, 'APPROVAL_DECISION', fresh.id, `${decision} ${fresh.kind === 'LEAVE' ? 'đơn nghỉ' : 'làm thêm'} của ${fresh.employeeName}. ${quotaNote}`);
  return quotaNote;
}

export async function cancelApprovedLeave(request: LeaveDoc, actor: AttActor, note: string): Promise<void> {
  const comment = note.trim();
  if (!comment) throw new Error('Cần lý do hủy đơn đã duyệt.');
  if (!isHrActor(actor) || actor.uid === request.ownerUid || actor.profileId === request.profileId) {
    throw new Error('Hành chính – Nhân sự hoặc Ban Giám đốc mới được hủy đơn của người khác.');
  }
  const at = new Date().toISOString();
  const workCalendar = await readCalendar(request.entity);
  await commitAtomically(async () => {
    const ref = doc(db, ATTENDANCE_COLLECTION, request.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('Không tìm thấy đơn.');
    const current = snap.data() as LeaveDoc;
    if (current.status === 'HUY') return null;
    if (current.status !== 'DUYET' || current.kind !== 'LEAVE') throw new Error('Chỉ hủy đơn nghỉ đã duyệt.');
    const charges = annualLeaveCharges(current, workCalendar);
    const writes: RawWrite[] = [];
    for (const charge of charges) {
      const quotaRef = doc(db, ATTENDANCE_COLLECTION, quotaDocId(current.entity, current.personKey, charge.year));
      const quotaSnap = await getDoc(quotaRef);
      if (!quotaSnap.exists()) continue;
      const balance = quotaSnap.data() as QuotaDoc;
      const quota: QuotaDoc = {
        ...balance,
        used: Math.max(0, roundHalf(balance.used - charge.days)),
        adjustNote: `Hoàn phép do hủy đơn ${current.id}: ${comment}`.slice(0, 500),
        updatedBy: actor.name,
        updatedAt: at
      };
      writes.push({ doc: quota as unknown as RawWrite['doc'], ifMatch: matchOf(quotaSnap) });
    }
    const cancelled = { ...current, status: 'HUY', hrUid: actor.uid, hrName: actor.name, hrAt: at, hrNote: comment.slice(0, 2000), updatedAt: at };
    writes.push({ doc: cancelled as unknown as RawWrite['doc'], ifMatch: matchOf(snap) });
    return writes;
  });
  await audit(actor, request.entity, 'APPROVAL_DECISION', request.id, `Hủy đơn nghỉ đã duyệt của ${request.employeeName}.`);
}

/** Dùng từ hộp phê duyệt Mục 19. Đơn trên erp_attendance là nguồn quyết định. */
export async function commitFromApproval(args: {
  sourceId: string;
  decision: 'Đã phê duyệt' | 'Từ chối';
  note: string;
  actor: AttActor;
  approval: ERPApprovalRequest;
}): Promise<void> {
  const request = await loadRequest(args.sourceId);
  if (!request) throw new Error('Không tìm thấy đơn chấm công hoặc nghỉ phép tương ứng.');
  const step = args.approval.attStep;
  const aligned = (step === 'QUAN_LY' && request.status === 'CHO_QUAN_LY') || (step === 'HCNS' && request.status === 'CHO_HCNS');
  if (!aligned) {
    if (step === 'HCNS' && request.status === 'CHO_QUAN_LY') {
      throw new Error('Đơn vẫn chờ quản lý trực tiếp.');
    }
    const decision = request.status === 'TU_CHOI' ? 'Từ chối' : 'Đã phê duyệt';
    const note = request.status === 'TU_CHOI' ? 'Đơn đã rút hoặc đã từ chối.' : 'Bước này đã được xử lý.';
    await writeApproval(closedApproval(args.approval, decision, args.actor, note, new Date().toISOString()));
    return;
  }
  await commitDecision({
    request,
    action: args.decision === 'Đã phê duyệt' ? 'APPROVE' : 'REJECT',
    note: args.note,
    actor: args.actor,
    approval: args.approval
  });
}
