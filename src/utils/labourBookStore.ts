import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { auth, db, sanitizeDocId, sanitizeErpPayload, subscribeErpCollection } from '../lib/firebase';
import type { ERPEmployee } from '../types/erp';
import {
  EmployeeHr,
  EmployeePrivate,
  FieldChange,
  blankHr,
  blankPrivate,
  coerceHr,
  coercePrivate,
  hrDocument,
  labourDraftIsStale,
  payDocument,
  withPay
} from './labourBook';

const PRIVATE_COLLECTION = 'erp_employee_private';
const HR_COLLECTION = 'erp_employee_hr';
const PAY_COLLECTION = 'erp_employee_pay';
const CHANGE_COLLECTION = 'erp_employee_change_logs';

function uidOrThrow(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Anh/chị cần đăng nhập lại trước khi lưu.');
  return uid;
}

function permissionMessage(error: unknown, fallback: string): string {
  const code = (error as { code?: string }).code || '';
  const message = error instanceof Error ? error.message : String(error);
  if (code.includes('permission-denied') || message.toLowerCase().includes('permission')) {
    return 'Tài khoản không có quyền với phần hồ sơ này.';
  }
  return fallback;
}

export async function readPrivate(employee: ERPEmployee): Promise<EmployeePrivate | null> {
  try {
    const snap = await getDoc(doc(db, PRIVATE_COLLECTION, sanitizeDocId(employee.id)));
    if (!snap.exists()) return null;
    return coercePrivate(employee, snap.data(), '');
  } catch (error) {
    throw new Error(permissionMessage(error, 'Không tải được giấy tờ cá nhân.'));
  }
}

async function loadPay(employee: ERPEmployee): Promise<Record<string, unknown> | null> {
  const snap = await getDoc(doc(db, PAY_COLLECTION, sanitizeDocId(employee.id)));
  if (!snap.exists()) return null;
  return snap.data() as Record<string, unknown>;
}

export async function readPay(employee: ERPEmployee): Promise<Record<string, unknown> | null> {
  try {
    return await loadPay(employee);
  } catch (error) {
    const code = (error as { code?: string }).code || '';
    const message = error instanceof Error ? error.message : String(error);
    if (code.includes('permission-denied') || message.toLowerCase().includes('permission')) return null;
    throw new Error(permissionMessage(error, 'Không tải được mức lương.'));
  }
}

export async function readPayStrict(employee: ERPEmployee): Promise<Record<string, unknown> | null> {
  try {
    return await loadPay(employee);
  } catch (error) {
    throw new Error(permissionMessage(error, 'Không tải được mức lương để xuất sổ.'));
  }
}

export async function readHr(employee: ERPEmployee): Promise<EmployeeHr | null> {
  try {
    const snap = await getDoc(doc(db, HR_COLLECTION, sanitizeDocId(employee.id)));
    if (!snap.exists()) return null;
    return coerceHr(employee, snap.data(), '');
  } catch (error) {
    throw new Error(permissionMessage(error, 'Không tải được hợp đồng và lương.'));
  }
}

export class LabourBookStaleError extends Error {
  constructor() {
    super('Hồ sơ vừa được người lao động cập nhật. Hãy mở lại sổ.');
    this.name = 'LabourBookStaleError';
  }
}

export async function saveLabourBookBatch(employee: ERPEmployee, priv: EmployeePrivate, hr: EmployeeHr): Promise<void> {
  const actor = uidOrThrow();
  const now = new Date().toISOString();
  const id = sanitizeDocId(employee.id);
  const [freshEmployee, freshPrivate, freshPay] = await Promise.all([
    getDoc(doc(db, 'erp_employees', id)),
    getDoc(doc(db, PRIVATE_COLLECTION, id)),
    getDoc(doc(db, PAY_COLLECTION, id))
  ]);
  const employeeStamp = freshEmployee.exists() ? String((freshEmployee.data() as ERPEmployee).updatedAt || '') : '';
  const privateStamp = freshPrivate.exists() ? String((freshPrivate.data() as EmployeePrivate).updatedAt || '') : '';
  const payStamp = freshPay.exists() ? String((freshPay.data() as { updatedAt?: string }).updatedAt || '') : '';
  if (labourDraftIsStale(
    { employeeAt: employee.updatedAt, privateAt: priv.updatedAt, payAt: (hr as EmployeeHr & { payUpdatedAt?: string }).payUpdatedAt },
    { employeeAt: employeeStamp, privateExists: freshPrivate.exists(), privateAt: privateStamp, payExists: freshPay.exists(), payAt: payStamp }
  )) {
    throw new LabourBookStaleError();
  }
  const batch = writeBatch(db);
  batch.set(doc(db, 'erp_employees', id), sanitizeErpPayload({ ...employee, id, baseSalary: 0, updatedAt: now }), { merge: true });
  batch.set(
    doc(db, PRIVATE_COLLECTION, id),
    { ...sanitizeErpPayload({ ...priv, id, employeeId: id, updatedAt: now, updatedByUid: actor }), selfLogId: deleteField() },
    { merge: true }
  );
  batch.set(
    doc(db, HR_COLLECTION, id),
    sanitizeErpPayload({ ...hrDocument({ ...hr, id, employeeId: id, updatedAt: now, updatedByUid: actor }) })
  );
  batch.set(
    doc(db, PAY_COLLECTION, id),
    sanitizeErpPayload(payDocument({ ...hr, id, employeeId: id }, actor, now))
  );
  await batch.commit();
}

