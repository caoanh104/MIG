import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  startAfter,
  where,
  writeBatch,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from './firebase';
import { writeOfficeDocs } from './officeAdminWriteApi';
import { officeQueryPlans, type OfficeAccess, type OfficeFilter, type OfficeLoadIssue } from '../utils/officeAccess';
import { OFFICE_COLLECTION, claimLimitVnd, hoursBefore, type OfficeDoc, type OfficeEntity } from '../utils/officeAdmin';

type Unsub = () => void;
const PAGE = 40;

function pageQuery(parts: QueryConstraint[], cursor?: QueryDocumentSnapshot | null) {
  const constraints: QueryConstraint[] = [...parts, orderBy('updatedAt', 'desc'), limit(PAGE)];
  if (cursor) constraints.push(startAfter(cursor));
  return query(collection(db, OFFICE_COLLECTION), ...constraints);
}

const toConstraints = (filters: readonly OfficeFilter[]): QueryConstraint[] => filters.map((row) => where(row.field, row.op, row.value));

/**
 * Trang đầu cập nhật trực tiếp. "Xem thêm" lấy trang cũ hơn theo updatedAt.
 * Chỗ giữ phòng/xe không đi qua trang này: hàm range bên dưới lọc đúng khung giờ.
 * Mỗi phần tải riêng: phần nào hỏng thì onIssues nêu đúng phần đó, các phần khác vẫn chạy.
 */
export function subscribeOffice(
  uid: string,
  entities: readonly OfficeEntity[],
  scope: Pick<OfficeAccess, 'manager' | 'board' | 'accountant' | 'claimDepartment'>,
  onData: (docs: OfficeDoc[]) => void,
  onIssues: (issues: OfficeLoadIssue[]) => void,
): { stop: Unsub; loadMore: () => Promise<boolean> } {
  onIssues([]);
  if (!uid) {
    onData([]);
    return { stop: () => undefined, loadMore: async () => false };
  }
  const plans = officeQueryPlans(uid, entities, scope);
  const active = plans.map((plan) => toConstraints(plan.filters));
  const pages = plans.map(() => [] as OfficeDoc[]);
  const cursors = plans.map(() => null as QueryDocumentSnapshot | null);
  const more = plans.map(() => false);
  const older = plans.map(() => [] as OfficeDoc[]);
  const failed = plans.map(() => false);
  let stopped = false;
  const emit = () => {
    const merged = new Map<string, OfficeDoc>();
    pages.forEach((rows, i) => {
      rows.forEach((row) => merged.set(row.id, row));
      older[i].forEach((row) => merged.set(row.id, row));
    });
    onData(Array.from(merged.values()));
  };
  const setFailed = (index: number, value: boolean) => {
    if (failed[index] === value) return;
    failed[index] = value;
    onIssues(plans.filter((_, i) => failed[i]).map(({ key, label }) => ({ key, label })));
  };
  const listen = (index: number, canFallBack: boolean): Unsub => onSnapshot(
    pageQuery(active[index]),
    (snap) => {
      pages[index] = snap.docs.map((row) => row.data() as OfficeDoc);
      cursors[index] = snap.docs[snap.docs.length - 1] ?? null;
      more[index] = snap.size === PAGE;
      setFailed(index, false);
      emit();
    },
    (error) => {
      const { key, fallback } = plans[index];
      console.warn(`Hành chính: không tải được phần "${key}"`, error.code, error.message);
      if (stopped) return;
      if (canFallBack && fallback && error.code === 'permission-denied') {
        active[index] = toConstraints(fallback);
        stops[index] = listen(index, false);
        return;
      }
      setFailed(index, true);
    },
  );
  const stops: Unsub[] = [];
  plans.forEach((_, index) => { stops[index] = listen(index, true); });
  return {
    stop: () => {
      stopped = true;
      stops.forEach((stop) => stop());
    },
    loadMore: async () => {
      let any = false;
      for (let i = 0; i < plans.length; i += 1) {
        if (!more[i] || !cursors[i]) continue;
        try {
          const snap = await getDocs(pageQuery(active[i], cursors[i]));
          older[i] = older[i].concat(snap.docs.map((row) => row.data() as OfficeDoc));
          cursors[i] = snap.docs[snap.docs.length - 1] ?? cursors[i];
          more[i] = snap.size === PAGE;
          any = true;
        } catch (error) {
          console.warn(`Hành chính: không tải thêm được phần "${plans[i].key}"`, error);
          setFailed(i, true);
        }
      }
      if (any) emit();
      return more.some(Boolean);
    },
  };
}

