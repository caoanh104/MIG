import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { auth, db, saveAuditLog, saveErpDocument } from './firebase';
import {
  ATTENDANCE_COLLECTION,
  annualLeaveCharges,
  applyDecision,
  applyDeduction,
  approvalFor,
  blankQuota,
  closedApproval,
  lockDocId,
  managerFilesForOther,
  quotaDocId,
  withdrawRequest,
  type AttActor,
  type AttendanceDoc,
  type EntityCode,
  type LeaveDoc,
  type LockDoc,
  type OtDoc,
  type QuotaDoc,
  type RequestDoc,
  type TimesheetDoc
} from '../utils/attendance';
import type { ERPApprovalRequest } from '../types/erp';

type Unsub = () => void;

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
  const q = query(collection(db, ATTENDANCE_COLLECTION), where('entity', '==', entity), where('ownerUid', '==', ownerUid));
  return onSnapshot(q, (snap) => onData(snap.docs.map((row) => asDoc(row.data()))), (error) => {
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
  await saveErpDocument(ATTENDANCE_COLLECTION, sheet);
  await audit(actor, sheet.entity, 'DATA_IMPORT_OR_CONVERT', sheet.id, `Cập nhật bảng công ${sheet.employeeName} tháng ${sheet.yearMonth}.`);
}

export async function saveTimesheets(sheets: TimesheetDoc[], actor: AttActor): Promise<void> {
  for (const sheet of sheets) await saveErpDocument(ATTENDANCE_COLLECTION, sheet);
  if (sheets[0]) {
    await audit(actor, sheets[0].entity, 'DATA_IMPORT_OR_CONVERT', sheets[0].yearMonth, `Nhập ${sheets.length} bảng công tháng ${sheets[0].yearMonth}.`);
  }
}

export async function saveQuota(quota: QuotaDoc, actor: AttActor): Promise<void> {
  await saveErpDocument(ATTENDANCE_COLLECTION, quota);
  await audit(
    actor,
    quota.entity,
    'DATA_IMPORT_OR_CONVERT',
    quota.id,
    `Đặt quỹ phép ${quota.year} của ${quota.employeeName}: định mức ${quota.quota}, tồn ${quota.carryOver}, đã dùng ${quota.used}.`
  );
}

export async function saveLock(lock: LockDoc, actor: AttActor): Promise<void> {
  await saveErpDocument(ATTENDANCE_COLLECTION, lock);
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
  await saveErpDocument(ATTENDANCE_COLLECTION, stored);
  const step = stored.status === 'CHO_HCNS' ? 'HCNS' : 'QUAN_LY';
  await writeApproval(approvalFor(stored, step, actor));
  await audit(actor, stored.entity, 'DATA_IMPORT_OR_CONVERT', stored.id, `Gửi ${stored.kind === 'LEAVE' ? 'đơn nghỉ' : 'đăng ký làm thêm'} của ${stored.employeeName}.`);
}

export async function withdrawStored(request: RequestDoc, actor: AttActor): Promise<void> {
  const next = withdrawRequest(request, actor, new Date().toISOString());
  if (!next.ok) throw new Error(next.error);
  await saveErpDocument(ATTENDANCE_COLLECTION, next.doc);
  try {
    const ticket = approvalFor(request, 'QUAN_LY', actor);
    await writeApproval(closedApproval(ticket, 'Từ chối', actor, 'Đã rút đơn', next.doc.updatedAt));
  } catch (error) {
    console.warn('Phiếu phê duyệt chưa đóng khi rút đơn', error);
  }
  await audit(actor, request.entity, 'APPROVAL_DECISION', request.id, `Rút đơn ${request.employeeName}.`);
}

async function loadRequest(id: string): Promise<RequestDoc | null> {
  const snap = await getDoc(doc(db, ATTENDANCE_COLLECTION, id));
  if (!snap.exists()) return null;
  const data = snap.data() as AttendanceDoc;
  if (data.kind !== 'LEAVE' && data.kind !== 'OT') return null;
  return data;
}

async function loadQuota(entity: EntityCode, personKey: string, year: number): Promise<QuotaDoc | null> {
  const snap = await getDoc(doc(db, ATTENDANCE_COLLECTION, quotaDocId(entity, personKey, year)));
  return snap.exists() ? (snap.data() as QuotaDoc) : null;
}

export async function saveQuotaLimits(quota: QuotaDoc, actor: AttActor): Promise<void> {
  const current = await loadQuota(quota.entity, quota.personKey, quota.year);
  await saveQuota({ ...quota, used: current?.used ?? quota.used }, actor);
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
  if (!decided.ok) throw new Error(decided.error);
  let quotaNote = '';
  const nextDoc = decided.result.doc;
  const charges = nextDoc.kind === 'LEAVE' ? annualLeaveCharges(nextDoc) : [];
  const link = {
    personKey: nextDoc.personKey,
    ownerUid: nextDoc.ownerUid,
    profileId: nextDoc.profileId,
    employeeId: nextDoc.employeeId,
    employeeCode: nextDoc.employeeCode,
    employeeName: nextDoc.employeeName,
    departmentCode: nextDoc.departmentCode,
    departmentName: nextDoc.departmentName,
    entity: nextDoc.entity
  };
  const previous: QuotaDoc[] = [];
  const written: QuotaDoc[] = [];
  for (const charge of charges) {
    const current = await loadQuota(nextDoc.entity, nextDoc.personKey, charge.year);
    const balance = current || blankQuota(link, charge.year, nextDoc.updatedAt);
    const deducted = applyDeduction(balance, charge.days);
    if (!deducted.ok) throw new Error(`${charge.year}: ${deducted.error}`);
    if (current) previous.push(current);
    written.push({ ...balance, ...deducted.next, year: charge.year, updatedBy: args.actor.name, updatedAt: nextDoc.updatedAt });
  }
  for (const quota of written) await saveErpDocument(ATTENDANCE_COLLECTION, quota);
  try {
    await saveErpDocument(ATTENDANCE_COLLECTION, nextDoc);
  } catch (error) {
    for (const quota of previous) await saveErpDocument(ATTENDANCE_COLLECTION, quota);
    for (const quota of written) {
      if (!previous.some((item) => item.id === quota.id)) {
        await saveErpDocument(ATTENDANCE_COLLECTION, { ...quota, used: 0 });
      }
    }
    throw error;
  }
  if (charges.length) quotaNote = ` Đã trừ phép năm: ${charges.map((item) => `${item.year}: ${item.days}`).join(', ')}.`;
  const at = nextDoc.updatedAt;
  const decision = args.action === 'APPROVE' ? 'Đã phê duyệt' : 'Từ chối';
  try {
    const mirror = args.approval && args.approval.attStep === decided.result.closeStep
      ? args.approval
      : approvalFor(nextDoc, decided.result.closeStep, args.actor);
    await writeApproval(closedApproval(mirror, decision, args.actor, args.note.trim() || decision, at));
    if (decided.result.openStep) await writeApproval(approvalFor(nextDoc, decided.result.openStep, args.actor));
  } catch (error) {
    console.warn('Phiếu phê duyệt chưa cập nhật', error);
    quotaNote += ' Phiếu ở mục Phê duyệt có thể cần trưởng phòng hoặc Ban Giám đốc đóng lại.';
  }
  await audit(args.actor, fresh.entity, 'APPROVAL_DECISION', fresh.id, `${decision} ${fresh.kind === 'LEAVE' ? 'đơn nghỉ' : 'làm thêm'} của ${fresh.employeeName}.${quotaNote}`);
  return quotaNote.trim();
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