export async function publishLabourPay(employeeId: string): Promise<string> {
  const actor = uidOrThrow();
  const now = new Date().toISOString();
  const id = sanitizeDocId(employeeId);
  const snap = await getDoc(doc(db, PAY_COLLECTION, id));
  if (!snap.exists()) throw new Error('Hãy lưu mức lương trước khi công bố.');
  if (snap.data()?.issued === true) return String(snap.data()?.updatedAt || now);
  await updateDoc(doc(db, PAY_COLLECTION, id), {
    issued: true,
    issuedAt: now,
    issuedBy: actor,
    updatedAt: now,
    updatedByUid: actor
  });
  return now;
}

export async function linkLabourAccount(
  employeeId: string,
  profileId: string,
  personal: EmployeePrivate | null,
  book: EmployeeHr | null
): Promise<void> {
  const actor = uidOrThrow();
  const now = new Date().toISOString();
  const id = sanitizeDocId(employeeId);
  const batch = writeBatch(db);
  batch.update(doc(db, 'erp_employees', id), { profileId, updatedAt: now });
  if (personal) {
    batch.set(
      doc(db, PRIVATE_COLLECTION, id),
      { ...sanitizeErpPayload({ ...personal, id, profileId, updatedAt: now, updatedByUid: actor }), selfLogId: deleteField() },
      { merge: true }
    );
  }
  if (book) {
    batch.set(
      doc(db, HR_COLLECTION, id),
      sanitizeErpPayload({ ...hrDocument({ ...book, id, profileId, updatedAt: now, updatedByUid: actor }) })
    );
  }
  const paySnap = await getDoc(doc(db, PAY_COLLECTION, id));
  if (paySnap.exists()) {
    batch.update(doc(db, PAY_COLLECTION, id), { profileId, updatedAt: now, updatedByUid: actor });
  }
  await batch.commit();
}

/** Người lao động chỉ ghi các trường được phép. Nhật ký lưu giá trị cũ và mới. */
export async function saveSelfLabourProfile(input: {
  employeeId: string;
  actorName: string;
  employeePatch: Partial<Pick<ERPEmployee, 'gender' | 'nationality' | 'phone' | 'qualification' | 'skillLevel'>>;
  priv: EmployeePrivate;
  changes: FieldChange[];
}): Promise<void> {
  if (input.changes.length === 0) return;
  const actor = uidOrThrow();
  const now = new Date().toISOString();
  const employeeId = sanitizeDocId(input.employeeId);
  const logId = sanitizeDocId(`ecl-${employeeId}-${Date.now()}`);
  const batch = writeBatch(db);
  const publicPatch = sanitizeErpPayload({ ...input.employeePatch });
  if (Object.keys(publicPatch).length > 0) {
    batch.update(doc(db, 'erp_employees', employeeId), {
      ...publicPatch,
      baseSalary: 0,
      updatedAt: now,
      selfLogId: logId
    });
  }
  const privateId = sanitizeDocId(input.priv.id);
  batch.set(
    doc(db, PRIVATE_COLLECTION, privateId),
    sanitizeErpPayload({
      ...input.priv,
      id: privateId,
      updatedAt: now,
      updatedByUid: actor,
      selfLogId: logId
    }),
    { merge: true }
  );
  batch.set(doc(db, CHANGE_COLLECTION, logId), {
    id: logId,
    employeeId,
    profileId: input.priv.profileId || actor,
    entity: input.priv.entity,
    actorUid: actor,
    actorName: input.actorName.slice(0, 200),
    changes: input.changes.map((change) => ({
      field: change.field,
      label: change.label,
      oldValue: change.oldValue,
      newValue: change.newValue
    })),
    createdAt: serverTimestamp()
  });
  await batch.commit();
}

