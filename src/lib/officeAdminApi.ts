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
import { OFFICE_LOADING, officeQueryPlans, type OfficeAccess, type OfficeFilter, type OfficeLoadState } from '../utils/officeAccess';
import { OFFICE_COLLECTION, claimLimitVnd, hoursBefore, type OfficeDoc, type OfficeEntity } from '../utils/officeAdmin';
import { droppedFromFirstPage, mergeOfficePages, olderStart, type PageMark } from '../utils/officePaging';

/** Kết quả một lần "Xem thêm": còn trang cũ hơn không, và có phần nào tải lỗi không. */
export interface OfficeMoreResult {
  more: boolean;
  failed: boolean;
}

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
 * Mỗi phần tải riêng: phần nào hỏng thì onState nêu đúng phần đó, các phần khác vẫn chạy.
 */
export function subscribeOffice(
  uid: string,
  entities: readonly OfficeEntity[],
  scope: Pick<OfficeAccess, 'manager' | 'board' | 'accountant' | 'claimDepartment'>,
  onData: (docs: OfficeDoc[]) => void,
  onState: (state: OfficeLoadState) => void,
): { stop: Unsub; loadMore: () => Promise<OfficeMoreResult> } {
  if (!uid) {
    onState(OFFICE_LOADING);
    onData([]);
    return { stop: () => undefined, loadMore: async () => ({ more: false, failed: false }) };
  }
  const plans = officeQueryPlans(uid, entities, scope);
  const requested = plans.map((plan) => plan.key);
  onState({ issues: [], requested, loaded: [] });
  const active = plans.map((plan) => toConstraints(plan.filters));
  const pages = plans.map(() => [] as OfficeDoc[]);
  const cursors = plans.map(() => null as QueryDocumentSnapshot | null);
  const more = plans.map(() => false);
  const older = plans.map(() => [] as OfficeDoc[]);
  // Mốc của các trang cũ đã tải. Trang đầu cập nhật trực tiếp không được kéo mốc này về lại cuối trang đầu.
  const olderMarks = plans.map(() => null as PageMark<QueryDocumentSnapshot> | null);
  // Đã bấm Xem thêm cho phần này (kể cả khi lần tải còn đang chạy): từ đó hồ sơ bị đẩy khỏi trang đầu phải được giữ lại.
  const olderStarted = plans.map(() => false);
  // Trang đầu và trang cũ hơn hỏng riêng nhau: tải lại được phần nào thì chỉ xóa lỗi phần đó.
  const failed = plans.map(() => false);
  const olderFailed = plans.map(() => false);
  const loaded = plans.map(() => false);
  let stopped = false;
  const emit = () => onData(mergeOfficePages(pages, older));
  const publish = () => {
    onState({
      issues: plans.filter((_, i) => failed[i] || olderFailed[i]).map(({ key, label }) => ({ key, label })),
      requested,
      loaded: plans.filter((_, i) => loaded[i]).map(({ key }) => key),
    });
  };
  const mark = (index: number, isFailed: boolean, isLoaded: boolean) => {
    if (failed[index] === isFailed && loaded[index] === isLoaded) return;
    failed[index] = isFailed;
    loaded[index] = isLoaded;
    publish();
  };
  const markOlder = (index: number, isFailed: boolean) => {
    if (stopped || olderFailed[index] === isFailed) return;
    olderFailed[index] = isFailed;
    publish();
  };
  const listen = (index: number, canFallBack: boolean): Unsub => onSnapshot(
    pageQuery(active[index]),
    // Danh mục xe: cần biết lúc nào kết quả là của máy chủ, để mất mạng không bị hiểu là chưa có xe.
    { includeMetadataChanges: plans[index].key.startsWith('vehicles:') },
    (snap) => {
      const rows = snap.docs.map((row) => row.data() as OfficeDoc);
      older[index] = older[index].concat(droppedFromFirstPage(pages[index], rows, olderStarted[index], PAGE));
      pages[index] = rows;
      cursors[index] = snap.docs[snap.docs.length - 1] ?? null;
      more[index] = snap.size === PAGE;
      emit();
      mark(index, false, loaded[index] || !snap.empty || !snap.metadata.fromCache);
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
      mark(index, true, false);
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
      let anyFailed = false;
      for (let i = 0; i < plans.length; i += 1) {
        const from = olderStart({ cursor: cursors[i], more: more[i] }, olderMarks[i]);
        if (!from.more || !from.cursor) continue;
        olderStarted[i] = true;
        try {
          const snap = await getDocs(pageQuery(active[i], from.cursor));
          older[i] = older[i].concat(snap.docs.map((row) => row.data() as OfficeDoc));
          olderMarks[i] = { cursor: snap.docs[snap.docs.length - 1] ?? from.cursor, more: snap.size === PAGE };
          any = true;
          markOlder(i, false);
        } catch (error) {
          console.warn(`Hành chính: không tải thêm được phần "${plans[i].key}"`, error);
          anyFailed = true;
          markOlder(i, true);
        }
      }
      if (any) emit();
      return {
        more: plans.some((_, i) => olderStart({ cursor: cursors[i], more: more[i] }, olderMarks[i]).more),
        failed: anyFailed,
      };
    },
  };
}

// Tạo / sửa hồ sơ đi qua hàm máy chủ writeOfficeAdmin (xem officeAdminWriteApi.ts).
export async function saveOffice(docRow: OfficeDoc, ifMatch?: string): Promise<void> {
  await writeOfficeDocs([docRow], typeof ifMatch === 'string' ? { [docRow.id]: ifMatch } : {});
}

export async function saveOfficeBatch(rows: readonly OfficeDoc[], ifMatch: Readonly<Record<string, string>> = {}): Promise<void> {
  await writeOfficeDocs(rows, ifMatch);
}

/**
 * Đọc thẳng một hồ sơ theo mã, cho hồ sơ không nằm trong trang đầu đang tải (ví dụ chỗ giữ phòng của cuộc họp cũ).
 * Không có thì trả null: rules từ chối đọc hồ sơ chưa tồn tại, nên lỗi thiếu quyền cũng là "không có".
 * Lỗi khác (mất mạng) thì ném ra, để người gọi không hiểu nhầm là hồ sơ không tồn tại.
 */
export async function readOfficeDoc(id: string): Promise<OfficeDoc | null> {
  try {
    const snap = await getDoc(doc(db, OFFICE_COLLECTION, id));
    return snap.exists() ? (snap.data() as OfficeDoc) : null;
  } catch (error) {
    if (String((error as { code?: string })?.code || '').endsWith('permission-denied')) return null;
    throw new Error('Chưa đọc được dữ liệu từ máy chủ. Kiểm tra mạng rồi thử lại.');
  }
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

/** Trạng thái việc và việc đã giao chính thức chưa (assigned). Không đọc được thì null. */
export async function readTaskInfo(taskId: string): Promise<{ status: string; assigned: boolean } | null> {
  try {
    const snap = await getDoc(doc(db, 'erp_projects', taskId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return typeof data.status === 'string' ? { status: data.status, assigned: data.assigned === true } : null;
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
