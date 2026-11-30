// Kế hoạch công việc cá nhân (HD-HC-KHCV-01): đọc/ghi erp_work_plans.
// Chỉ dùng truy vấn mà firestore.rules chứng minh được (chủ theo ownerUid, nhóm theo phòng + pháp nhân).
import { collection, doc, getDocs, limit, onSnapshot, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import {
  teamQueries,
  WORK_PLAN_COLLECTION,
  type BottleneckBook,
  type ManagerReview,
  type PlanViewer,
  type WeekPlan,
} from '../utils/workPlan';

type Unsub = () => void;

/** Một tài liệu của chính mình theo kind (WEEK của tuần weekId, hoặc sổ nút thắt). */
function subscribeOwn<T>(uid: string, filters: Array<[string, string]>, onData: (doc: T | null) => void, onError: (m: string) => void): Unsub {
  if (!uid) {
    onData(null);
    return () => undefined;
  }
  const q = query(
    collection(db, WORK_PLAN_COLLECTION),
    where('ownerUid', '==', uid),
    ...filters.map(([f, v]) => where(f, '==', v)),
    limit(1),
  );
  return onSnapshot(q, (snap) => {
    onData(snap.empty ? null : (snap.docs[0].data() as T));
  }, (error) => {
    console.warn('Kế hoạch công việc: truy vấn bị từ chối', filters, error);
    onError('Không tải được kế hoạch công việc. Thử tải lại trang.');
  });
}

export function subscribeMyWeek(uid: string, weekId: string, onData: (plan: WeekPlan | null) => void, onError: (m: string) => void): Unsub {
  return subscribeOwn<WeekPlan>(uid, [['kind', 'WEEK'], ['weekId', weekId]], onData, onError);
}

/** Đọc một lần kế hoạch tuần khác của chính mình (để mang việc chưa xong sang tuần mới). */
export async function fetchMyWeek(uid: string, weekId: string): Promise<WeekPlan | null> {
  const snap = await getDocs(query(
    collection(db, WORK_PLAN_COLLECTION),
    where('ownerUid', '==', uid),
    where('kind', '==', 'WEEK'),
    where('weekId', '==', weekId),
    limit(1),
  ));
  return snap.empty ? null : (snap.docs[0].data() as WeekPlan);
}

export function subscribeMyBook(uid: string, onData: (book: BottleneckBook | null) => void, onError: (m: string) => void): Unsub {
  return subscribeOwn<BottleneckBook>(uid, [['kind', 'BOTTLENECKS']], onData, onError);
}

/** Kế hoạch và sổ nút thắt của cả nhóm (Ban TGĐ: cả công ty; trưởng phòng: phòng mình). */
export function subscribeTeam(
  user: PlanViewer | null | undefined,
  weekId: string,
  onData: (plans: WeekPlan[], books: BottleneckBook[]) => void,
  onError: (m: string) => void,
): Unsub {
  const plans = teamQueries(user, 'WEEK', weekId).map((p) => ({ kind: 'WEEK' as const, p }));
  const books = teamQueries(user, 'BOTTLENECKS', weekId).map((p) => ({ kind: 'BOTTLENECKS' as const, p }));
  const all = [...plans, ...books];
  if (!all.length) {
    onData([], []);
    return () => undefined;
  }
  const buckets: Array<Map<string, WeekPlan | BottleneckBook>> = all.map(() => new Map());
  const emit = () => {
    const weeks = new Map<string, WeekPlan>();
    const sbooks = new Map<string, BottleneckBook>();
    buckets.forEach((b, i) => b.forEach((v, k) => {
      if (all[i].kind === 'WEEK') weeks.set(k, v as WeekPlan);
      else sbooks.set(k, v as BottleneckBook);
    }));
    onData(Array.from(weeks.values()), Array.from(sbooks.values()));
  };
  const stops = all.map((plan, i) => onSnapshot(
    query(collection(db, WORK_PLAN_COLLECTION), ...plan.p.map((c) => where(c.field, '==', c.value)), limit(300)),
    (snap) => {
      const next = new Map<string, WeekPlan | BottleneckBook>();
      snap.forEach((d) => next.set(d.id, d.data() as WeekPlan | BottleneckBook));
      buckets[i] = next;
      emit();
    },
    (error) => {
      console.warn('Kế hoạch công việc: truy vấn nhóm bị từ chối', plan.p, error);
      onError('Không tải được kế hoạch của nhóm.');
    },
  ));
  return () => stops.forEach((stop) => stop());
}

export async function saveWeekPlan(plan: WeekPlan): Promise<void> {
  await setDoc(doc(db, WORK_PLAN_COLLECTION, plan.id), plan);
}

export async function saveBottleneckBook(book: BottleneckBook): Promise<void> {
  await setDoc(doc(db, WORK_PLAN_COLLECTION, book.id), book);
}

/** Quản lý chỉ ghi trường review. */
export async function saveManagerReview(planId: string, review: ManagerReview): Promise<void> {
  await updateDoc(doc(db, WORK_PLAN_COLLECTION, planId), { review });
}
