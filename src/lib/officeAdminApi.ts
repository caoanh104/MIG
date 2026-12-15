import { collection, doc, getDoc, limit, onSnapshot, query, setDoc, where, type QueryConstraint } from 'firebase/firestore';
import { db } from './firebase';
import { OFFICE_COLLECTION, type OfficeDoc, type OfficeEntity } from '../utils/officeAdmin';

type Unsub = () => void;

function constraints(parts: QueryConstraint[]) {
  return query(collection(db, OFFICE_COLLECTION), ...parts, limit(400));
}

/**
 * Đọc đúng các truy vấn rules chứng minh được:
 * hồ sơ của mình, hồ sơ mình được mời, chỗ giữ phòng/xe trong pháp nhân,
 * và toàn bộ pháp nhân nếu là Hành chính hoặc Ban Giám đốc.
 */
export function subscribeOffice(
  uid: string,
  entities: readonly OfficeEntity[],
  manager: boolean,
  onData: (docs: OfficeDoc[]) => void,
  onError: (message: string) => void,
): Unsub {
  if (!uid) {
    onData([]);
    return () => undefined;
  }
  const plans: QueryConstraint[][] = [
    [where('ownerUid', '==', uid)],
    [where('participantUids', 'array-contains', uid)],
    ...entities.map((entity) => [where('kind', '==', 'HOLD'), where('entity', '==', entity)]),
  ];
  if (manager) {
    entities.forEach((entity) => plans.push([where('entity', '==', entity)]));
  }
  const buckets = plans.map(() => new Map<string, OfficeDoc>());
  const emit = () => {
    const merged = new Map<string, OfficeDoc>();
    buckets.forEach((bucket) => bucket.forEach((docRow, id) => merged.set(id, docRow)));
    onData(Array.from(merged.values()));
  };
  const stops = plans.map((parts, index) => onSnapshot(
    constraints(parts),
    (snap) => {
      const next = new Map<string, OfficeDoc>();
      snap.forEach((row) => next.set(row.id, row.data() as OfficeDoc));
      buckets[index] = next;
      emit();
    },
    (error) => {
      console.warn('Hành chính: truy vấn bị từ chối', parts, error);
      onError('Không tải được dữ liệu hành chính. Thử tải lại trang.');
    },
  ));
  return () => stops.forEach((stop) => stop());
}

export async function saveOffice(docRow: OfficeDoc): Promise<void> {
  await setDoc(doc(db, OFFICE_COLLECTION, docRow.id), docRow);
}

/** Đọc trạng thái một việc Mục 19. Get theo id, không list cả sổ việc. */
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
