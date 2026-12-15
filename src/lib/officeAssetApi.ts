// Đọc/ghi erp_asset_office. Chỉ truy vấn mà rules chứng minh được.
import { collection, doc, getDocs, limit, onSnapshot, orderBy, query, runTransaction, setDoc, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import type { ERPAsset } from '../types/erp';
import {
  OFFICE_COLLECTION,
  codesFromSerial,
  compactOfficeDoc,
  officeCodeSpan,
  officeSerial,
  receiptChunks,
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
    snap.forEach((item) => {
      const row = item.data() as OfficeDoc;
      if (row.kind === 'COUNTER') return;
      rows.push(row);
    });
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

/** Giữ dãy mã trong một transaction. Mã chữ như MIG-VP-TEST không được tính. */
export async function allocateOfficeCodes(entity: OfficeEntity, count: number): Promise<string[]> {
  if (count <= 0) return [];
  const counterId = `ctr-${entity}`;
  const counterRef = doc(db, OFFICE_COLLECTION, counterId);
  const span = officeCodeSpan(entity);
  const topQuery = query(
    collection(db, 'erp_assets'),
    where('entity', '==', entity),
    where('code', '>=', span.start),
    where('code', '<=', span.end),
    orderBy('code', 'desc'),
    limit(1),
  );
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(counterRef);
    const listed = await getDocs(topQuery);
    const top = listed.empty ? '' : String(listed.docs[0].get('code') || '');
    const current = snap.exists() ? Number(snap.get('rev') || 0) : 0;
    const base = Math.max(current, officeSerial(top, entity));
    const next = base + count;
    const now = new Date().toISOString();
    if (!snap.exists()) {
      tx.set(counterRef, compactOfficeDoc({
        id: counterId,
        kind: 'COUNTER',
        entity,
        ownerUid: 'office-codes',
        ownerName: 'Mã tài sản',
        departmentCode: '',
        departmentName: '',
        title: 'Bộ đếm mã',
        status: 'ACTIVE',
        rev: next,
        createdAt: now,
        updatedAt: now,
      }));
    } else {
      tx.update(counterRef, { rev: next, updatedAt: now });
    }
    return codesFromSerial(entity, base + 1, count);
  });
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

/** Chốt thanh lý: thẻ và hồ sơ cùng một batch, không để thẻ đã thanh lý khi hồ sơ còn chờ. */
export async function commitDisposal(record: OfficeDoc, asset: ERPAsset): Promise<void> {
  const batch = writeBatch(db);
  const now = new Date().toISOString();
  batch.set(doc(db, 'erp_assets', asset.id), assetWritePayload({ ...asset, updatedAt: now }, now));
  batch.set(doc(db, OFFICE_COLLECTION, record.id), compactOfficeDoc({ ...record, updatedAt: now }));
  await batch.commit();
}

/** Ghi thẻ theo lô và cập nhật đề xuất ở lô cuối. Cùng mã thẻ thì ghi đè, không tạo bản trùng. */
export async function commitReceipt(record: OfficeDoc, cards: ERPAsset[]): Promise<void> {
  const now = new Date().toISOString();
  const payload = compactOfficeDoc({ ...record, updatedAt: now });
  const chunks = cards.length ? receiptChunks(cards) : [[]];
  for (let index = 0; index < chunks.length; index += 1) {
    const batch = writeBatch(db);
    for (const card of chunks[index]) {
      batch.set(doc(db, 'erp_assets', card.id), assetWritePayload(card, now));
    }
    if (index === chunks.length - 1) batch.set(doc(db, OFFICE_COLLECTION, payload.id), payload);
    await batch.commit();
  }
}
