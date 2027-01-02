/**
 * Theo dõi ĐỦ một danh sách (sổ kế toán, phiếu thu): subscribeErpCollection chỉ tải một khúc, phần còn lại không về máy
 * nên báo cáo cộng thiếu. Cùng tham số với subscribeErpCollection để thay thẳng chỗ gọi.
 */
import { collection, documentId, limit, onSnapshot, orderBy, query, startAfter, where } from 'firebase/firestore';
import { auth, db, OperationType, type subscribeErpCollection } from './firebase';
import { followPages } from '../utils/pageChain';
import { LEDGER_LIST_CAP, LEDGER_PAGE } from '../utils/listCap';

/** Danh sách phải đủ dòng thì số liệu mới đúng. */
const READ_IN_FULL = new Set(['erp_finance_entries', 'erp_payments']);
export const readsInFull = (collectionName: string) => READ_IN_FULL.has(collectionName);

export const subscribeErpCollectionInFull: typeof subscribeErpCollection = <T>(
  collectionName: string,
  onData: (items: T[]) => void,
  _maxItems?: number,
  onError?: Parameters<typeof subscribeErpCollection>[3],
  equals: Array<{ field: string; value: string }> = [],
  anyOf: Array<{ field: string; values: string[] }> = []
) =>
  followPages<T>(
    (after, onPage, onFail) =>
      onSnapshot(
        query(
          collection(db, collectionName),
          ...equals.map((item) => where(item.field, '==', item.value)),
          ...anyOf.map((item) => where(item.field, 'in', item.values)),
          orderBy(documentId()),
          ...(after === null ? [] : [startAfter(after)]),
          limit(LEDGER_PAGE)
        ),
        (snapshot) => onPage(snapshot.docs.map((item) => ({ id: item.id, data: item.data() as T }))),
        onFail
      ),
    LEDGER_PAGE,
    LEDGER_LIST_CAP / LEDGER_PAGE,
    onData,
    (error) => {
      const text = error instanceof Error ? error.message : String(error);
      console.warn(`Không đọc được ${collectionName}:`, text);
      onError?.({
        error: text,
        authInfo: { userId: auth.currentUser?.uid ?? null, email: auth.currentUser?.email ?? null, emailVerified: auth.currentUser?.emailVerified ?? null },
        operationType: OperationType.LIST,
        path: collectionName
      });
    }
  );
