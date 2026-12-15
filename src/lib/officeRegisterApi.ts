// Sổ công văn, con dấu và giấy tờ pháp lý. Quyền thật ở firestore.rules.
import { collection, doc, limit, onSnapshot, query, runTransaction, setDoc, updateDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import {
  OFFICE_COLLECTION,
  blankCounter,
  counterDocId,
  defaultPrefix,
  nextCounterSeq,
  type OfficeBook,
  type OfficeCounter,
  type OfficeDoc,
  type OfficeEntity,
  type OfficeQuery,
  type OfficeUser,
  officeQueries,
} from '../utils/officeRegister';

const LISTEN_LIMIT = 800;

export function subscribeOffice(
  user: OfficeUser | null | undefined,
  uid: string,
  onData: (rows: OfficeDoc[]) => void,
  onError: (message: string) => void,
  onFull?: (full: boolean) => void,
): () => void {
  const plans = officeQueries(user, uid);
  if (!plans.length) {
    onData([]);
    return () => undefined;
  }
  const buckets: Array<Map<string, OfficeDoc>> = plans.map(() => new Map());
  const full = plans.map(() => false);
  const emit = () => {
    const merged = new Map<string, OfficeDoc>();
    buckets.forEach((bucket) => bucket.forEach((row, id) => merged.set(id, row)));
    onData(Array.from(merged.values()));
    onFull?.(full.some(Boolean));
  };
  const stops = plans.map((plan, index) => listen(plan, (rows, capped) => {
    buckets[index] = rows;
    full[index] = capped;
    emit();
  }, onError));
  return () => stops.forEach((stop) => stop());
}

function listen(
  plan: OfficeQuery,
  onData: (rows: Map<string, OfficeDoc>, capped: boolean) => void,
  onError: (message: string) => void,
): () => void {
  const q = query(
    collection(db, OFFICE_COLLECTION),
    ...plan.equals.map((item) => where(item.field, '==', item.value)),
    ...(plan.arrayContains ? [where(plan.arrayContains.field, 'array-contains', plan.arrayContains.value)] : []),
    limit(LISTEN_LIMIT),
  );
  return onSnapshot(q, (snap) => {
    const next = new Map<string, OfficeDoc>();
    snap.forEach((row) => next.set(row.id, row.data() as OfficeDoc));
    onData(next, snap.size >= LISTEN_LIMIT);
  }, () => onError('Không tải được sổ công văn. Thử tải lại trang.'));
}

export async function saveOfficeDoc(row: OfficeDoc): Promise<void> {
  await setDoc(doc(db, OFFICE_COLLECTION, row.id), row);
}

export interface NumberedDraft {
  entity: OfficeEntity;
  year: string;
  book: OfficeBook;
  actorUid: string;
  actorName: string;
  now: string;
  /** Văn thư đặt ký hiệu lúc cấp số đi đầu tiên. Nhân sự khác dùng CV-{pháp nhân}. */
  prefix?: string;
  office: boolean;
}

/** Cấp số đến hoặc số đi trong một giao dịch, rồi trả số vừa cấp. Hồ sơ ghi riêng ngay sau đó. */
export async function takeRegisterNumber(draft: NumberedDraft): Promise<{ seq: number; prefix: string }> {
  const id = counterDocId(draft.entity, draft.year, draft.book);
  const ref = doc(db, OFFICE_COLLECTION, id);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const seq = nextCounterSeq(snap.exists() ? Number(snap.data().seq) : 0);
    const currentPrefix = snap.exists() ? String(snap.data().prefix || '') : '';
    const prefix = (currentPrefix || (draft.office ? draft.prefix : '') || defaultPrefix(draft.entity)).toUpperCase();
    if (!snap.exists()) {
      const created: OfficeCounter = {
        ...blankCounter(draft.entity, draft.year, draft.book, { uid: draft.actorUid, name: draft.actorName }, draft.now, prefix),
        seq,
        prefix,
      };
      tx.set(ref, created);
    } else {
      tx.update(ref, { seq, updatedAt: draft.now, updatedBy: draft.actorName.slice(0, 120) });
    }
    return { seq, prefix };
  });
}

export async function saveSymbolPrefix(counter: OfficeCounter, prefix: string, actorName: string, now: string): Promise<void> {
  await updateDoc(doc(db, OFFICE_COLLECTION, counter.id), {
    prefix: prefix.toUpperCase(),
    updatedAt: now,
    updatedBy: actorName.slice(0, 120),
  });
}
