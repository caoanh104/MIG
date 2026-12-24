/**
 * Ghi erp_hr_office qua hàm máy chủ writeHrOffice (Mục 25). Rules không cho trình duyệt tạo/sửa trực tiếp nữa
 * (tổng rules sau biên dịch vượt 256.000 byte). Quyền xét ở functions/src/hrOfficeWrite.ts. Xóa vẫn qua rules.
 */
import { firebaseApp } from './firebase';
import { callableErrorMessage } from '../chat/callableError';

export interface HrWriteItem {
  id: string;
  data: Record<string, unknown>;
  /** Trường `up` đang thấy; '' nghĩa là hồ sơ phải chưa có. Bỏ trống thì không so. */
  ifMatch?: string;
}

let emulatorConnected = false;

/** Ghi đè cả hồ sơ, cả lô nguyên tử, tối đa 20 hồ sơ. Lỗi mang code 'aborted' nghĩa là hồ sơ đã có hoặc vừa bị sửa. */
export async function writeHrDocs(items: readonly HrWriteItem[]): Promise<void> {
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
  const call = httpsCallable<{ writes: Array<HrWriteItem & { merge: boolean }> }, { saved: number }>(functions, 'writeHrOffice');
  const writes = items.map((item) => ({
    id: item.id,
    data: JSON.parse(JSON.stringify(item.data)) as Record<string, unknown>,
    merge: false,
    ...(item.ifMatch !== undefined ? { ifMatch: item.ifMatch } : {}),
  }));
  try {
    await call({ writes });
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    if (code.endsWith('aborted')) throw Object.assign(new Error('Hồ sơ đã có hoặc vừa được người khác cập nhật.'), { code: 'aborted' });
    if (code.endsWith('unavailable') || code.endsWith('internal') || code.endsWith('not-found')) {
      throw new Error('Chưa kết nối được dịch vụ nhân sự. Thử lại sau.');
    }
    // Giữ chữ "permission" để hrWriteError đổi thành câu báo thiếu quyền.
    if (code.endsWith('permission-denied')) throw Object.assign(new Error('permission-denied'), { code: 'permission-denied' });
    throw new Error(callableErrorMessage(error) || 'Không lưu được. Thử lại sau.');
  }
}
