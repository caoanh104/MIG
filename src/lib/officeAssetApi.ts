// Đọc/ghi erp_asset_office. Chỉ truy vấn mà rules chứng minh được.
import { collection, doc, getDocs, limit, onSnapshot, orderBy, query, setDoc, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import type { ERPAsset } from '../types/erp';
import {
  OFFICE_COLLECTION,
  codesFromSerial,
  compactOfficeDoc,
  officeSerial,
  type OfficeDoc,
  type OfficeEntity,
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

/** Mã tiếp theo theo mã lớn nhất trên Firestore, không theo 500 thẻ đang mở trong bộ nhớ. */
export async function allocateOfficeCodes(entity: OfficeEntity, count: number): Promise<string[]> {
  if (count <= 0) return [];
  const snap = await getDocs(query(
    collection(db, 'erp_assets'),
    where('entity', '==', entity),
    where('code', '>=', `${entity}-VP-`),
    where('code', '<', `${entity}-VQ`),
    orderBy('code', 'desc'),
    limit(1),
  ));
  const top = snap.empty ? '' : String(snap.docs[0].get('code') || '');
  return codesFromSerial(entity, officeSerial(top, entity) + 1, count);
}

export function assetWritePayload(asset: ERPAsset, updatedAt: string): Record<string, unknown> {
  const copy = { ...asset } as Record<string, unknown>;
  delete copy.verifyToken;
  return {
    ...copy,
    id: asset.id,
    code: asset.assetCode,
    purchasePrice: asset.value,
    currentBookValue: asset.value,
    updatedAt,
  };
}

/** Ghi các thẻ và cập nhật đề xuất trong một batch. Cùng mã thẻ thì ghi đè, không tạo bản trùng. */
export async function commitReceipt(record: OfficeDoc, cards: ERPAsset[]): Promise<void> {
  const batch = writeBatch(db);
  const now = new Date().toISOString();
  for (const card of cards) {
    batch.set(doc(db, 'erp_assets', card.id), assetWritePayload(card, now));
  }
  batch.set(doc(db, OFFICE_COLLECTION, record.id), compactOfficeDoc({ ...record, updatedAt: now }));
  await batch.commit();
}
