// Đọc/ghi erp_asset_office. Chỉ truy vấn mà rules chứng minh được.
import { collection, doc, limit, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import {
  OFFICE_COLLECTION,
  compactOfficeDoc,
  type OfficeDoc,
  type OfficeQueryMode,
} from '../utils/officeAssets';

export function subscribeOfficeDocs(
  mode: OfficeQueryMode,
  onData: (rows: OfficeDoc[]) => void,
  onError: (message: string) => void,
): () => void {
  if (mode.kind === 'none') {
    onData([]);
    return () => undefined;
  }
  const filters = mode.kind === 'entity'
    ? [where('entity', '==', mode.entity)]
    : mode.kind === 'own'
      ? [where('ownerUid', '==', mode.uid)]
      : [];
  const view = query(collection(db, OFFICE_COLLECTION), ...filters, limit(500));
  return onSnapshot(view, (snap) => {
    const rows: OfficeDoc[] = [];
    snap.forEach((item) => rows.push(item.data() as OfficeDoc));
    onData(rows);
  }, (error) => {
    console.warn('Tài sản văn phòng: truy vấn bị từ chối', mode, error);
    onError('Không tải được hồ sơ tài sản văn phòng. Thử tải lại trang.');
  });
}

export async function saveOfficeDoc(record: OfficeDoc): Promise<void> {
  const payload = compactOfficeDoc({ ...record, updatedAt: new Date().toISOString() });
  await setDoc(doc(db, OFFICE_COLLECTION, payload.id), payload);
}
