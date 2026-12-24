/**
 * Ghi erp_order_lots qua hàm máy chủ writeOrderLots. Rules không cho trình duyệt tạo/sửa lô trực tiếp nữa
 * (tổng rules sau biên dịch sát 256.000 byte). Quyền xét ở functions/src/orderLotsWrite.ts. Đọc và xóa vẫn qua rules.
 */
import { firebaseApp, sanitizeDocId, sanitizeErpPayload } from './firebase';
import { callableErrorMessage } from '../chat/callableError';

export interface LotWriteItem {
  id: string;
  data: Record<string, unknown>;
  /** true như setDoc merge; false ghi đè cả tài liệu. */
  merge: boolean;
  /** updatedAt đang thấy; '' nghĩa là lô phải chưa có. Bỏ trống thì không so. */
  ifMatch?: string;
}

let emulatorConnected = false;

async function callWriteOrderLots(items: readonly LotWriteItem[]): Promise<void> {
  if (!items.length) return;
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
  const call = httpsCallable<{ writes: LotWriteItem[] }, { saved: number }>(functions, 'writeOrderLots');
  const writes = items.map((item) => ({
    id: item.id,
    data: JSON.parse(JSON.stringify(item.data)) as Record<string, unknown>,
    merge: item.merge,
    ...(item.ifMatch !== undefined ? { ifMatch: item.ifMatch } : {}),
  }));
  try {
    await call({ writes });
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    if (code.endsWith('aborted')) {
      throw Object.assign(new Error('Lô vừa được người khác cập nhật. Tải lại rồi thử lại.'), { code: 'aborted' });
    }
    if (code.endsWith('unavailable') || code.endsWith('internal') || code.endsWith('not-found')) {
      throw new Error('Chưa kết nối được dịch vụ ghi lô. Thử lại sau.');
    }
    if (code.endsWith('permission-denied')) throw new Error('Không có quyền thực hiện thao tác này.');
    throw new Error(callableErrorMessage(error) || 'Không lưu được lô. Thử lại sau.');
  }
}

/**
 * Lưu một lô như saveErpDocument cũ (gộp, đóng dấu updatedAt mới).
 * `seenUpdatedAt`: updatedAt của bản đang hiển thị khi sửa; '' khi tạo lô mới. Có người sửa trước thì báo 'aborted'.
 */
export async function saveOrderLot<T extends { id: string; updatedAt?: string }>(lot: T, seenUpdatedAt: string): Promise<void> {
  const id = sanitizeDocId(lot.id);
  const data = { ...(sanitizeErpPayload({ ...lot, id }) as Record<string, unknown>), id, updatedAt: new Date().toISOString() };
  await callWriteOrderLots([{ id, data, merge: true, ifMatch: seenUpdatedAt }]);
}

export function isLotConflict(error: unknown): boolean {
  return String((error as { code?: string })?.code || '').endsWith('aborted');
}
