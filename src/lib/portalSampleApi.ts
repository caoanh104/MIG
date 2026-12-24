/**
 * Cổng khách hàng: khách tự xác nhận hàng mẫu qua hàm máy chủ confirmPortalSample (functions/src/portalSample.ts).
 * Khách không có quyền ghi nghiệm thu; máy chủ kiểm viewerEmails, Ban TGĐ đã duyệt chất lượng, chỉ một lần.
 */
import { firebaseApp } from './firebase';
import { callableErrorMessage } from '../chat/callableError';

let emulatorConnected = false;

export async function confirmPortalSample(input: {
  contractId: string;
  sampleId: string;
  decision: 'APPROVED' | 'REJECTED';
  note: string;
}): Promise<void> {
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
  const call = httpsCallable<typeof input, { ok: boolean }>(functions, 'confirmPortalSample');
  try {
    await call(input);
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    const message = callableErrorMessage(error);
    const missingFunction = code.endsWith('not-found') && (!message || /^not[ _-]?found$/i.test(message));
    if (code.endsWith('unavailable') || code.endsWith('internal') || missingFunction) {
      throw new Error('Chưa gửi được xác nhận lúc này (dịch vụ chưa sẵn sàng). Thử lại sau hoặc liên hệ Kinh doanh MIG.');
    }
    throw new Error(message || 'Không gửi được xác nhận hàng mẫu.');
  }
}
