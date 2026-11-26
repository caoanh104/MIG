import { getFunctions, httpsCallable, connectFunctionsEmulator } from 'firebase/functions';
import { firebaseApp } from './firebase';

const functions = getFunctions(
  firebaseApp,
  import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'asia-southeast1'
);

if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true') {
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
}

export interface StaffAccountResult {
  message: string;
  temporaryPassword?: string;
  uid?: string;
}

function explain(error: unknown): Error {
  const code = (error as { code?: string }).code || '';
  const raw = error instanceof Error ? error.message : 'Không thực hiện được thao tác tài khoản.';
  if (code.includes('not-found') || code.includes('unavailable') || code.includes('internal')) {
    return new Error(
      'Chưa kết nối được dịch vụ quản trị tài khoản. Cần triển khai Cloud Function manageStaffAccount (chưa triển khai trong lần này).'
    );
  }
  return new Error(raw.replace(/^Firebase:\s*/i, ''));
}

/** Gọi thẳng dịch vụ tài khoản, giữ nguyên mã lỗi gốc để nơi gọi tự phân loại. */
export async function manageStaffAccountRaw(data: Record<string, unknown>): Promise<StaffAccountResult> {
  const call = httpsCallable<Record<string, unknown>, StaffAccountResult>(functions, 'manageStaffAccount');
  const result = await call(data);
  return result.data;
}

export async function manageStaffAccount(data: Record<string, unknown>): Promise<StaffAccountResult> {
  const call = httpsCallable<Record<string, unknown>, StaffAccountResult>(functions, 'manageStaffAccount');
  try {
    const result = await call(data);
    return result.data;
  } catch (error) {
    throw explain(error);
  }
}

export async function clearPasswordResetFlag(currentPassword: string, newPassword: string): Promise<void> {
  const call = httpsCallable(functions, 'clearPasswordReset');
  await call({ currentPassword, newPassword });
}
