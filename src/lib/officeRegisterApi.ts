// Sổ công văn, con dấu và giấy tờ pháp lý. Quyền thật ở firestore.rules.
import { collection, doc, getDoc, limit, onSnapshot, orderBy, query, runTransaction, setDoc, updateDoc, where, type Transaction } from 'firebase/firestore';
import { db } from './firebase';
import {
  OFFICE_COLLECTION,
  applyOutgoingNumber,
  blankCounter,
  counterDocId,
  defaultPrefix,
  nextCounterSeq,
  type IncomingDoc,
  type IncomingInput,
  type LegalPaper,
  type OfficeBook,
  type OfficeCounter,
  type OfficeDoc,
  type OfficeEntity,
  type OfficeQuery,
  type OfficeUser,
  type OutgoingDoc,
  buildIncoming,
  isOfficeManager,
  officeQueries,
} from '../utils/officeRegister';

export function subscribeOffice(
  user: OfficeUser | null | undefined,
  uid: string,
  pageSize: number,
  viewEntity: OfficeEntity,
  onData: (rows: OfficeDoc[]) => void,
  onError: (message: string) => void,
  onFull?: (full: boolean) => void,
): () => void {
  const plans = officeQueries(user, uid, viewEntity);
  if (!plans.length) {
    onData([]);
    onFull?.(false);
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
  const stops = plans.map((plan, index) => listen(plan, pageSize, (rows, capped) => {
    buckets[index] = rows;
    full[index] = capped;
    emit();
  }, onError));
  return () => stops.forEach((stop) => stop());
}

function listen(
  plan: OfficeQuery,
  pageSize: number,
  onData: (rows: Map<string, OfficeDoc>, capped: boolean) => void,
  onError: (message: string) => void,
): () => void {
  const q = query(
    collection(db, OFFICE_COLLECTION),
    ...plan.equals.map((item) => where(item.field, '==', item.value)),
    ...(plan.arrayContains ? [where(plan.arrayContains.field, 'array-contains', plan.arrayContains.value)] : []),
    orderBy('createdAt', 'desc'),
    limit(pageSize),
  );
  return onSnapshot(q, (snap) => {
    const next = new Map<string, OfficeDoc>();
    snap.forEach((row) => next.set(row.id, row.data() as OfficeDoc));
    onData(next, snap.size >= pageSize);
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
  prefix?: string;
}

/** Đọc và tăng sổ số trong giao dịch đang mở. Chỉ văn thư gọi lúc vào sổ đến hoặc phát hành. */
async function reserveInTransaction(tx: Transaction, draft: NumberedDraft, claimId: string): Promise<{ seq: number; prefix: string }> {
  const id = counterDocId(draft.entity, draft.year, draft.book);
  const ref = doc(db, OFFICE_COLLECTION, id);
  const snap = await tx.get(ref);
  const seq = nextCounterSeq(snap.exists() ? Number(snap.data()?.seq) : 0);
  const currentPrefix = snap.exists() ? String(snap.data()?.prefix || '') : '';
  const prefix = (currentPrefix || draft.prefix || defaultPrefix(draft.entity)).toUpperCase();
  const actorName = draft.actorName.slice(0, 120);
  if (!snap.exists()) {
    const created: OfficeCounter = {
      ...blankCounter(draft.entity, draft.year, draft.book, { uid: draft.actorUid, name: draft.actorName }, draft.now, prefix),
      seq,
      prefix,
      lastId: claimId,
    };
    tx.set(ref, created);
  } else {
    tx.update(ref, { seq, lastId: claimId, updatedAt: draft.now, updatedBy: actorName });
  }
  return { seq, prefix };
}

/** Vào sổ đến: cấp số và ghi hồ sơ trong cùng một giao dịch. */
export async function registerIncoming(input: IncomingInput, actor: { uid: string; name: string }, now: string): Promise<IncomingDoc> {
  return runTransaction(db, async (tx) => {
    const numbered = await reserveInTransaction(tx, {
      entity: input.entity,
      year: input.year,
      book: 'IN',
      actorUid: actor.uid,
      actorName: actor.name,
      now,
    }, input.id);
    const row = buildIncoming({ ...input, seq: numbered.seq }, actor, now);
    tx.set(doc(db, OFFICE_COLLECTION, row.id), row);
    return row;
  });
}

/** Phát hành công văn đi: cấp số đi đúng năm trên văn bản, trong cùng giao dịch với hồ sơ. */
export async function issueOutgoing(row: OutgoingDoc, actor: { uid: string; name: string }, now: string): Promise<OutgoingDoc> {
  return runTransaction(db, async (tx) => {
    const numbered = await reserveInTransaction(tx, {
      entity: row.entity,
      year: row.year,
      book: 'OUT',
      actorUid: actor.uid,
      actorName: actor.name,
      now,
    }, row.id);
    const next = applyOutgoingNumber(row, numbered.seq, numbered.prefix, actor.name, now);
    tx.set(doc(db, OFFICE_COLLECTION, next.id), next);
    return next;
  });
}

/** Đặt ký hiệu cho năm đang chọn. Chưa có sổ thì mở sổ với số 0, chưa cấp số nào. */
export async function saveSymbolPrefix(args: {
  entity: OfficeEntity;
  year: string;
  prefix: string;
  actorUid: string;
  actorName: string;
  now: string;
}): Promise<void> {
  const prefix = args.prefix.trim().toUpperCase();
  const actorName = args.actorName.slice(0, 120);
  const id = counterDocId(args.entity, args.year, 'OUT');
  const ref = doc(db, OFFICE_COLLECTION, id);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    await updateDoc(ref, { prefix, updatedAt: args.now, updatedBy: actorName });
    return;
  }
  const created = blankCounter(args.entity, args.year, 'OUT', { uid: args.actorUid, name: args.actorName }, args.now, prefix);
  created.seq = 0;
  created.prefix = prefix;
  await setDoc(ref, created);
}

const DUE_LIMIT = 200;

/** Nhắc hạn không đi theo trang "mới nhất", để hồ sơ cũ quá hạn vẫn hiện. */
export function subscribeReminders(
  user: OfficeUser | null | undefined,
  uid: string,
  entity: OfficeEntity,
  onIncoming: (rows: IncomingDoc[]) => void,
  onPapers: (rows: LegalPaper[]) => void,
  onError: (message: string) => void,
  onCapped?: (capped: boolean) => void,
): () => void {
  if (!uid || !user) {
    onIncoming([]);
    onPapers([]);
    onCapped?.(false);
    return () => undefined;
  }
  const manager = isOfficeManager(user);
  const listenDue = (
    kind: 'IN' | 'LEGAL',
    field: 'dueOn' | 'expiresOn',
    status: string | string[],
    onRows: (rows: Array<IncomingDoc | LegalPaper>) => void,
    mark: (capped: boolean) => void,
  ) => onSnapshot(
    query(
      collection(db, OFFICE_COLLECTION),
      where('entity', '==', entity),
      where('kind', '==', kind),
      ...(Array.isArray(status) ? [where('status', 'in', status)] : [where('status', '==', status)]),
      ...(manager ? [] : [where('uids', 'array-contains', uid)]),
      where(field, '>=', '2000-01-01'),
      orderBy(field, 'asc'),
      limit(DUE_LIMIT),
    ),
    (snap) => {
      mark(snap.size >= DUE_LIMIT);
      onRows(snap.docs.map((item) => item.data() as IncomingDoc | LegalPaper));
    },
    () => onError('Không tải được danh sách nhắc hạn.'),
  );
  let inCap = false;
  let paperCap = false;
  const report = () => onCapped?.(inCap || paperCap);
  const stopIn = listenDue('IN', 'dueOn', ['W', 'P'], (rows) => onIncoming(rows as IncomingDoc[]), (capped) => { inCap = capped; report(); });
  const stopPapers = listenDue('LEGAL', 'expiresOn', 'V', (rows) => onPapers(rows as LegalPaper[]), (capped) => { paperCap = capped; report(); });
  return () => { stopIn(); stopPapers(); };
}
