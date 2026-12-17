/**
 * Việc của P. Văn phòng và P. Đầu tư trên hồ sơ đơn.
 * - writeOrderDept / readOrderDept (functions/src/orderDeptCallables.ts): rà soát pháp chế, lưu trữ, đề xuất đầu tư.
 * - Sổ công văn & con dấu gắn với đơn: đọc thẳng erp_office_registers theo rules, ghi qua writeOfficeRegister.
 */
import { useCallback, useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, firebaseApp } from './firebase';
import { callableErrorMessage } from '../chat/callableError';
import { OFFICE_COLLECTION, type OfficeDoc, type OfficeQuery, type OfficeUser } from '../utils/officeRegister';
import { orderRegisterQueries, sealListQuery, splitDeptDocs, type DeptDoc, type OrderRef } from '../utils/orderOffice';

let emulatorConnected = false;

async function callable<I, O>(name: string) {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(firebaseApp, 'asia-southeast1');
  if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' && !emulatorConnected) {
    try {
      connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    } catch {
      // Đã nối emulator ở module khác.
    }
    emulatorConnected = true;
  }
  return httpsCallable<I, O>(functions, name);
}

export class DeptUnavailable extends Error {}

function wrap(error: unknown, fallback: string): Error {
  const code = String((error as { code?: string }).code || '');
  const message = callableErrorMessage(error);
  const missingFunction = code.endsWith('not-found') && !/^(Không|Chưa)/.test(message);
  if (code.endsWith('unavailable') || code.endsWith('internal') || missingFunction) {
    return new DeptUnavailable('Chưa kết nối được dịch vụ việc Văn phòng, Đầu tư của đơn. Thử lại sau.');
  }
  return new Error(message || fallback);
}

export type DeptWriteInput = { action: string } & Record<string, unknown>;

export async function writeOrderDept(input: DeptWriteInput): Promise<{ id: string; doc: DeptDoc }> {
  const call = await callable<DeptWriteInput, { id: string; doc: DeptDoc }>('writeOrderDept');
  try {
    const result = await call(JSON.parse(JSON.stringify(input)) as DeptWriteInput);
    return result.data;
  } catch (error) {
    throw wrap(error, 'Không lưu được. Kiểm tra quyền hoặc bước ngay trước đó.');
  }
}

export async function readOrderDept(input: { contractId: string } | { scope: 'INVEST' | 'OFFICE' }): Promise<DeptDoc[]> {
  const call = await callable<typeof input, { docs: DeptDoc[] }>('readOrderDept');
  try {
    const result = await call(input);
    return result.data.docs || [];
  } catch (error) {
    throw wrap(error, 'Không tải được việc Văn phòng, Đầu tư.');
  }
}

/** Tải hồ sơ phòng ban của một đơn (hoặc một bàn việc), có nút tải lại. */
export function useOrderDept(input: { contractId: string } | { scope: 'INVEST' | 'OFFICE' } | null) {
  const [docs, setDocs] = useState<DeptDoc[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((value) => value + 1), []);
  const key = input ? JSON.stringify(input) : '';

  useEffect(() => {
    if (!key) return;
    let alive = true;
    readOrderDept(JSON.parse(key))
      .then((next) => {
        if (!alive) return;
        setDocs(next);
        setError('');
        setLoaded(true);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : 'Không tải được.');
        setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [key, tick]);

  return { docs, ...splitDeptDocs(docs), loaded, error, reload };
}

function listen(plan: OfficeQuery, max: number, onRows: (rows: OfficeDoc[]) => void, onError: (message: string) => void): () => void {
  const q = query(
    collection(db, OFFICE_COLLECTION),
    ...plan.equals.map((item) => where(item.field, '==', item.value)),
    ...(plan.arrayContains ? [where(plan.arrayContains.field, 'array-contains', plan.arrayContains.value)] : []),
    limit(max),
  );
  return onSnapshot(
    q,
    (snap) => onRows(snap.docs.map((d) => d.data() as OfficeDoc)),
    () => onError('Không tải được sổ công văn, con dấu của đơn.'),
  );
}

/** Đề nghị đóng dấu, văn bản đến / đi gắn với đơn mà người này được xem. */
export function subscribeOrderRegisters(
  user: OfficeUser | null | undefined,
  uid: string,
  contract: OrderRef,
  onRows: (rows: OfficeDoc[]) => void,
  onError: (message: string) => void,
): () => void {
  const plans = orderRegisterQueries(user, uid, contract);
  if (!plans.length) {
    onRows([]);
    return () => undefined;
  }
  const stops = plans.map((plan) => listen(plan, 100, (rows) => onRows(rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))), onError));
  return () => stops.forEach((stop) => stop());
}

export function subscribeSeals(
  user: OfficeUser | null | undefined,
  contract: OrderRef,
  onRows: (rows: OfficeDoc[]) => void,
  onError: (message: string) => void,
): () => void {
  const plan = sealListQuery(user, contract);
  if (!plan) {
    onRows([]);
    return () => undefined;
  }
  return listen(plan, 50, onRows, onError);
}