async function ownLabourProfileId(): Promise<string> {
  const user = auth.currentUser;
  if (!user) return '';
  const uidDoc = await getDoc(doc(db, 'erp_users', user.uid));
  if (uidDoc.exists()) return user.uid;
  const email = (user.email || '').trim().toLowerCase();
  if (!email) return '';
  const index = await getDoc(doc(db, 'erp_user_by_email', email));
  const linked = index.exists() ? index.data()?.profileId : '';
  return typeof linked === 'string' ? linked : '';
}

export async function loadOwnEmployee(): Promise<ERPEmployee | null> {
  const profileId = await ownLabourProfileId();
  if (!profileId) return null;
  const snap = await getDocs(
    query(collection(db, 'erp_employees'), where('profileId', '==', profileId), limit(2))
  );
  const rows = snap.docs.map((item) => item.data() as ERPEmployee);
  return rows[0] || null;
}

export function ownEmployeeCountWarning(count: number): string {
  if (count <= 1) return '';
  return 'Có nhiều hơn một hồ sơ gắn với tài khoản này. Phòng Nhân sự cần gỡ bớt. Đang hiện hồ sơ đầu tiên.';
}

export async function countOwnEmployees(): Promise<number> {
  const profileId = await ownLabourProfileId();
  if (!profileId) return 0;
  const snap = await getDocs(query(collection(db, 'erp_employees'), where('profileId', '==', profileId), limit(2)));
  return snap.size;
}

export function watchLabourSides(
  entity: 'MIG' | 'MVN' | 'MSG' | null,
  onData: (privates: EmployeePrivate[], hrs: EmployeeHr[]) => void,
  onError: (message: string) => void,
  payEntity: 'MIG' | 'MVN' | 'MSG' | null = entity
): () => void {
  const equals = entity ? [{ field: 'entity', value: entity }] : [];
  const payEquals = payEntity ? [{ field: 'entity', value: payEntity }] : [];
  let privates: EmployeePrivate[] = [];
  let hrs: EmployeeHr[] = [];
  let pays: Record<string, unknown>[] = [];
  let payReady = false;
  const emit = () => onData(privates, payReady
    ? hrs.map((row) => withPay(row, pays.find((pay) => String((pay as { id?: string }).id || '') === row.id) || null))
    : hrs);
  const fail = (error: { error?: string }) => {
    const message = error.error || '';
    onError(
      message.toLowerCase().includes('permission')
        ? 'Không tải được sổ lao động. Tài khoản không có quyền xem phần này.'
        : 'Không tải được sổ lao động.'
    );
  };
  const unsubPrivate = subscribeErpCollection<EmployeePrivate>(
    PRIVATE_COLLECTION,
    (items) => {
      privates = items;
      emit();
    },
    500,
    fail,
    equals
  );
  const unsubHr = subscribeErpCollection<EmployeeHr>(
    HR_COLLECTION,
    (items) => {
      hrs = items;
      emit();
    },
    500,
    fail,
    equals
  );
  const unsubPay = subscribeErpCollection<Record<string, unknown>>(
    PAY_COLLECTION,
    (items) => {
      pays = items;
      payReady = true;
      emit();
    },
    500,
    fail,
    payEquals
  );
  return () => {
    unsubPrivate();
    unsubHr();
    unsubPay();
  };
}

export function sideById<T extends { id: string }>(rows: T[]): Record<string, T> {
  return Object.fromEntries(rows.map((row) => [row.id, row]));
}

export function preparePrivate(employee: ERPEmployee, current: EmployeePrivate | null, actorUid: string): EmployeePrivate {
  return current ? { ...current, profileId: employee.profileId || current.profileId, entity: employee.entity } : blankPrivate(employee, actorUid);
}

export function prepareHr(employee: ERPEmployee, current: EmployeeHr | null, actorUid: string): EmployeeHr {
  return current ? { ...current, profileId: employee.profileId || current.profileId, entity: employee.entity } : blankHr(employee, actorUid);
}
