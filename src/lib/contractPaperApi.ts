/**
 * Duyệt / từ chối đề nghị thanh toán, biên bản nghiệm thu qua hàm máy chủ decideContractPaper
 * (functions/src/contractPaperDecision.ts). Chỉ gửi mã tờ trình, quyết định và lý do.
 */
import { firebaseApp } from './firebase';
import { receiptPostingError } from '../utils/receiptPosting';

export interface PaperDecisionResult {
  /** Tờ trình đã được chốt đúng quyết định này từ trước. */
  already: boolean;
  contractId: string;
  approval: Record<string, unknown> | null;
  contract: Record<string, unknown>;
}

let emulatorConnected = false;

export async function decideContractPaper(input: {
  approvalId: string;
  decision: 'Đã phê duyệt' | 'Từ chối';
  reason?: string;
}): Promise<PaperDecisionResult> {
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
    return (await httpsCallable<typeof input, PaperDecisionResult>(functions, 'decideContractPaper')(input)).data;
  } catch (error) {
    throw new Error(receiptPostingError(error, 'duyệt giấy tờ hợp đồng'));
  }
}
