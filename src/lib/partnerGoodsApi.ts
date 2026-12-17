/**
 * Xác nhận đã nhận hàng đối tác cấp qua hàm máy chủ confirmPartnerGoods (functions/src/partnerGoodsCallables.ts).
 * Rules không cho trình duyệt ghi partnerReceipts. Quyền: P. Mua hàng – Kho, P. QA/QC của đơn vị ký, Ban TGĐ, quản trị.
 */
import { firebaseApp } from './firebase';
import { callableErrorMessage } from '../chat/callableError';

export interface PartnerGoodsInput {
  contractId: string;
  itemId: string;
  qty: number;
  unit?: string;
  note?: string;
  /** Số phiếu nhập kho đã lập ở phân hệ Kho (không bắt buộc). */
  stockVoucherCode?: string;
}

let emulatorConnected = false;

export async function confirmPartnerGoods(input: PartnerGoodsInput): Promise<void> {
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
  const call = httpsCallable<PartnerGoodsInput, { ok: boolean }>(functions, 'confirmPartnerGoods');
  try {
    await call(input);
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    if (code.endsWith('unavailable') || code.endsWith('internal')) {
      throw new Error('Chưa kết nối được dịch vụ xác nhận nhận hàng. Thử lại sau.');
    }
    throw new Error(callableErrorMessage(error) || 'Không lưu được. Thử lại sau.');
  }
}
