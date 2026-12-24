/**
 * Ghi erp_asset_office qua hàm máy chủ writeAssetOffice (Mục 17). Rules không cho trình duyệt tạo/sửa trực tiếp nữa
 * (tổng rules sau biên dịch vượt 256.000 byte). Quyền xét ở functions/src/assetOfficeWrite.ts. Đọc và xoá vẫn qua rules.
 */
import { firebaseApp } from './firebase';
import { callableErrorMessage } from '../chat/callableError';

export interface AssetOfficeWriteItem {
  id: string;
  data: Record<string, unknown>;
  /** true như updateDoc / setDoc merge; false ghi đè cả tài liệu. */
  merge: boolean;
  /** updatedAt đang thấy; '' nghĩa là tài liệu phải chưa có. Bỏ trống thì không so. */
  ifMatch?: string;
}

let emulatorConnected = false;

async function send(items: readonly AssetOfficeWriteItem[], check: boolean): Promise<void> {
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
  const call = httpsCallable<{ writes: AssetOfficeWriteItem[]; check?: boolean }, { saved: number }>(functions, 'writeAssetOffice');
  const writes = items.map((item) => ({
    id: item.id,
    data: JSON.parse(JSON.stringify(item.data)) as Record<string, unknown>,
    merge: item.merge,
    ...(item.ifMatch !== undefined ? { ifMatch: item.ifMatch } : {}),
  }));
  try {
    await call(check ? { writes, check: true } : { writes });
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    if (code.endsWith('aborted')) throw Object.assign(new Error('Hồ sơ vừa được người khác cập nhật. Thử lại.'), { code: 'aborted' });
    if (code.endsWith('unavailable') || code.endsWith('internal') || code.endsWith('not-found')) {
      throw new Error('Chưa kết nối được dịch vụ tài sản văn phòng. Thử lại sau.');
    }
    if (code.endsWith('permission-denied')) throw new Error('Không có quyền thực hiện thao tác này.');
    throw new Error(callableErrorMessage(error) || 'Không lưu được. Thử lại sau.');
  }
}

/** Cả lô ghi nguyên tử, tối đa 10 hồ sơ. Lỗi 'aborted' nghĩa là có người vừa sửa, nên đọc lại rồi thử lại. */
export function writeAssetOfficeDocs(items: readonly AssetOfficeWriteItem[]): Promise<void> {
  return send(items, false);
}

/** Chỉ xét quyền (không ghi), để không ghi thẻ erp_assets khi hồ sơ chắc chắn bị từ chối. */
export function checkAssetOfficeDocs(items: readonly AssetOfficeWriteItem[]): Promise<void> {
  return send(items, true);
}

export function isAssetOfficeConflict(error: unknown): boolean {
  return String((error as { code?: string })?.code || '').endsWith('aborted');
}
