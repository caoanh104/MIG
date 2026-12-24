/**
 * Cổng khách hàng đọc tiến độ đơn qua hàm máy chủ getPortalOrderProgress (functions/src/portalProgress.ts).
 * Kế hoạch, lô và lô hàng là dữ liệu nội bộ, rules không cho khách đọc trực tiếp.
 */
import { firebaseApp } from './firebase';
import { callableErrorMessage } from '../chat/callableError';

export interface PortalProgress {
  contractId: string;
  contractCode: string;
  sample: {
    id: string;
    required: boolean;
    status: string;
    /** QA đạt, Ban TGĐ đã duyệt chất lượng, chưa có ý khách. */
    awaitingCustomer?: boolean;
    decision?: string;
    note?: string;
    confirmedAt?: string;
    confirmedByCustomer?: boolean;
  } | null;
  plans: Array<{ code: string; title: string; planKind: string; milestones: Array<{ title: string; startDate: string; dueDate: string }> }>;
  lots: Array<{ lotCode: string; quantityAccepted: number; qualityApproved: boolean; shipped: boolean }>;
  shipments: Array<{
    lotCode: string;
    status: string;
    shipmentKind: string;
    shipDate: string;
    deliveredDate: string;
    incoterm: string;
    bookingNo: string;
  }>;
}

let emulatorConnected = false;

export async function fetchPortalOrderProgress(contractId: string): Promise<PortalProgress> {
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
  const call = httpsCallable<{ contractId: string }, PortalProgress>(functions, 'getPortalOrderProgress');
  try {
    const result = await call({ contractId });
    return result.data;
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    if (code.endsWith('unavailable') || code.endsWith('internal') || code.endsWith('not-found')) {
      throw new Error('Chưa xem được tiến độ đơn lúc này (dịch vụ chưa sẵn sàng). Thử lại sau hoặc liên hệ Kinh doanh MIG.');
    }
    if (code.endsWith('permission-denied')) throw new Error('Email đăng nhập không được xem tiến độ hợp đồng này.');
    if (code.endsWith('failed-precondition')) throw new Error('Email đăng nhập chưa được xác minh.');
    throw new Error(callableErrorMessage(error) || 'Không tải được tiến độ đơn.');
  }
}