// Tạo / sửa hồ sơ đi qua hàm máy chủ writeOfficeAdmin (xem officeAdminWriteApi.ts).
export async function saveOffice(docRow: OfficeDoc): Promise<void> {
  await writeOfficeDocs([docRow]);
}

export async function saveOfficeBatch(rows: readonly OfficeDoc[]): Promise<void> {
  await writeOfficeDocs(rows);
}

/**
 * Ghi hồ sơ (qua máy chủ) rồi phiếu Mục 19 (rules đọc hồ sơ đã lưu). Không còn chung một batch:
 * nếu phiếu ghi lỗi, hồ sơ đã lưu vẫn ở trạng thái chờ và người gửi trình lại được.
 */
export async function saveOfficeWithApproval(rows: readonly OfficeDoc[], approval: { id: string }): Promise<void> {
  await writeOfficeDocs(rows);
  await setDoc(doc(db, 'erp_approvals', approval.id), approval);
}

export async function deleteOfficeDocs(ids: readonly string[]): Promise<void> {
  const batch = writeBatch(db);
  ids.forEach((id) => batch.delete(doc(db, OFFICE_COLLECTION, id)));
  await batch.commit();
}

async function ranged(parts: QueryConstraint[]): Promise<OfficeDoc[]> {
  const snap = await getDocs(query(collection(db, OFFICE_COLLECTION), ...parts, orderBy('startsAt'), limit(80)));
  return snap.docs.map((row) => row.data() as OfficeDoc);
}

/** Chỗ giữ phòng trong khung giờ, không lấy từ danh sách bị cắt 400 dòng. */
export async function roomHoldsNear(entity: OfficeEntity, roomId: string, start: string, end: string): Promise<OfficeDoc[]> {
  return ranged([
    where('kind', '==', 'HOLD'),
    where('entity', '==', entity),
    where('roomId', '==', roomId),
    where('startsAt', '>=', hoursBefore(start, 12)),
    where('startsAt', '<', end),
  ]);
}

export async function vehicleSlotsNear(entity: OfficeEntity, vehicleId: string, start: string, end: string): Promise<OfficeDoc[]> {
  return ranged([
    where('kind', '==', 'VSLOT'),
    where('entity', '==', entity),
    where('vehicleId', '==', vehicleId),
    where('startsAt', '>=', hoursBefore(start, 1)),
    where('startsAt', '<', end),
  ]);
}

export async function readTaskStatus(taskId: string): Promise<string | null> {
  try {
    const snap = await getDoc(doc(db, 'erp_projects', taskId));
    if (!snap.exists()) return null;
    const status = snap.data().status;
    return typeof status === 'string' ? status : null;
  } catch {
    return null;
  }
}

/** Sau khi Mục 19 chốt, ghi trạng thái sang hồ sơ hành chính. Rules từ chối nếu người duyệt không đúng vai. */
export async function syncOfficeFromApproval(sourceId: string, status: 'APPROVED' | 'REJECTED'): Promise<void> {
  const ref = doc(db, OFFICE_COLLECTION, sourceId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const row = snap.data() as OfficeDoc;
  if (row.status === status || row.status === 'CHUYEN_KE_TOAN' || row.status === 'APPROVED') return;
  if (row.kind === 'TRIP_CLAIM' && status === 'APPROVED') {
    const limit = claimLimitVnd(row.limitVnd);
    if (row.totalVnd > limit && row.status !== 'DEPT_OK') return;
  }
  await writeOfficeDocs([{ ...row, status, updatedAt: new Date().toISOString() }]);
  if (row.kind === 'VEHICLE_REQ' && status === 'REJECTED' && row.slotIds.length) {
    await deleteOfficeDocs(row.slotIds);
  }
}

export { deleteDoc };
