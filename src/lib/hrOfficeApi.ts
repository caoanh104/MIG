import { collection, doc, getDoc, limit, onSnapshot, query, where, type QueryConstraint } from 'firebase/firestore';
import { db } from './firebase';
import { writeHrDocs } from './hrOfficeWriteApi';
import { HR_COLLECTION, hrQueries, salaryTextIssue, type HrActor, type HrDoc } from '../utils/hrOffice';

/** Gộp các truy vấn mà rules chứng minh được. */
export function subscribeHrOffice(
  user: HrActor | null | undefined,
  uid: string,
  onData: (rows: HrDoc[]) => void,
  onError: (message: string) => void,
  authUid = uid
): () => void {
  const plans = hrQueries(user, uid, authUid);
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
      ...(plan.kindIn ? [where('kind', 'in', [...plan.kindIn])] : []),
      ...(plan.arrayContains ? [where(plan.arrayContains.field, 'array-contains', plan.arrayContains.value)] : []),
      limit(plan.limit || 300)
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

function rejectSalaryText(item: HrDoc): void {
  if (item.kind === 'PAY') return;
  const issue = salaryTextIssue(item.body);
  if (issue) throw new Error(issue);
}

export async function readHrDoc(id: string): Promise<HrDoc | null> {
  const snap = await getDoc(doc(db, HR_COLLECTION, id));
  return snap.exists() ? (snap.data() as HrDoc) : null;
}

export async function saveHrDocs(items: HrDoc[]): Promise<void> {
  items.forEach(rejectSalaryText);
  await writeHrDocs(items.map((item) => ({ id: item.id, data: item as unknown as Record<string, unknown> })));
}

export async function saveHrDoc(item: HrDoc): Promise<void> {
  await saveHrDocs([item]);
}

/** Tạo mới. Nếu id đã có thì không ghi đè (máy chủ kiểm trong giao dịch). */
export async function createHrDoc(item: HrDoc): Promise<void> {
  rejectSalaryText(item);
  try {
    await writeHrDocs([{ id: item.id, data: item as unknown as Record<string, unknown>, ifMatch: '' }]);
  } catch (error) {
    if ((error as { code?: string }).code === 'aborted') throw new Error('Số quyết định vừa được dùng. Hãy lưu lại.');
    throw error;
  }
}
