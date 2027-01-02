/** Hỏi máy chủ xem mã đã có chưa (src/utils/freeCode.ts). Truy vấn luôn kèm pháp nhân để rules chứng minh được quyền đọc. */
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from './firebase';
import type { CodeLookup } from '../utils/freeCode';

const CODES_MAX = 5000;

export function codeLookup(collectionName: string, field: string, entity: string): CodeLookup {
  const source = collection(db, collectionName);
  return {
    taken: async (code) => !(await getDocs(query(source, where('entity', '==', entity), where(field, '==', code), limit(1)))).empty,
    all: async () =>
      (await getDocs(query(source, where('entity', '==', entity), limit(CODES_MAX)))).docs.map((item) => {
        const value = item.data()[field];
        return typeof value === 'string' ? value : undefined;
      })
  };
}
