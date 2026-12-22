/**
 * Xác nhận tiền về của phiếu thu qua hàm máy chủ postContractReceipt (functions/src/receiptPosting.ts).
 * Dùng cho kế toán có hồ sơ "Mọi công ty": rules không cho họ ghi hợp đồng nên trình duyệt không tự cộng tiền được.
 */
import { firebaseApp } from './firebase';
import { receiptPostingError } from '../utils/receiptPosting';

export interface ReceiptPostingInput {
  action: 'CONFIRM' | 'INVOICE';
  paymentId: string;
  invoiceNumber?: string;
  invoiceDate?: string;
}

export interface ReceiptPostingResult {
  /** Phiếu đã được cộng từ trước, lần này không cộng thêm. */
  already: boolean;
  contractId: string;
  payment: Record<string, unknown> | null;
  contract: Record<string, unknown> | null;
}

let emulatorConnected = false;

export async function postContractReceipt(input: ReceiptPostingInput): Promise<ReceiptPostingResult> {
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
  try {
    return (await httpsCallable<ReceiptPostingInput, ReceiptPostingResult>(functions, 'postContractReceipt')(input)).data;
  } catch (error) {
    throw new Error(receiptPostingError(error));
  }
}
