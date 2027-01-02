// Đọc erp_asset_office theo rules (chỉ truy vấn mà rules chứng minh được); tạo/sửa qua hàm writeAssetOffice.
import { collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, where, writeBatch, type DocumentReference } from 'firebase/firestore';
import { db } from './firebase';
import { checkAssetOfficeDocs, isAssetOfficeConflict, writeAssetOfficeDocs } from './assetOfficeWriteApi';
import type { ERPAsset } from '../types/erp';
import { counterFailure, counterRev, counterWrite, isPermissionDenied, officeCounterId, type CounterSeen } from '../utils/officeCounter';
import {
  OFFICE_COLLECTION,
  codesFromSerial,
  compactOfficeDoc,
  mergeStocktake,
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
  await writeAssetOfficeDocs([{ id: payload.id, data: payload as unknown as Record<string, unknown>, merge: false }]);
}

/** Lưu phiên kiểm kê nhiều người cùng làm: người khác vừa ghi thì đọc lại, ghép kết quả hai bên rồi ghi lại, tối đa 3 lần. */
export async function saveStocktakeDoc(base: OfficeDoc, next: OfficeDoc): Promise<void> {
  let seen = base;
  let want = next;
  for (let attempt = 0; ; attempt += 1) {
    const payload = compactOfficeDoc({ ...want, updatedAt: new Date().toISOString() });
    try {
      await writeAssetOfficeDocs([{ id: payload.id, data: payload as unknown as Record<string, unknown>, merge: false, ifMatch: seen.updatedAt || '' }]);
      return;
    } catch (error) {
      if (!isAssetOfficeConflict(error) || attempt >= 2) throw error;
      const snap = await getDoc(doc(db, OFFICE_COLLECTION, want.id));
      if (!snap.exists()) throw error;
      const remote = snap.data() as OfficeDoc;
      want = mergeStocktake(seen, want, remote);
      seen = remote;
    }
  }
}

/**
 * Đọc bộ đếm. Rules đọc erp_asset_office cần resource != null, nên bộ đếm chưa có (lần nhận hàng đầu tiên của pháp nhân)
 * bị từ chối như thiếu quyền. Khi đó coi như chưa có; hàm máy chủ xét lại quyền và sự tồn tại trong giao dịch.
 */
async function readCounter(ref: DocumentReference): Promise<CounterSeen> {
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return { state: 'missing' };
    const at = snap.get('updatedAt');
    return { state: 'present', rev: Number(snap.get('rev') || 0), updatedAt: typeof at === 'string' && at ? at : undefined };
  } catch (error) {
    if (isPermissionDenied(error)) return { state: 'unreadable' };
    throw error;
  }
}

/**
 * Giữ dãy mã: đọc bộ đếm rồi gửi số mới kèm updatedAt đang thấy ('' nếu chưa có). Máy chủ đọc lại bộ đếm trong giao dịch:
 * nếu người khác vừa lấy mã (hoặc vừa tạo bộ đếm) thì báo 'aborted' và ta đọc lại, tối đa 3 lần. Mã chữ như MIG-VP-TEST không được tính.
 */
export async function allocateOfficeCodes(entity: OfficeEntity, count: number): Promise<string[]> {
  if (count <= 0) return [];
  const counterRef = doc(db, OFFICE_COLLECTION, officeCounterId(entity));
  const span = officeCodeSpan(entity);
  const topQuery = query(
    collection(db, 'erp_assets'),
    where('entity', '==', entity),
    where('code', '>=', span.start),
    where('code', '<=', span.end),
    orderBy('code', 'desc'),
    limit(1),
  );
  for (let attempt = 0; ; attempt += 1) {
    const seen = await readCounter(counterRef);
    const listed = await getDocs(topQuery);
    const top = listed.empty ? '' : String(listed.docs[0].get('code') || '');
    const base = Math.max(counterRev(seen), officeSerial(top, entity));
    try {
      await writeAssetOfficeDocs([counterWrite(entity, seen, base + count, new Date().toISOString())]);
      return codesFromSerial(entity, base + 1, count);
    } catch (error) {
      if (!isAssetOfficeConflict(error) || attempt >= 2) throw counterFailure(seen, error);
    }
  }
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

/**
 * Chốt thanh lý. Thẻ (erp_assets, ghi theo rules) và hồ sơ (erp_asset_office, qua hàm máy chủ) không còn chung một batch.
 * Rules của hai collection không tham chiếu nhau (không get/getAfter chéo), nên ghi lần lượt vẫn xét đúng như cũ.
 * Thứ tự: xét quyền hồ sơ trước (không ghi), rồi ghi thẻ, rồi ghi hồ sơ. Nếu bước cuối lỗi, hồ sơ vẫn ở trạng thái chờ
 * nên nút "Chốt thanh lý" còn đó để bấm lại; ghi lại thẻ là ghi đè cùng nội dung.
 */
export async function commitDisposal(record: OfficeDoc, asset: ERPAsset): Promise<void> {
  const now = new Date().toISOString();
  const office = { id: record.id, data: compactOfficeDoc({ ...record, updatedAt: now }) as unknown as Record<string, unknown>, merge: false };
  await checkAssetOfficeDocs([office]);
  const batch = writeBatch(db);
  batch.set(doc(db, 'erp_assets', asset.id), assetWritePayload({ ...asset, updatedAt: now }, now));
  await batch.commit();
  await writeAssetOfficeDocs([office]);
}

/**
 * Ghi thẻ theo lô rồi cập nhật đề xuất sau cùng (qua hàm máy chủ). Cùng mã thẻ thì ghi đè, không tạo bản trùng.
 * Xét quyền hồ sơ trước khi ghi thẻ, để không sinh thẻ khi chắc chắn không cập nhật được đề xuất.
 */
export async function commitReceipt(record: OfficeDoc, cards: ERPAsset[]): Promise<void> {
  const now = new Date().toISOString();
  const payload = compactOfficeDoc({ ...record, updatedAt: now });
  const office = { id: payload.id, data: payload as unknown as Record<string, unknown>, merge: false };
  await checkAssetOfficeDocs([office]);
  for (const chunk of cards.length ? receiptChunks(cards) : []) {
    const batch = writeBatch(db);
    for (const card of chunk) {
      batch.set(doc(db, 'erp_assets', card.id), assetWritePayload(card, now));
    }
    await batch.commit();
  }
  await writeAssetOfficeDocs([office]);
}
