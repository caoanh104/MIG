/**
 * Ghi erp_office_admin qua hàm máy chủ writeOfficeAdmin (Mục 27). Rules không cho trình duyệt tạo/sửa trực tiếp nữa
 * (tổng rules sau biên dịch vượt 256.000 byte). Quyền xét ở functions/src/officeAdminWrite.ts. Xóa ô giờ xe vẫn qua rules.
 */
import { firebaseApp } from './firebase';
import { callableErrorMessage } from '../chat/callableError';

let emulatorConnected = false;

/** Ghi đè cả tài liệu (như setDoc / batch.set), cả lô nguyên tử, tối đa 20 hồ sơ. */
export async function writeOfficeDocs<T extends { id: string }>(rows: readonly T[]): Promise<void> {
  if (!rows.length) return;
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
  const call = httpsCallable<{ writes: Array<{ id: string; data: Record<string, unknown>; merge: boolean }> }, { saved: number }>(
    functions,
    'writeOfficeAdmin'
  );
  const writes = rows.map((row) => ({
    id: row.id,
    data: JSON.parse(JSON.stringify(row)) as Record<string, unknown>,
    merge: false,
  }));
  try {
    await call({ writes });
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    if (code.endsWith('unavailable') || code.endsWith('internal') || code.endsWith('not-found')) {
      throw new Error('Chưa kết nối được dịch vụ hành chính. Thử lại sau.');
    }
    if (code.endsWith('permission-denied')) throw new Error('Không có quyền thực hiện thao tác này.');
    throw new Error(callableErrorMessage(error) || 'Không lưu được. Thử lại sau.');
  }
}
