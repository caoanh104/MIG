import { collection, doc, limit, onSnapshot, query, setDoc, where, type QueryConstraint } from 'firebase/firestore';
import { db } from './firebase';
import { HR_COLLECTION, hrQueries, type HrActor, type HrDoc } from '../utils/hrOffice';

/** Gộp các truy vấn mà rules chứng minh được. */
export function subscribeHrOffice(
  user: HrActor | null | undefined,
  uid: string,
  onData: (rows: HrDoc[]) => void,
  onError: (message: string) => void
): () => void {
  const plans = hrQueries(user, uid);
  if (!plans.length) {
    onData([]);
    return () => undefined;
  }
  const buckets: Array<Map<string, HrDoc>> = plans.map(() => new Map());
  const emit = () => {
    const merged = new Map<string, HrDoc>();
    buckets.forEach((bucket) => bucket.forEach((row, id) => merged.set(id, row)));
    onData(Array.from(merged.values()));
  };
  const stops = plans.map((plan, index) => {
    const constraints: QueryConstraint[] = [
      ...plan.equals.map((item) => where(item.field, '==', item.value)),
      ...(plan.arrayContains ? [where(plan.arrayContains.field, 'array-contains', plan.arrayContains.value)] : []),
      limit(300)
    ];
    return onSnapshot(
      query(collection(db, HR_COLLECTION), ...constraints),
      (snap) => {
        const next = new Map<string, HrDoc>();
        snap.forEach((item) => next.set(item.id, item.data() as HrDoc));
        buckets[index] = next;
        emit();
      },
      () => onError('Không tải được một phần hồ sơ nhân sự. Thử tải lại trang.')
    );
  });
  return () => stops.forEach((stop) => stop());
}

export async function saveHrDoc(item: HrDoc): Promise<void> {
  await setDoc(doc(db, HR_COLLECTION, item.id), item);
}
