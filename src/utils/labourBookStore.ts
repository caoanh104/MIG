import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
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
  coercePrivate
} from './labourBook';

const PRIVATE_COLLECTION = 'erp_employee_private';
const HR_COLLECTION = 'erp_employee_hr';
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

export async function readHr(employee: ERPEmployee): Promise<EmployeeHr | null> {
  try {
    const snap = await getDoc(doc(db, HR_COLLECTION, sanitizeDocId(employee.id)));
    if (!snap.exists()) return null;
    return coerceHr(employee, snap.data(), '');
  } catch (error) {
    throw new Error(permissionMessage(error, 'Không tải được hợp đồng và lương.'));
  }
}

export async function setEmployeeProfileId(employeeId: string, profileId: string): Promise<void> {
  await updateDoc(doc(db, 'erp_employees', sanitizeDocId(employeeId)), {
    profileId,
    updatedAt: new Date().toISOString()
  });
}

export async function writeLinkedProfile(
  profileId: string,
  priv: EmployeePrivate | null,
  hr: EmployeeHr | null
): Promise<void> {
  const actor = uidOrThrow();
  const now = new Date().toISOString();
  if (priv) {
    const privateDoc = sanitizeErpPayload({ ...priv, profileId, updatedAt: now, updatedByUid: actor });
    await setDoc(doc(db, PRIVATE_COLLECTION, sanitizeDocId(priv.id)), privateDoc, { merge: true });
  }
  if (hr) {
    const hrDoc = sanitizeErpPayload({ ...hr, profileId, updatedAt: now, updatedByUid: actor });
    await setDoc(doc(db, HR_COLLECTION, sanitizeDocId(hr.id)), hrDoc, { merge: true });
  }
}

export async function savePrivateAndHr(priv: EmployeePrivate, hr: EmployeeHr): Promise<void> {
  const actor = uidOrThrow();
  const now = new Date().toISOString();
  const privateDoc = sanitizeErpPayload({ ...priv, id: sanitizeDocId(priv.id), updatedAt: now, updatedByUid: actor });
  const hrDoc = sanitizeErpPayload({ ...hr, id: sanitizeDocId(hr.id), updatedAt: now, updatedByUid: actor });
  await setDoc(doc(db, PRIVATE_COLLECTION, privateDoc.id), privateDoc, { merge: true });
  await setDoc(doc(db, HR_COLLECTION, hrDoc.id), hrDoc, { merge: true });
}

/** Người lao động chỉ ghi các trường được phép. Nhật ký lưu giá trị cũ và mới. */
export async function saveSelfLabourProfile(input: {
  employeeId: string;
  actorName: string;
  employeePatch: Partial<Pick<ERPEmployee, 'gender' | 'nationality' | 'phone' | 'qualification' | 'skillLevel'>>;
  priv: EmployeePrivate;
  changes: FieldChange[];
}): Promise<void> {
  const actor = uidOrThrow();
  const now = new Date().toISOString();
  const employeeRef = doc(db, 'erp_employees', sanitizeDocId(input.employeeId));
  const patch = sanitizeErpPayload({ ...input.employeePatch, updatedAt: now });
  if (Object.keys(input.employeePatch).length > 0) {
    await updateDoc(employeeRef, patch);
  }
  const privateDoc = sanitizeErpPayload({
    ...input.priv,
    id: sanitizeDocId(input.priv.id),
    updatedAt: now,
    updatedByUid: actor
  });
  await setDoc(doc(db, PRIVATE_COLLECTION, privateDoc.id), privateDoc, { merge: true });
  if (input.changes.length === 0) return;
  const logId = sanitizeDocId(`ecl-${input.employeeId}-${Date.now()}`);
  await setDoc(doc(db, CHANGE_COLLECTION, logId), {
    id: logId,
    employeeId: input.employeeId,
    profileId: actor,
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
}

export async function loadOwnEmployee(): Promise<ERPEmployee | null> {
  const actor = auth.currentUser?.uid;
  if (!actor) return null;
  const snap = await getDocs(
    query(collection(db, 'erp_employees'), where('profileId', '==', actor), limit(2))
  );
  const rows = snap.docs.map((item) => item.data() as ERPEmployee);
  return rows[0] || null;
}

export function ownEmployeeCountWarning(count: number): string {
  if (count <= 1) return '';
  return 'Có nhiều hơn một hồ sơ gắn với tài khoản này. Phòng Nhân sự cần gỡ bớt. Đang hiện hồ sơ đầu tiên.';
}

export async function countOwnEmployees(): Promise<number> {
  const actor = auth.currentUser?.uid;
  if (!actor) return 0;
  const snap = await getDocs(query(collection(db, 'erp_employees'), where('profileId', '==', actor), limit(2)));
  return snap.size;
}

export function watchLabourSides(
  entity: 'MIG' | 'MVN' | 'MSG' | null,
  onData: (privates: EmployeePrivate[], hrs: EmployeeHr[]) => void,
  onError: (message: string) => void
): () => void {
  const equals = entity ? [{ field: 'entity', value: entity }] : [];
  let privates: EmployeePrivate[] = [];
  let hrs: EmployeeHr[] = [];
  const emit = () => onData(privates, hrs);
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
  return () => {
    unsubPrivate();
    unsubHr();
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
